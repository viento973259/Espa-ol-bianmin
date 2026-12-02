const form=document.querySelector('form'), statusLine=document.querySelector('#status');
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const utf8=new TextEncoder();
let packed;
async function unlock(saved){
 form.querySelector('button').disabled=true;
 statusLine.textContent='正在打开课程…';
 try {
  if(!packed){
   const r=await fetch('course.bin');
   if(!r.ok)throw Error('load');
   packed=new Uint8Array(await r.arrayBuffer());
  }
  let raw;
  if(saved)raw=decode(saved);
  else{
   const base=await crypto.subtle.importKey('raw',utf8.encode(form.elements.pw.value),'PBKDF2',false,['deriveBits']);
   raw=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:packed.slice(0,16),iterations:600000,hash:'SHA-256'},base,256));
  }
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:packed.slice(16,28)},key,packed.slice(28));
  const {html,files,attachments}=await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  const urls=new Map();
  for(const [name,[type,encoded]] of Object.entries(files))urls.set(name,URL.createObjectURL(new Blob([decode(encoded)],{type})));
  // Resolve against the original file path, never against a generated blob URL.
  function courseAsset(name,from=''){
   if(typeof name!=='string'||!name||/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(name))return name;
   try{
    const path=new URL(name,new URL(from,'https://course.invalid/'));
    const url=urls.get(decodeURIComponent(path.pathname.slice(1)));
    return url?url+path.hash:name;
   }catch{return name;}
  }
  function rewriteCSS(css,from=''){
   return css.replace(/url\(\s*(?:(['"])(.*?)\1|([^'"\)]*))\s*\)/gi,(all,quote,quoted,bare)=>{
    const original=(quoted??bare).trim(),resolved=courseAsset(original,from);
    return resolved===original?all:'url("'+resolved+'")';
   });
  }
  for(const [name,[type,encoded]] of Object.entries(files)){
   if(type.split(';')[0]!=='text/css')continue;
   const css=rewriteCSS(new TextDecoder().decode(decode(encoded)),name);
   URL.revokeObjectURL(urls.get(name));
   urls.set(name,URL.createObjectURL(new Blob([css],{type})));
  }
  window.courseAsset=name=>courseAsset(name);
  bindPrivateVideos(attachments, key, courseAsset);
  try{sessionStorage.setItem('eli-course',btoa(String.fromCharCode(...raw)))}catch{}
  const page=html.replace(/\b(src|href|poster)=(['"])(.*?)\2/g,(all,attr,quote,name)=>attr+'='+quote+courseAsset(name)+quote)
   .replace(/\bstyle=(['"])(.*?)\1/g,(all,quote,css)=>'style='+quote+rewriteCSS(css).replaceAll(quote,quote==='"'?'&quot;':'&#39;')+quote);
  document.open();document.write(page);document.close();
  if(attachments)bindPrivateDownloads(attachments,key,urls);
 }catch(e){
  try{sessionStorage.removeItem('eli-course')}catch{}
  statusLine.textContent=e.name==='OperationError'?'课程密码不正确，请再试一次。':'课程加载失败，请刷新后再试。';
  form.querySelector('button').disabled=false;
 }
}
async function readPrivateAttachment(attachment, name, key, signal) {
 const response = await fetch(attachment.url, {cache:'no-store', signal});
 if (!response.ok) throw Error('download');
 const encrypted = new Uint8Array(await response.arrayBuffer());
 if (encrypted.length !== 12 + attachment.size + 16) throw Error('incomplete');
 const bytes = await crypto.subtle.decrypt({
  name:'AES-GCM', iv:encrypted.subarray(0,12), additionalData:utf8.encode(name)
 }, key, encrypted.subarray(12));
 return new Blob([bytes], {type:attachment.type});
}

function bindPrivateVideos(attachments, key, courseAsset) {
 const active = new Map();
 window.courseVideoURL = async name => {
  const attachment = attachments?.[name];
  if (attachment?.type !== 'video/mp4') {
   if (name.startsWith('media/course-videos/')) throw Error('missing video');
   return courseAsset(name);
  }
  let entry = active.get(name);
  if (!entry) {
   entry = {users:0, controller:new AbortController()};
   active.set(name, entry);
   entry.ready = readPrivateAttachment(attachment, name, key, entry.controller.signal).then(blob => {
    if (entry.controller.signal.aborted) throw Error('video no longer needed');
    entry.url = URL.createObjectURL(blob);
    return entry.url;
   }).catch(error => {
    if (active.get(name) === entry) active.delete(name);
    throw error;
   });
  }
  entry.users++;
  return entry.ready;
 };
 window.releaseCourseVideo = name => {
  const entry = active.get(name);
  if (!entry || --entry.users > 0) return;
  active.delete(name);
  entry.controller.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
 };
}

// Delegate to the live course document because lesson navigation replaces links.
function bindPrivateDownloads(attachments, key, urls) {
 const pending = new Map();
 const notices = new WeakMap();
 const paths = new Map(Object.keys(attachments).filter(name=>attachments[name].type!=='video/mp4').map(name=>[new URL(name,document.baseURI).href,name]));
 function inform(link, message) {
  let notice = notices.get(link);
  if (!notice) {
   notice = document.createElement('span');
   notice.setAttribute('role','status');
   notice.setAttribute('aria-live','polite');
   notice.style.cssText = 'display:block;grid-column:1/-1;font-size:.86rem;';
   link.after(notice);
   notices.set(link, notice);
  }
  notice.textContent = message;
 }
 document.addEventListener('click', async event => {
  const link = event.target.closest?.('a[download]');
  if (!link || event.defaultPrevented) return;
  const target = new URL(link.href, document.baseURI);
  target.search='';
  target.hash='';
  const name=paths.get(target.href);
  if (!name) return;
  if (urls.has(name)) {
   link.href = urls.get(name);
   return; // The browser's default action uses the ready blob.
  }
  event.preventDefault();
  inform(link,'正在准备原教材，请稍候…');
  link.setAttribute('aria-busy','true');
  if (pending.has(name)) {
   pending.get(name).add(link);
   return;
  }
  const links = new Set([link]);
  pending.set(name, links);
  try {
   const url = URL.createObjectURL(await readPrivateAttachment(attachments[name], name, key));
   urls.set(name,url);
   let active;
   for (const item of links) {
    item.href = url;
    if (item.isConnected) active = item;
    inform(item,'原教材已准备好。若下载未开始，请再次点链接保存。');
   }
   if (active) active.click();
  } catch {
   for (const item of links) inform(item,'原教材下载失败，请再点一次重试。');
  } finally {
   for (const item of links) item.removeAttribute('aria-busy');
   pending.delete(name);
  }
 });
}
form.onsubmit=e=>{e.preventDefault();unlock()};
try{const saved=sessionStorage.getItem('eli-course');if(saved)unlock(saved)}catch{}
