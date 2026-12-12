const {mode} = require("../lib/crm-postgres");
const {importNetlifyFormsIfConfigured} = require("./crm-store");
const {indexedPage} = require("../lib/inquiry-search");

exports.handler = async () => {
  const backend = await mode();
  if (backend === "drain") return {statusCode:200, body:""};
  try {
    await importNetlifyFormsIfConfigured();
  } finally {
    if (backend === "postgres") await indexedPage({warmOnly:true}, 4);
  }
  return {statusCode:200, body:""};
};
