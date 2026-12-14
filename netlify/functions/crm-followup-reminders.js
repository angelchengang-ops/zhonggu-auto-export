const {launch}=require("../lib/followup");
const {dispatch}=require("../lib/followup-notices");

exports.handler=async event=>{
  const start=launch();
  // Set only in production after approval. No default activation in previews or tests.
  if(!(Date.now()>=start) || process.env.CONTEXT && process.env.CONTEXT!=="production")
    return {statusCode:200,body:""};
  try{
    const result=await dispatch(event,start);
    console.info("[followup] reminder queue",result);
    return {statusCode:result.errors?500:200,body:""};
  }catch{
    console.warn("[followup] reminder queue unavailable");
    return {statusCode:503,body:""};
  }
};
