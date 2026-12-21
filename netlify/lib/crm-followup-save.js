const crypto=require("node:crypto");
const follow=require("./followup");
const legacy=require("../../scripts/lib/approved-test-recovery");
const pg=require("./crm-postgres");

// Only private server-derived state is used to run the existing follow-up rules.
// Bind it to the signed-in actor and record. No contact data or note bodies.
const revision=Symbol("rowVersion");
const key=()=>crypto.createHmac("sha256",process.env.CRM_STORAGE_KEY)
  .update("zhonggu/followup-context/v1").digest();
const aad=(id,user)=>Buffer.from(JSON.stringify([id,user.id,user.role]));
function context(row,user){
  if(!row[revision] || !user.id || !follow.eligible(row) ||
      !["sales","admin"].includes(user.role) || (user.role==="sales" && user.id!==row.assignedTo))return;
  const {id,assignedTo,assignmentVersion,updatedAt,status,customerType,followup,lastFollowUpAt}=row;
  const fields={id,assignedTo,assignmentVersion,updatedAt,status,customerType,followup,lastFollowUpAt,
    notes:{length:row.notes?.length},profileRecord:{history:{length:row.profileRecord?.history?.length}},
    canContact:follow.reachable(row)};
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv("aes-256-gcm",key(),iv);
  cipher.setAAD(aad(id,user));
  const data=JSON.stringify({fields,version:row[revision],until:Date.now()+30*60000});
  return Buffer.concat([iv,cipher.update(data),cipher.final(),cipher.getAuthTag()]).toString("base64url");
}

function unpack(token,id,user){
  if(typeof token!=="string"||!token||token.length>180000)return;
  try{
    const data=Buffer.from(token,"base64url");
    const decipher=crypto.createDecipheriv("aes-256-gcm",key(),data.subarray(0,12));
    decipher.setAAD(aad(id,user));
    decipher.setAuthTag(data.subarray(-16));
    const state=JSON.parse(Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]));
    if(state.until>Date.now() && state.fields.id===id)return state;
  }catch{ /* A changed, expired or old token requires a fresh validated read. */ }
}

function identity(id,input,user){
  if(input?.requestId===undefined)return null;
  if(typeof input.requestId!=="string" || !/^[a-f0-9-]{36}$/i.test(input.requestId))
    throw Object.assign(new Error("请重新打开跟进窗口。"),{statusCode:400});
  const fields=["version","result","note","date","reason","priority","duplicateOf","units","order"];
  const requestHash=crypto.createHash("sha256").update(JSON.stringify(
    [id,user.id,...fields.map(k=>input[k])])).digest("hex");
  return {requestId:input.requestId,requestHash};
}
function replay(row,receipt,user){
  if(!receipt)return false;
  const note=row.notes.find(n=>n.requestId===receipt.requestId);
  if(!note)return false;
  if(note.authorId!==user.id || note.requestHash!==receipt.requestHash)
    throw Object.assign(new Error("提交内容已变更，请刷新后核对。"),{statusCode:409});
  return true;
}

function fromBundle(data,normalize,onlyId){
  if(!Array.isArray(data.items)||!Array.isArray(data.marked)||!data.registry||data.followupProtocol!==1)
    throw Object.assign(new Error("暂时无法核对客户数据，请重试。"),{statusCode:503});
  const marked=new Set(data.marked);
  return data.items.map(raw=>{
    const row=legacy.applyIsolation(normalize(raw),data.registry);
    if(marked.has(row.id)&&!row.is_test)
      return {...row,is_test:true,test_type:"owner_marked",test_id:row.id,assignedTo:"",assignedName:"unassigned"};
    if(onlyId && row.id===onlyId && data.items.length===1 && data.version)
      Object.defineProperty(row,revision,{value:data.version});
    return row;
  });
}

async function append(id,input,user,receipt,state,normalize){
  const {fields,version}=state;
  // Only counts are needed for optimistic validation. The gateway appends to
  // the real note history and checks the immutable revision in the transaction.
  const before={...fields,notes:Array(fields.notes.length),whatsapp:fields.canContact?"available":""};
  const next=follow.complete(before,input,user);
  if(follow.merged(next))throw Object.assign(new Error("请指定可用主客户。"),{statusCode:400});
  const {status,updatedAt,followup,lastFollowUpAt}=next;
  const data=await pg.rpc({op:"appendFollowup",id,version,actor:{id:user.id,role:user.role},
    note:{...next.notes.at(-1),...receipt},patch:{status,updatedAt,followup,lastFollowUpAt}});
  const [after]=fromBundle(data,normalize,id);
  if(!after || after.id!==id || after.is_test || (user.role!=="admin"&&after.assignedTo!==user.id) ||
     !replay(after,receipt,user))throw Object.assign(new Error("保存结果待确认，请刷新核对。"),{statusCode:503});
  return {before:{...after,status:before.status,note:after.notes.at(-2)?.text||""},after,replayed:data.replayed};
}
module.exports={context,unpack,identity,replay,fromBundle,append};
