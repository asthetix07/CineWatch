self.addEventListener("install",event=>event.waitUntil(caches.open("cinewatch-static-v3").then(c=>c.add("/icon.png"))));
self.addEventListener("fetch",event=>{
  const r=event.request,u=new URL(r.url);
  if(r.method!=="GET"||u.origin!==location.origin) return;
  if(r.mode==="navigate") event.respondWith(fetch(r).catch(()=>new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cinewatch</title><body style="background:#140b09;color:#F6EBCE;font:16px system-ui;padding:10%"><img src="/icon.png" width="48" alt=""><h1>Cinewatch is offline</h1><p style="color:#E5BF89">Reconnect to discover movies. Your saved library stays in this browser.</p><a style="color:#F8FCAC" href="">Try again</a></body></html>',
    {headers:{"Content-Type":"text/html; charset=utf-8"}})));
  else if(u.pathname==="/icon.png") event.respondWith(caches.open("cinewatch-static-v3").then(c=>c.match(r)).then(x=>x||fetch(r)));
});
