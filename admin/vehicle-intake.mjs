// This module can suggest values and prepare images. Only the existing console
// can save, submit or approve a listing.
const $=id=>document.getElementById(id);
const field=name=>$("dialogForm").elements.namedItem(name);
const note=text=>{$("warning").textContent=text};
export function start({api,rows,editor,thumbs,lock}){
  let source=null;
  const panel=$("inside");
  panel.innerHTML='<p>粘贴汽车之家单一配置页链接。仅提取车辆资料，报价、库存和图片使用权由你确认。</p>'+
    '<label>汽车之家链接<input id="originSpec" type="url" maxlength="600" required placeholder="https://car.autohome.com.cn/config/spec/…"></label>'+
    '<details><summary>无法访问时，粘贴配置表</summary><label>首行写车型、年款和配置，以下每行一项，如「品牌：吉利银河」<textarea rows="6" id="sourceExtra" maxlength="8000"></textarea></label></details>'+
    '<button class="cta" type="button" id="recognize">识别车辆</button>'+
    '<details><summary>AI 服务检查</summary><p>主用为 Gemini 生成、DeepSeek 复核。备用为 GPT-5.4 mini 生成、Gemini 复核。两条通道分别用星愿样车验证，通过后才启用。仅使用现有额度，样车不入库。</p><button type="button" id="checkAI">检查主用通道</button> <button type="button" id="checkBackup">检查备用通道</button><p id="aiResult" role="status"></p></details>';
  const aiHint=state=>({
    unconfigured:"未配置车辆 AI 服务。可继续使用基础模板。",
    untested:"请在“新车智能上架”的 AI 服务检查中先验证样车。已保留原稿。",
    attempted:"已有任务正在进行或样车刚刚检查失败，请稍后再试（最长 5 分钟）。",
    expired:"任务已失效，保留当前资料。",
    rejected:"第二个模型未通过复核，保留当前资料。",
    limited:"AI 网关额度不足或请求受限，保留当前模板。",
    denied:"网关未授权本次调用，保留当前模板。",
    request:"网关未接受生成参数，保留当前模板。",
    invalid:"AI 返回的参数或文案未通过校验，已保留原有资料。"
  })[state]||"AI 暂时不可用，已保留原有资料。";
  const reason=r=>[aiHint(r.state),...(r.issues||[])].join(" ");
  async function processCopy(input){
    const action=input.action;
    let r=await api({...input,confirmed:true});
    for(let i=0;i<3&&r.ticket&&["review","fallback"].includes(r.state);i++){
      note(r.state==="review"?"正在由 "+r.models[1]+" 独立复核…":"办公室通道不可用，正在通过备用通道重新生成…");
      r=await api({action,confirmed:true,ticket:r.ticket});
    }
    return r;
  }
  function probe(backup){
    const label=backup?"备用通道（OpenAI、Gemini）":"主用通道（Gemini、DeepSeek）";
    if(!confirm("用固定星愿样车参数和候选文案检查"+label+"？仅使用现有额度，不保存车辆。"))return;
    return run("正在检查 "+label+"…",async()=>{
      const r=await processCopy({action:"testAI",backup});
      $("aiResult").textContent=label+" · "+(r.enabled?["样车生成和复核均已通过。",r.sampleTitle,...(r.sampleText||[])].filter(Boolean).join("\n"):reason(r));
      note("");
    });
  }
  $("checkAI").onclick=()=>probe(false);
  $("checkBackup").onclick=()=>probe(true);
  async function run(label,fn){
    lock(true);note(label);
    try{await fn()}catch(e){note(e.message||"请检查输入后重试。")}finally{lock(false)}
  }
  $("recognize").onclick=async()=>{
    if(!$("originSpec").reportValidity())return;
    const url=$("originSpec").value.trim(),extra=$("sourceExtra").value.trim();
    await run("正在读取资料…",async()=>{
      let record;
      try{record=await api({action:"recognize",url,extra})}
      catch{note("识别失败，请核对汽车之家单一配置页链接及群晖识别服务。未保存任何车辆。");return}
      if(record.blocked){
        panel.querySelector("details").open=true;
        note("页面未提供可用资料，请粘贴获准使用的配置表后重新识别。");return;
      }
      if(rows.some(r=>r.id===record.draft.id||r.sourceSpec===record.spec)){
        note("此配置已在车辆管理中，请按编号 "+record.draft.id+" 搜索现有记录。");return;
      }
      source=record;
      panel.innerHTML='<section><strong id="sourceLabel"></strong><p id="summary"></p>'+
        '<button type="button" id="writeCopy">AI 生成多语言介绍</button><p id="copyHint">当前为基础模板，请核实中英文名称、配置、单位及译文后再送审。AI 仅接收车型参数。</p></section>'+
        '<section><label><input type="checkbox" id="rights" style="display:inline;width:auto"> 我确认拥有所选图片的使用权</label>'+
        '<label>上传实拍图<input id="uploads" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>'+
        '<div id="candidates" class="tools"></div><p id="photoState">第一张合格图片作为建议封面，可点击下方缩略图更换。</p></section>'+
        editor(record.draft);
      $("sourceLabel").textContent=(record.manual?"手动补充资料":"汽车之家识别")+" · "+record.spec+" · "+record.title;
      $("summary").textContent=Object.values(record.facts).join(" · ")||"请补充车型资料";
      field("id").value=record.draft.id;field("id").readOnly=true;
      field("category").replaceChildren(new Option("新车","new"));
      for(const k of ["trim","year","specs","seo","description"])field(k).required=true;
      $("actions").innerHTML='<button type="button" class="cta" data-act="create">保存草稿</button>';
      $("heading").textContent="核对新车资料";
      $("writeCopy").onclick=()=>run("正在生成多语言草稿…",async()=>{
        if(!confirm("仅发送以下公开参数及候选文案，使用现有额度。主用 Gemini 生成、DeepSeek 复核。通道故障时可改用 OpenAI 生成、Gemini 复核。请确认参数中没有客户或交易信息。\n\n"+Object.values(record.facts).join(" · "))) {note("");return}
        const res=await processCopy({action:"generate",facts:record.facts});
        if(!res.enabled||res.state!=="reviewed"){note(reason(res));return}
        const label=res.models[0]+" 生成，"+res.models[1]+" 复核通过";
        if(!confirm(label+"。将替换下列文案，报价、库存和图片保持不变。是否填入表单？\n\n"+[res.copy.title,res.copy.description,res.copy.specs,res.copy.fr,res.copy.es,res.copy.ru,res.copy.ar].join("\n\n"))){note("已保留原稿。");return}
        for(const [k,v] of Object.entries(res.copy))field(k).value=v;
        $("copyHint").textContent=label+"。尚未保存或发布，请核对后保存草稿并单独送审。";note("");
        $("copyHint").scrollIntoView({block:"nearest"});
      });
      const authorize=()=>{if(!$("rights").checked)throw Error("请先确认图片使用权。")};
      async function addPhoto(blob){
        if(blob.size>12582912)throw Error("单张图片请控制在 12 MB 内。");
        const paths=new Set(field("photos").value.split("\n").map(x=>x.trim()).filter(Boolean));
        if(paths.size>=30)throw Error("每车最多 30 张。");
        const pic=await createImageBitmap(blob);
        try{
          if(Math.min(pic.width,pic.height)<300||pic.width*pic.height>36000000)throw Error("图片短边至少 300 像素，最大 3600 万像素。");
          const canvas=document.createElement("canvas"),scale=Math.min(1,1920/Math.max(pic.width,pic.height));
          canvas.width=Math.round(pic.width*scale);canvas.height=Math.round(pic.height*scale);
          if(Math.min(canvas.width,canvas.height)<300)throw Error("请使用比例更适合展示的图片。");
          const ctx=canvas.getContext("2d",{alpha:false});ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(pic,0,0,canvas.width,canvas.height);
          let bytes=canvas.toDataURL("image/webp",.84).split(",")[1];
          if(bytes.length>1398100)bytes=canvas.toDataURL("image/webp",.7).split(",")[1];
          if(bytes.length>1398100)throw Error("压缩后仍超过 1 MB，请缩小图片。");
          const {path}=await api({action:"uploadPhoto",bytes,rights:true});
          paths.add(path);field("photos").value=[...paths].join("\n");
          if(!field("cover").value)field("cover").value=path;
          thumbs();$("photoState").textContent="已整理 "+paths.size+" 张，已校验主库和备份，重复图片已合并。";
        }finally{pic.close()}
      }
      $("uploads").onchange=()=>run("正在处理图片…",async()=>{
        authorize();
        for(const file of $("uploads").files){
          if(!/^image\/(jpeg|webp|png)$/.test(file.type))throw Error("仅支持 JPEG、PNG 或 WebP。");
          await addPhoto(file);
        }
        $("uploads").value="";note("");
      });
      if(!record.photos.length)$("photoState").textContent="未找到可用的候选车图，请上传有使用权的实拍图。";
      record.photos.forEach((url,i)=>{
        const b=document.createElement("button");b.type="button";b.textContent="查看候选图 "+(i+1);
        b.onclick=()=>run("正在读取候选图片…",async()=>{
          authorize();
          const {bytes}=await api({action:"photo",url,rights:true});
          const blob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))]);
          const img=document.createElement("img"),src=URL.createObjectURL(blob);
          img.onload=img.onerror=()=>URL.revokeObjectURL(src);img.src=src;
          b.replaceChildren(img,"加入图库 "+(i+1));
          b.onclick=()=>run("正在处理图片…",async()=>{authorize();await addPhoto(blob);note("")});note("");
        });
        $("candidates").append(b);
      });
      note(["brand","model","year","trim","specs"].every(k=>record.draft[k])?"":"部分资料缺失，请补全必填字段。");
    });
  };
  return ()=>source?.spec;
}
