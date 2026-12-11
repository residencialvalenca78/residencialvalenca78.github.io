/* Service worker do app. V1.12.1: REDE PRIMEIRO (sempre a versão publicada; o cache só serve offline) e instalação que ignora o cache HTTP
   (o GitHub Pages guarda arquivos por até 10 min; sem 'reload' o cache novo nascia com arquivos velhos). */
const CACHE='condominio-shell-v1-31-2';
const ASSETS=['./','./index.html','./cobranca.js','./boleto.js','./auth.js','./caixa.js','./ofx.js','./extrato.js','./cobranca-ui.js','./dashboard-fin.js','./contas-pagar.js','./categorias.js','./fin-comum.js','./previsao-mensal.js','./boletos-ui.js','./avisos-ui.js','./documentos-ui.js','./ocorrencias-ui.js','./manutencao-ui.js','./enquetes-ui.js','./backup-ui.js','./notificacoes-ui.js','./prestacao-ui.js','./contas-receber.js','./aplicacao.js','./previsao.js','./dre.js','./config.js','./vendor/supabase.js','./vendor/jspdf.umd.min.js','./vendor/jspdf.plugin.autotable.min.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  /* só o próprio app: chamadas ao Supabase (outro domínio), dados financeiros (/data/) e gravações nunca passam pelo cache */
  if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.includes('/data/'))return;
  event.respondWith(fetch(req,{cache:'no-cache'}).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(req,copy));}
    return response;
  }).catch(()=>caches.match(req).then(hit=>hit||caches.match('./index.html'))));
});
/* V1.29: notificação no celular. O alerta leva título, texto e a aba a abrir. */
self.addEventListener('push',event=>{
  let d={};try{d=event.data?event.data.json():{};}catch(e){d={titulo:'Edifício Valença',corpo:event.data?event.data.text():''};}
  event.waitUntil(self.registration.showNotification(d.titulo||'Edifício Valença',{body:d.corpo||'',icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',tag:(d.pagina||'geral')+'-'+Date.now(),data:{pagina:d.pagina||'inicio'}}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const pagina=(event.notification.data&&event.notification.data.pagina)||'inicio',alvo=new URL('./?ir='+encodeURIComponent(pagina),self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(lista=>{
    for(const c of lista){if(c.url.startsWith(self.registration.scope)&&'focus' in c){c.postMessage({ir:pagina});return c.focus();}}
    return self.clients.openWindow(alvo);
  }));
});
