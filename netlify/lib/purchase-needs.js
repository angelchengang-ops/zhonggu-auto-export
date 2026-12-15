// Staff-confirmed preferences, independent of the original inquiry budget and source.
const choices = {
  vehicleNeeds:["新车（0公里二手车）","二手车"],
  tradeModes:["常规交易","撮合交易"],
  energyTypes:["燃油","纯电","混动"]
};
const amounts=["unitMinUSD","unitMaxUSD"];
const keys=[...Object.keys(choices),...amounts];
const limits=Object.fromEntries(keys.map(k=>[k,choices[k]?choices[k].join("、").length:9]));
function fail(message){ throw Object.assign(new Error(message),{statusCode:400}); }
function validate(input){
  const out={};
  for(const key of keys){
    const raw=input[key];
    if(raw===undefined || raw==="")continue;
    if(typeof raw!=="string" || raw.length>limits[key])fail("请检查采购需求格式。");
    if(choices[key]){
      const parts=raw.split("、");
      const selected=choices[key].filter(x=>parts.includes(x));
      if(parts.length!==selected.length)fail("请选择有效且不重复的采购需求。");
      out[key]=selected.join("、");
    }else{
      if(!/^[1-9]\d{0,8}$/.test(raw))fail("单台预算请填写不超过 9 位的正整数美元。");
      out[key]=raw;
    }
  }
  if(Number(out.unitMinUSD)>Number(out.unitMaxUSD))fail("单台预算下限不能高于上限。");
  return out;
}
function stored(body){
  return Object.fromEntries(keys.filter(k=>typeof body[k]==="string" && body[k]).map(k=>[k,body[k]]));
}
function active(params){return keys.some(k=>params.get(k));}
function predicate(params){
  if(!active(params))return null;
  const wanted=Object.entries(choices).map(([k,options])=>[k,params.get(k),options]).filter(([,v])=>v);
  for(const [,v,options] of wanted)if(v!=="待确认" && !options.includes(v))fail("采购需求筛选无效。");
  const {unitMinUSD:min,unitMaxUSD:max}=validate(Object.fromEntries(amounts.map(k=>[k,params.get(k)||""])));
  return item=>{
    for(const [k,value] of wanted){
      if(value==="待确认" ? Boolean(item[k]) : !(item[k]||"").split("、").includes(value))return false;
    }
    if(!min && !max)return true;
    if(!item.unitMinUSD && !item.unitMaxUSD)return false;
    return !(Number(item.unitMaxUSD)<Number(min) || Number(item.unitMinUSD)>Number(max));
  };
}
module.exports={keys,limits,validate,stored,active,predicate};
