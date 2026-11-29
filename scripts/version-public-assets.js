const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const hash = file => createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex').slice(0,12);
const modalFile = 'assets/js/whatsapp-lead-modal.js';
const configFile = path.join(ROOT, 'assets/js/whatsapp-config.js');
const config = fs.readFileSync(configFile, 'utf8');
const modalStyle = 'assets/css/whatsapp-lead-modal.css';
const nextConfig = config.replace(/const MODAL_SCRIPT = "[^"]+";/, `const MODAL_SCRIPT = "/${modalFile}?v=${hash(modalFile)}";`)
  .replace(/const MODAL_STYLE = "[^"]+";/, `const MODAL_STYLE = "/${modalStyle}?v=${hash(modalStyle)}";`);
if (config !== nextConfig) fs.writeFileSync(configFile, nextConfig);
const hashes = Object.fromEntries(['assets/js/tracking-config.js', 'assets/js/lead-tracking.js', 'style.css', 'lead-gen.js', 'assets/js/inquiry-channels.js', 'assets/js/car-sourcing-v1.js', 'assets/js/sales-actions.js', 'assets/css/sales-actions.css', 'assets/css/company-operations.css', 'assets/js/company-operations.js', 'assets/css/car-sourcing.css', 'assets/css/xiaoma-five-door.css', 'script.js', 'assets/js/phone-input.js', 'assets/js/whatsapp-config.js', modalFile, modalStyle].map(file => [`/${file}`, hash(file)]));
const ignored = new Set(['node_modules','tmp','admin','ops','data','media-inbox','media-processed','media-trash']);
let changed = 0;
function walk(dir) {
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    if(entry.name.startsWith('.') || ignored.has(entry.name)) continue;
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) { walk(file); continue; }
    if(!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const old=fs.readFileSync(file,'utf8');
    const next=old.replace(/\b(src|href)=(['"])([^'"]+)\2/g,(match,attr,quote,value)=>{
      let url;
      try { url=new URL(value,`https://zhongguauto.com/${path.relative(ROOT,file).replace(/\\/g,'/')}`); } catch { return match; }
      if(url.origin!=='https://zhongguauto.com' || !hashes[url.pathname]) return match;
      url.searchParams.set('v',hashes[url.pathname]);
      const base=value.split(/[?#]/)[0];
      return `${attr}=${quote}${base}${url.search}${url.hash}${quote}`;
    });
    if(old!==next) { fs.writeFileSync(file,next); changed++; }
  }
}
walk(ROOT);
console.log(`Content-versioned shared assets in ${changed} public pages.`);
