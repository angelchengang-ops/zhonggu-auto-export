const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stocks={unknown:"待确认",ready:"现车",order:"可预订",sold:"已售罄",paused:"暂停供应"};
const states={draft:"草稿",pending:"待审核",returned:"已退回",clean:"已审核"};
const operations={create:"新增",edit:"编辑",submit:"送审",withdraw:"撤回",reject:"退回",approve:"审核通过",price:"改价",supply:"调整供应",list:"上架",unlist:"下架",restore:"恢复资料草稿",reprice:"恢复报价"};
const names={category:"类型",brand:"品牌",model:"车型",year:"年款",trim:"配置",title:"英文标题",caption:"列表说明",cover:"封面",photos:"图片",description:"英文介绍",specs:"参数",seo:"网页摘要",fr:"法语",ru:"俄语",ar:"阿拉伯语",es:"西班牙语"};
const dates=x=>x?new Date(x).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"—";
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const expired=o=>o.until&&o.until<today();
const money=o=>expired(o)?"已到期 · 询价":o.amount?(o.mode==="fob"?"FOB ":"")+o.currency+" "+o.amount.toLocaleString("en-US"):"价格请咨询";
const options=(obj,value)=>Object.entries(obj).map(([k,n])=>'<option value="'+k+'" '+(k===value?"selected":"")+'>'+esc(n)+'</option>').join("");
const input=(k,name,value="",attrs="")=>'<label>'+name+'<input name="'+k+'" id="f-'+k+'" value="'+esc(value)+'" '+attrs+'></label>';
const select=(k,name,obj,v)=>'<label>'+name+'<select id="f-'+k+'" name="'+k+'">'+options(obj,v)+'</select></label>';
const action=(name,label,primary=false)=>'<button type="button" data-act="'+name+'" class="'+(primary?"cta":"")+'">'+esc(label)+'</button>';
const body='<style>'+
'body{background:#f4f7fa;color:#162d43}main{max-width:1280px}#bar,.tools,.btns,.filter,.two{display:flex;align-items:center;flex-wrap:wrap;gap:8px}#bar{justify-content:space-between;margin:16px 0}.tools{margin:12px 0}.filter>*{flex:1 1 104px;min-width:0;max-width:100%}.filter #q{flex:2 1 210px}#list article{display:grid;grid-template-columns:126px 1fr auto;gap:15px;align-items:center;padding:17px;margin:10px 0;border:1px solid #dfe6ef;background:white;border-radius:14px}#list img{width:126px;height:88px;object-fit:contain;background:#f3f5f7;border-radius:9px}.btns{max-width:295px;justify-content:flex-end}.btns button{width:auto;padding:7px 11px}#list article>div{min-width:0}.cta,.cta:hover{background:#12558e;color:white;border-color:#12558e}.on,.off,.pending{padding:2px 7px;border-radius:5px;font-size:13px;display:inline-block}.on{color:#11644c;background:#def5ed}.off{color:#55657a;background:#edf1f5}.pending{color:#934902;background:#fff1d7}small{color:#536780}.notice{background:#e6eff8;color:#14517e;padding:10px 14px;border-radius:9px}button{cursor:pointer}button:disabled{opacity:.55;cursor:wait}#box{padding:20px;width:min(740px,95vw);max-height:92dvh;overflow:auto;border:none;border-radius:16px}#box.wide{width:min(1220px,97vw)}#box::backdrop{background:#0d233c88}#box label{display:block;font-weight:500;margin:4px 0}#box input,#box select,#box textarea{display:block;width:100%;max-width:100%;font:inherit;border:1px solid #ccd8e4;border-radius:8px;padding:9px;color:inherit}#box textarea{resize:vertical}#box .two>*{flex:1 1 230px;min-width:0}#box footer{position:sticky;bottom:-20px;background:white;padding:12px 0;z-index:2}#box #warning{color:#ae3e1c;flex-basis:100%}#box img{width:100%;height:130px;object-fit:contain}#box iframe{display:block;width:100%;height:54vh;border:1px solid #d7e0eb;margin:10px auto}#box section{padding:12px 0;border-bottom:1px solid #d7e0eb}#box h2,#list div,section{overflow-wrap:anywhere}#box fieldset{border:none;padding:0;min-width:0}#box p{white-space:pre-wrap}#box summary{cursor:pointer}#box button{margin:2px}.total{margin:18px 0 8px}.amount{font-weight:650;color:#114d86;margin-right:9px}'+
 '@media(max-width:850px){#list article{grid-template-columns:88px minmax(0,1fr);padding:12px;gap:10px}#list img{width:88px;height:68px}.btns{grid-column:1/-1;justify-content:start;gap:5px;max-width:none}.btns button{flex:1 0 auto;padding:6px 8px;font-size:14px}#list h2{font-size:16px}#box{padding:15px}#box footer{bottom:-15px}.filter input,.filter select{font-size:14px}}'+
