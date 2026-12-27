// Generated URLs include only this page's entry graph. Keep the previous
// worker serving its matching assets until all its tabs have closed.
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})))))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('confeitaria-')&&key!==version)await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==location.origin)return
  const key=url.pathname==='/confeitaria/'?urls[0]:url.pathname
  if(urls.includes(key))event.respondWith(caches.open(version).then(async c=>(await c.match(key))||fetch(event.request)))
})
