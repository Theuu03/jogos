// Update the previously installed worker without touching IndexedDB or other caches.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim()
  for(const key of await caches.keys()){
    if(key.startsWith('confeitaria-'))await caches.delete(key)
  }
  const windows=await self.clients.matchAll({type:'window'})
  await self.registration.unregister()
  await Promise.allSettled(windows.filter(tab=>tab.url.startsWith(self.registration.scope))
    .map(tab=>tab.navigate(new URL('/',self.location.origin).href)))
})()))