'</style><main><a href="/admin/">← 返回管理后台</a><div id="bar"><h1>车辆管理</h1><div class="tools"><button id="reload">刷新</button><button id="sync">重新同步</button><button class="cta" id="smart">智能上架</button><button id="new">＋ 手动新增</button></div></div>'+
'<div id="notice" role="status" class="notice"></div><div class="tools"><button id="all">全部车辆</button><button id="pending"></button></div>'+
'<div class="filter"><input id="q" type="search" placeholder="品牌、车型、配置、年份或编号"><select id="kind" aria-label="车辆类型"><option value="">全部类型</option><option value="new">新车</option><option value="used">二手车</option></select>'+
'<select id="status" aria-label="状态">'+options({"":"全部状态",on:"已上架",off:"已下架",...states},"")+'</select><select id="stock" aria-label="供应">'+options({"":"全部供应",...stocks},"")+'</select><select id="currency" aria-label="币种">'+options({"":"币种",USD:"USD",RMB:"RMB"},"")+'</select>'+
'<input id="min" placeholder="最低价" type="number"><input id="max" placeholder="最高价" type="number"><select id="sort" aria-label="排序"><option value="">默认顺序</option><option value="latest">最近更新</option></select></div>'+
'<div id="total" class="total"></div><div id="list"></div><dialog id="box"><form id="dialogForm"><h2 id="heading"></h2><fieldset id="inside"></fieldset><footer><div id="warning" role="alert"></div><button type="button" id="cancel">关闭</button><span id="actions"></span></footer></form></dialog></main>';

