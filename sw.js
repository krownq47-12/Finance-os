// Primero la red; sin internet abre la última versión guardada. Nunca guarda datos de la cuenta.
const C='fos-d043920831',F=['./','index.html','cloud.js','supabase.js','manifest.webmanifest','icon-192.png'];
const red=q=>new Promise((s,n)=>{const t=setTimeout(()=>n(0),5000);fetch(q).then(r=>{clearTimeout(t);s(r)},x=>{clearTimeout(t);n(x)})});
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('fos-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(red(e.request).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put(e.request,k))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))))});
