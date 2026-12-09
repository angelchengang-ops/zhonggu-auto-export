module.exports = function memoryStore() {
  const rows = new Map();
  return {
    async getWithMetadata(key) { return structuredClone(rows.get(key) || null); },
    async get(key) { return structuredClone(rows.get(key)?.data || null); },
    async list({prefix}) { return {blobs:[...rows.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}; },
    async setJSON(key, data, condition={}) {
      const row=rows.get(key);
      if ((row && condition.onlyIfNew) || (condition.onlyIfMatch && condition.onlyIfMatch!==row?.etag)) return {modified:false};
      rows.set(key,{data:structuredClone(data),etag:String(Number(row?.etag||0)+1)});
      return {modified:true};
    }
  };
};
