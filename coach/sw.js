const CACHE='amiri-v22';
const CORE=['./','./index.html','./manifest.json','./icon-180.png','./icon-192.png','./icon-512.png','./vazirmatn.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const u=new URL(req.url);
  if(u.origin!==self.location.origin||u.pathname.startsWith('/api/')||u.pathname.startsWith('/_/'))return;
  const isPage=req.mode==='navigate'||/\/(index\.html)?$/.test(new URL(req.url).pathname);
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(req,{ignoreSearch:true})||(isPage?await c.match('./index.html'):null);
    const net=fetch(req).then(r=>{if(r&&(r.ok||r.type==='opaque'))c.put(isPage?'./index.html':req,r.clone());return r;});
    if(!isPage)return hit||net.catch(()=>hit);
    // page: try network first (so updates arrive), fall back to cache after 3.5s or when offline/filtered
    if(!hit)return net;
    return Promise.race([net.catch(()=>hit),new Promise(r=>setTimeout(()=>r(hit),3500))]);
  }));
});
// ---- phone notifications ----
self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json():{};}catch(x){d={title:'امیری',body:e.data?e.data.text():''};}
  const title=d.title||'امیری';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title,{body:d.body||'',tag:d.tag||undefined,renotify:true,icon:'icon-192.png',badge:'icon-192.png',data:{url:d.url||'./'},lang:'fa',dir:'rtl'}),
    (self.navigator&&self.navigator.setAppBadge)?self.navigator.setAppBadge().catch(()=>{}):Promise.resolve()
  ]));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if(c.url.startsWith(self.registration.scope)&&'focus' in c)return c.focus();}return self.clients.openWindow(url);}));
});
