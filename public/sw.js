// scripts/vite-build.mjs substitutes the current package version and hashed entry assets.
const CACHE_NAME = 'unhyu-manager-__BUILD_VERSION__';
const BASE_PATH = new URL(self.registration.scope).pathname;
const CORE_ASSETS = /*__BUILD_ASSETS__*/ [];
const APP_SHELL = [
  BASE_PATH,
  ...CORE_ASSETS.map(asset => BASE_PATH + asset),
  `${BASE_PATH}manifest.webmanifest`,
  `${BASE_PATH}icons/unhyu-app-icon-v5-192.png`,
  `${BASE_PATH}icons/unhyu-app-icon-v5-512.png`,
  `${BASE_PATH}icons/unhyu-app-icon-v5-maskable-512.png`,
  `${BASE_PATH}icons/unhyu-apple-touch-icon-v5.png`,
  `${BASE_PATH}branding/company-mark-color.png`,
  `${BASE_PATH}branding/harbor-sticker-v2.webp`,
  `${BASE_PATH}branding/gwangyang-car-carrier-v1.webp`,
];
const usable = response => response && response.ok && response.status === 200 && response.type !== 'opaque';
self.addEventListener('install', event => {
  // Never replace a fully cached version with a partly downloaded app.
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async asset=>{
      const response=await fetch(asset,{cache:'reload'});
      if(!usable(response)||/\.(js|css)$/.test(asset)&&response.headers.get('content-type')?.includes('text/html'))throw new Error('Required app asset unavailable: '+asset);
      await cache.put(asset,response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('unhyu-manager-')&&key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(BASE_PATH))return;
  // Never cache mutable external feed payloads or private Firebase/API responses.
  if(url.pathname.includes('/port-data/')||url.pathname.endsWith('/weather.json')||url.pathname.endsWith('/pilot.json'))return;
  const navigation=request.mode==='navigate'||request.destination==='document';
  if(navigation){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request,{cache:'no-store'});
        if(usable(response)){
          // Keep this version's complete shell until the new version installs.
          return response;
        }
      }catch{}
      const cached=await (await caches.open(CACHE_NAME)).match(BASE_PATH);
      if(cached)return cached;
      return new Response('앱을 처음 열 때는 인터넷 연결이 필요합니다.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    })());
    return;
  }
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const existing=await cache.match(request);
    if(existing)return existing;
    const response=await fetch(request);
    const isScriptStyle=request.destination==='script'||request.destination==='style'||/\.(js|css|wasm)$/.test(url.pathname);
    // OCR assets are fetched only when needed. Do not accumulate large models in the SW cache.
    const ocr=url.pathname.includes('/ocr/')||url.pathname.includes('/ocr-neural/')||/\.wasm$/.test(url.pathname);
    if(usable(response)&&!ocr&&(!isScriptStyle||!response.headers.get('content-type')?.includes('text/html')))await cache.put(request,response.clone());
    return response;
  })());
});