export function mount(data,api){
  document.body.innerHTML=body;
  let busy=false,active=null,token=0;
  const box=$("box");
  function render(){
    const q=$("q").value.toLowerCase().trim(),status=$("status").value;
    const rows=data.rows.filter(r=>{
      const c=r.live||r.draft,o=r.offer;
      return [r.id,c.title,c.brand,c.model,c.year,c.trim,r.draft?.title].join(" ").toLowerCase().includes(q)&&
        (!$("kind").value||c.category===$("kind").value)&&(!$("stock").value||r.stock===$("stock").value)&&
        (!status||(status==="on"?r.listed:status==="off"?r.live&&!r.listed:r.state===status))&&
        (!$("currency").value||o.currency===$("currency").value)&&
        (!$("min").value||!expired(o)&&o.amount&&o.amount>=+$("min").value)&&(!$("max").value||!expired(o)&&o.amount&&o.amount<=+$("max").value);
    });
    if($("sort").value)rows.sort((a,b)=>(b.updated||"").localeCompare(a.updated||""));
    $("pending").textContent="发布审核 · "+data.rows.filter(r=>r.state==="pending").length;
    $("total").textContent="显示 "+rows.length+" / "+data.rows.length+" 条　已上架 "+data.rows.filter(r=>r.listed).length+" 条";
    $("list").innerHTML=rows.map(r=>{
      const c=r.live||r.draft;
      const badges='<span class="'+(r.listed?"on":"off")+'">'+(r.listed?"已上架":r.live?"已下架":"未发布")+'</span> '+
        (r.state==="clean"?"":'<span class="pending">'+states[r.state]+'</span>');
      return '<article data-id="'+r.id+'"><img alt="" loading="lazy" src="/'+esc(c.cover)+'"><div><span class="amount">'+money(r.offer)+'</span>'+badges+
        '<h2>'+esc(c.title)+'</h2><p>'+[c.category==="used"?"二手车":"新车",stocks[r.stock],esc(c.trim),esc(r.offer.port)].filter(Boolean).join(" · ")+'</p>'+
        '<small>'+esc(r.id)+' · 版本 '+r.rev+' · '+dates(r.updated)+'</small>'+(r.note?'<p>'+esc(r.note)+'</p>':'')+'</div><div class="btns">'+
        action("price","改价",true)+action("supply","供应")+(r.live?action(r.listed?"unlist":"list",r.listed?"下架":"上架"):"")+
        (r.state!=="pending"?action("edit","编辑"):"")+(r.draft?action("review",r.state==="pending"?"审核":"预览送审",true):"")+action("history","记录")+'</div></article>';
    }).join("")||"<p>没有符合条件的车辆</p>";
  }
  function message(msg){
    const n=++token;
    $("notice").textContent=msg+" "+({failed:"官网缓存暂时无法核对，请重新同步。",reload:"目录版本变化，请刷新。",pending:"等待同步，可点击重新同步。",cached:"正在核对官网版本…"}[data.status]||"");
    if(data.status==="cached")fetch("/cars.json",{cache:"no-store",signal:AbortSignal.timeout(8000)}).then(async res=>{
      const matches=res.ok&&res.headers.get("X-Vehicle-Revision")===String(data.head);
      const cars=matches?await res.json():[];
      if(n===token)$("notice").textContent=msg+" "+(matches&&cars.length===data.rows.filter(r=>r.listed).length&&data.rows.every(r=>!r.listed||cars.some(c=>c.id===r.id&&c.publicOffer?.amount===(expired(r.offer)?null:r.offer.amount)))?"官网目录已核对 · 版本 "+data.head:"官网目录待核对，请稍后刷新。");
    }).catch(()=>{if(n===token)$("notice").textContent=msg+" 官网状态待核对。"});
  }
  function lock(flag){
    busy=flag;
    for(const el of document.querySelectorAll("main button,#inside"))el.disabled=flag;
  }
  async function send(input){
    if(busy)return;
    lock(true);
    const node=box.open?$("warning"):$("notice");
    node.textContent="处理中，请稍候…";
    try{
      const result=await api(input);
      if(!result.v2)throw Error("服务版本已变化，请重新加载页面。");
      data=result;
      if(box.open)box.close();
      render();message(input&&input.action!=="sync"?(operations[input.action]||"操作")+"已保存。":"");
    }catch(e){node.textContent=e.message}
    finally{lock(false)}
  }
  function pricing(o){
    return '<div class="two">'+select("mode","报价方式",{fob:"FOB",sale:"车辆售价",ask:"价格请咨询"},o.mode)+select("currency","货币",{USD:"USD",RMB:"RMB"},o.currency)+
      input("amount","每台报价",o.amount,'type="number" min="1" max="99999999" step="1"')+input("port","报价港口",o.port,'maxlength="80"')+
      input("min","最低采购量（台）",o.min,'type="number" min="1" max="99999"')+input("until","有效期至（北京时间）",o.until,'type="date" min="'+today()+'"')+'</div><p id="delta"></p>';
  }
  function amount(){
    const ask=$("f-mode").value==="ask",prev=active?.offer,now=+$("f-amount").value;
    $("f-amount").disabled=ask;$("f-amount").required=!ask;$("f-port").disabled=$("f-mode").value!=="fob";
    $("delta").textContent=prev?.amount&&!ask&&now&&prev.currency===$("f-currency").value?
      "变动 "+(now-prev.amount).toLocaleString()+"（"+((now/prev.amount-1)*100).toFixed(2)+"%）":"";
  }
  const reason=()=>input("reason","操作原因（退回必填）","","maxlength=240");
  function editor(c){
    const desc=k=>'<label>'+names[k]+'<textarea rows="'+(k==="specs"?6:3)+'" name="'+k+'">'+esc(c[k])+'</textarea></label>';
    return (!active?input("id","固定网址编号（小写字母、数字、短横线）","","required pattern=\"[a-z0-9][a-z0-9\\x2d]{1,119}\""):"")+
      '<div class="two">'+select("category","类型",active?.live?{[c.category]:c.category==="new"?"新车":"二手车"}:{new:"新车",used:"二手车"},c.category)+
      ["brand","model","year","trim","title","caption"].map(k=>input(k,names[k],c[k],["brand","model","title"].includes(k)?"required":"")).join("")+'</div>'+
      '<h3>图片</h3><p>使用已获授权的站内图片路径，每行一张。点击缩略图选择封面。</p>'+
      input("cover","封面路径",c.cover,'placeholder="images/…" required')+'<label>图库<textarea name="photos" id="photos" rows="4">'+esc((c.photos||[]).join("\n"))+'</textarea></label><div id="thumbs" class="tools"></div>'+
      '<h3>车辆资料</h3><p>价格和供应由独立字段管理，请勿在文案中写入报价或承诺现货。</p>'+["description","specs","seo"].map(desc).join("")+
      '<details><summary>其他语言介绍</summary>'+["fr","ru","ar","es"].map(desc).join("")+'</details>'+
      (!active?select("newStock","供应状态",{unknown:"待确认",ready:"现车",order:"可预订"},"unknown")+'<h3>初始报价</h3>'+pricing({mode:"ask",currency:"USD"}):"");
  }
  function thumbs(){
    const paths=[$("f-cover").value,...$("photos").value.split("\n")].map(p=>p.trim()).filter(p=>/^images\/[\w./ -]+$/.test(p)&&!p.includes(".."));
    $("thumbs").replaceChildren(...[...new Set(paths)].slice(0,30).map(p=>{
      const b=document.createElement("button");b.type="button";b.className=$("f-cover").value===p?"cta":"";
      b.innerHTML='<img alt="选择封面" style="width:76px;height:52px" src="/'+esc(p)+'">';
      b.onclick=()=>{$("f-cover").value=p;thumbs()};return b;
    }));
  }
  async function preview(){
    const n=++token;
    $("warning").textContent="正在读取已保存版本…";$("actions").hidden=true;
    try{
      const result=await api({action:"preview",id:active.id,rev:active.rev,lang:$("lang").value});
      if(n!==token||!box.open)return;
      $("frame").srcdoc=result.html;$("warning").textContent="";$("actions").hidden=false;
    }catch(e){if(n===token)$("warning").textContent=e.message}
  }
  async function history(before=Number.MAX_SAFE_INTEGER){
    const n=++token;
    $("warning").textContent="正在读取记录…";
    try{
      const {entries}=await api({id:active.id,action:"timeline",before});
      if(n!==token||!box.open)return;
      $("warning").textContent="";
      $("older")?.remove();
      $("inside").insertAdjacentHTML("beforeend",entries.map(v=>'<section><strong>版本 '+v.rev+' · '+esc(operations[v.event]||"原始资料")+'</strong>　'+esc(v.actor)+' · '+dates(v.at)+
        '<p>'+money(v.doc.offer)+' · '+stocks[v.doc.stock]+' · '+(v.doc.listed?"已上架":"未上架")+' '+esc(v.reason)+'</p>'+
        (v.rev<active.rev?action("reprice","恢复此报价").replace("<button",'<button data-version="'+v.rev+'"')+
        (v.doc.live&&active.state!=="pending"?action("restore","恢复为草稿").replace("<button",'<button data-version="'+v.rev+'"'):""):"")+'</section>').join("")||"");
      if(entries.length===30&&entries.at(-1).rev>0){
        $("inside").insertAdjacentHTML("beforeend",'<button type="button" id="older">更早记录</button>');
        $("older").onclick=()=>history(entries.at(-1).rev);
      }
      if(!$("inside").childElementCount)$("inside").textContent="暂无修改记录";
    }catch(e){$("warning").textContent=e.message}
  }
  let sourceSpec=null;
  function show(r,which){
    sourceSpec=null;
    ++token;active=r;
    const c=r?.draft||r?.live;
    $("heading").textContent=r?c.title:"手动新增车辆";
    $("inside").innerHTML="";
    $("warning").textContent="";
    $("actions").hidden=false;
    $("actions").innerHTML="";
    box.classList.toggle("wide",which==="review");
    box.showModal();box.scrollTop=0;
    let text="",buttons="";
    if(which==="smart"){
      $("heading").textContent="新车智能上架";$("actions").replaceChildren();
      const current=token;
      import("./vehicle-intake.mjs?v=20261217-1").then(({start})=>{
        if(current===token&&box.open)sourceSpec=start({api,rows:data.rows,editor,thumbs,lock});
      }).catch(()=>{$("warning").textContent="智能上架组件加载失败，请刷新。"});
      return;
    }
    if(which==="history"){history();return}
    if(which==="review"){
      const diff=Object.keys(names).filter(k=>JSON.stringify(c[k])!==JSON.stringify(r.live?.[k]));
      text='<p>报价 '+money(r.offer)+' · '+stocks[r.stock]+' · '+(r.live?(r.listed?"保留上架":"保持下架"):"首次发布，按供应状态上架")+'</p>'+
        '<details open><summary>资料变更 · '+diff.length+' 项</summary>'+diff.map(k=>'<section><strong>'+names[k]+'</strong><p>原　'+esc(r.live?.[k]||"—")+'</p><p>新　'+esc(c[k])+'</p></section>').join("")+'</details>'+
        '<div class="tools"><select id="lang" aria-label="预览语言">'+options({en:"English",fr:"Français",ru:"Русский",es:"Español",ar:"العربية"},"en")+'</select>'+action("desktop","电脑")+action("mobile","手机 390px")+'</div>'+
        '<iframe title="拟发布详情预览" sandbox id="frame"></iframe>'+reason();
      buttons=r.state==="pending"?action("withdraw","撤回")+action("reject","退回")+action("approve","审核通过并发布",true):r.state==="draft"?action("submit","提交审核",true):"请修改后再送审";
    }else if(which==="price"){
      text='<p>当前报价 '+money(r.offer)+' · 保存后同步官网，不改变上下架状态</p>'+pricing(r.offer)+reason();
      buttons=action("price","确认改价",true);
    }else if(which==="supply"){
      text=select("stock","供应状态",stocks,r.stock)+"<p>售罄或暂停供应将自动下架。恢复供应需要再次点上架。</p>"+reason();
      buttons=action("supply","保存供应状态",true);
    }else if(which==="unlist"||which==="list"){
      text="<p>"+(which==="unlist"?"下架后停止展示报价及该车询价，保留原网址。":"请核实供应及最新报价。已售罄、暂停供应或报价过期时无法直接上架。")+"</p><p>"+money(r.offer)+" · "+stocks[r.stock]+"</p>"+reason();
      buttons=action(which,"确认"+operations[which],true);
    }else{
      text=editor(c||{});buttons=action(which,"保存草稿",true);
    }
    $("inside").innerHTML=text;
    $("actions").innerHTML=buttons;
    if($("lang")){$("lang").onchange=preview;preview()}
    if($("f-mode"))amount();
    if($("photos"))thumbs();
    box.scrollTop=0;
  }
  $("dialogForm").oninput=e=>{
    if($("f-mode"))amount();
    if(["photos","f-cover"].includes(e.target.id))thumbs();
  };
  $("dialogForm").onsubmit=e=>e.preventDefault();
  box.onclick=e=>{
    const btn=e.target.closest("button[data-act]");
    if(!btn||busy)return;
    const act=btn.dataset.act;
    if(act==="desktop"||act==="mobile"){
      $("frame").style.maxWidth=act==="desktop"?"100%":"390px";return;
    }
    if(!$("dialogForm").reportValidity())return;
    const f=Object.fromEntries(new FormData($("dialogForm")));
    const request={id:active?.id||f.id,rev:active?.rev||0,action:act,reason:f.reason||""};
    if(act==="reject"&&!request.reason.trim()){$("warning").textContent="请填写退回原因";return}
    if(act==="create"||act==="edit"){
      request.content=Object.fromEntries(Object.keys(names).map(k=>[k,k==="photos"?f.photos.split("\n").map(p=>p.trim()).filter(Boolean):f[k]]));
    }
    if(act==="create"){
      request.stock=f.newStock;
      if(sourceSpec)request.sourceSpec=sourceSpec();
    }
    if(act==="price"||act==="create"){
      request.offer={mode:f.mode,amount:f.mode==="ask"?null:Number(f.amount),currency:f.currency,port:f.port||"",min:f.min?Number(f.min):null,until:f.until};
      const old=active?.offer,o=request.offer;
      if(old?.amount&&o.amount&&(old.currency!==o.currency||Math.abs(o.amount-old.amount)*5>old.amount)){
        if(!confirm("变动超过 20% 或币种已更改。确认从 "+money(old)+" 调整为 "+money(o)+"？"))return;
        request.confirmed=true;
      }
    }
    if(act==="supply")request.stock=f.stock;
    if(["restore","reprice"].includes(act)){
      request.version=Number(btn.dataset.version);
      if(!confirm(act==="restore"?"确认用此版本的资料替换当前草稿？需再次审核。":"确认恢复完整报价条件？当前 "+money(active.offer)+"，将恢复为 "+btn.closest("section").querySelector("p").textContent))return;
      request.confirmed=true;
    }
    if(act==="approve"&&!confirm("确认按预览内容发布？请确认图片授权和报价。"))return;
    send(request);
  };
  $("cancel").onclick=()=>box.close();
  box.oncancel=e=>{if(busy)e.preventDefault()};
  box.onclose=()=>{if(box.open)return;$("inside").replaceChildren()};
  $("list").onclick=e=>{
    const btn=e.target.closest("button[data-act]");
    if(btn&&!busy)show(data.rows.find(r=>r.id===btn.closest("article").dataset.id),btn.dataset.act);
  };
  for(const k of ["q","kind","status","stock","currency","min","max","sort"])$(k).oninput=render;
  function filter(v){
    for(const k of ["q","kind","stock","currency","min","max"])$(k).value="";
    $("status").value=v;render();
  }
  $("all").onclick=()=>filter("");
  $("pending").onclick=()=>filter("pending");
  $("smart").onclick=()=>show(null,"smart");
  $("new").onclick=()=>show(null,"create");
  $("reload").onclick=()=>send();
  $("sync").onclick=()=>send({action:"sync"});
  filter(location.hash==="#review"?"pending":"");message("");
  if(location.hash==="#intake")show(null,"smart");
}
