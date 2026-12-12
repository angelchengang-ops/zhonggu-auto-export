const {drain} = require("../lib/crm-intake");
exports.handler = async event => {
  const result = await drain(event);
  console.info("[crm] intake processing", result);
  return {statusCode:result.errors ? 503 : 200, body:""};
};
