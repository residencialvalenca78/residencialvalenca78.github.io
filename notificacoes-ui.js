/* V1.29 — Novidades e notificações.
   a) Dentro do app: selos com números no menu (Ocorrências, Avisos, Documentos, Enquetes, Convites) e o quadro "Novidades" no Início.
   b) No celular (push): botão "Ativar notificações neste aparelho". Depois de gravar algo que gera alerta, o app pede à função
      "enviar-push" do Supabase que entregue os alertas pendentes. No iPhone, só funciona com o app instalado na tela de início. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const VAPID_PUBLICA = 'BL2uEtrWl89J4EYjI2GHSdQdctGLAywqwguZyeurAY_xtWdEbgUKi96hQ1gT9ZhdRKuP05zclot4EL9kevFUGpU';
  const esc = H.esc, $ = id => document.getElementById(id);
  const NV = APP.nv = { cont: {}, itens: [], ok: false, carregando: false, em: 0, uid: null, push: null, pushMsg: '' };
  const ABAS_VISTAS = ['ocorrencias', 'documentos', 'enquetes', 'convites'];
  const NO_MENU = ['ocorrencias', 'documentos', 'enquetes', 'convites'];   // ficam dentro do "Menu" na barra de baixo

  async function carregar(forcar) {
    if (!APP.on || NV.carregando || (!forcar && NV.ok && Date.now() - NV.em < 45000)) return;
    NV.carregando = true;
    try {
      const r = await APP.sb.rpc('novidades', {});
      if (!r.error && r.data) Object.assign(NV, { cont: r.data.contagem || {}, itens: r.data.itens || [] });
    } catch (e) { /* sem novidades: segue */ }
    Object.assign(NV, { ok: true, em: Date.now() });   // mesmo com erro: tenta de novo só daqui a 45 s (evita repetir sem parar)
    NV.carregando = false;
    if (page === 'inicio') render(); else selos();
  }
  window.novidadesRecarregar = () => carregar(true);

  /* selos no menu lateral, na barra de baixo e nos cartões do Menu */
  function selos() {
    document.querySelectorAll('.selo-nv').forEach(e => e.remove());
    if (!APP.on) return;
    const pos = (el, n) => { if (!el || !n) return; const s = document.createElement('span'); s.className = 'selo-nv'; s.textContent = n > 9 ? '9+' : String(n); s.setAttribute('aria-label', n + ' novidades'); el.appendChild(s); };
    Object.keys(NV.cont).forEach(k => {
      const n = NV.cont[k]; if (!n || page === k) return;
      document.querySelectorAll('.side [data-page="' + k + '"], .bottomnav [data-page="' + k + '"], #content .sectiongrid [data-go="' + k + '"]').forEach(el => pos(el, n));
    });
    const menu = NO_MENU.reduce((s, k) => s + (page === k ? 0 : (NV.cont[k] || 0)), 0);
    if (menu) pos(document.querySelector('.bottomnav [data-page="menu"]'), menu);
  }

  /* quadro do Início */
  const quando = d => { const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
    return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : new Date(d).toLocaleDateString('pt-BR'); };
  window.novidadesInicio = function () {
    if (!APP.on) return '';
    if (!NV.ok) { carregar(); return ''; }
    const lista = NV.itens.length ? '<div class="list">' + NV.itens.map(i => '<button class="listrow" style="width:100%;text-align:left;background:none;border:0;cursor:pointer" data-go="' + esc(i.pagina) + '"><div class="doticon">●</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(i.titulo) + '</div><div class="rowmeta">' + esc(i.texto) + ' · ' + quando(i.quando) + '</div></div></button>').join('') + '</div>'
      : '<div class="empty" style="padding:8px 0">Nada novo desde a sua última visita.</div>';
    return '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>Novidades</h2>' + (NV.itens.length ? '<span class="pill amber">' + NV.itens.length + '</span>' : '') + '</div>' + lista + pushHtml() + '</div>';
  };

  /* notificação no celular */
  const suportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function pushHtml() {
    let t;
    if (iphone() && !instalado()) t = '<p class="smallnote" style="margin:0">🔔 Para receber notificações no iPhone, instale o app: toque em <b>Compartilhar</b> (□↑) e depois em <b>Adicionar à Tela de Início</b>. Abra o app pelo ícone e ative aqui.</p>';
    else if (!suportado()) t = '<p class="smallnote" style="margin:0">Este navegador não recebe notificações.</p>';
    else if (Notification.permission === 'denied') t = '<p class="smallnote" style="margin:0">As notificações estão bloqueadas para este app nas configurações do aparelho.</p>';
    else if (NV.push === true) t = '<p class="smallnote" style="margin:0">🔔 Notificações ativas neste aparelho. <button class="linkbtn" id="nv-push-off">Desativar</button></p>';
    else if (NV.push === false) t = '<button class="btn secondary small" id="nv-push-on">🔔 Ativar notificações neste aparelho</button><p class="smallnote" style="margin:6px 0 0">' +
      (role === 'morador' ? 'Avisa quando houver aviso, enquete ou resposta nas suas ocorrências.' : role === 'sindico' ? 'Avisa quando abrirem ou comentarem ocorrências, e quando houver aviso ou enquete.' : 'Avisa quando abrirem ocorrências e quando houver aviso ou enquete.') + '</p>';
    else t = '';
    if (!t && !NV.pushMsg) return '';
    return '<div style="border-top:1px solid var(--line,#e5e7eb);margin-top:12px;padding-top:12px">' + t + (NV.pushMsg ? '<p class="agerro" style="margin:6px 0 0">' + esc(NV.pushMsg) + '</p>' : '') + '</div>';
  }
  async function estadoPush() {
    if (!suportado()) { NV.push = null; return; }
    try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); NV.push = !!s; } catch (e) { NV.push = false; }
    if (page === 'inicio') render();
  }
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
  async function ativar() {
    NV.pushMsg = '';
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { NV.pushMsg = 'Permissão não concedida. Para ativar depois, libere as notificações deste app nas configurações.'; render(); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLICA) });
      const j = sub.toJSON();
      const ap = (iphone() ? 'iPhone/iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computador') + (instalado() ? ' (app)' : ' (navegador)');
      const r = await APP.sb.rpc('salvar_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_aparelho: ap });
      if (r.error) throw r.error;
      NV.push = true;
    } catch (e) { NV.pushMsg = 'Não foi possível ativar: ' + H.msg(e); }
    render();
  }
  async function desativar() {
    try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription();
      if (s) { await APP.sb.rpc('remover_push', { p_endpoint: s.endpoint }); await s.unsubscribe(); } NV.push = false; }
    catch (e) { NV.pushMsg = H.msg(e); }
    render();
  }

  /* depois de gravar algo que gera alerta, pede o envio dos alertas pendentes */
  const GERAM_ALERTA = new Set(['abrir_ocorrencia', 'comentar_ocorrencia', 'mudar_status_ocorrencia', 'salvar_aviso', 'salvar_enquete']);
  let tEnvio = null;
  const rpcOrig = APP.sb.rpc.bind(APP.sb);
  APP.sb.rpc = function (nome, args, opts) {
    if (!GERAM_ALERTA.has(nome)) return rpcOrig(nome, args, opts);
    // executa uma única vez (o construtor do Supabase repete a chamada a cada .then) e devolve o mesmo resultado
    const pr = Promise.resolve(rpcOrig(nome, args, opts));
    pr.then(r => {
      if (r && r.error) return;
      clearTimeout(tEnvio);
      tEnvio = setTimeout(() => { try { APP.sb.functions.invoke('enviar-push', { body: {} }).catch(() => {}); } catch (e) { /* sem push: segue */ } }, 600);
    }, () => {});
    return pr;
  };

  const css = document.createElement('style');
  css.textContent = '.selo-nv{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin-left:6px;border-radius:9px;background:#c0392b;color:#fff;font-size:11px;font-weight:700;line-height:1;vertical-align:middle}' +
    '.bottomnav button{position:relative}.bottomnav .selo-nv{position:absolute;top:2px;left:calc(50% + 6px);margin:0}.navcard,.sectiongrid [data-go]{position:relative}';
  document.head.appendChild(css);

  // tocar na notificação abre o app na aba certa (?ir=aba, ou mensagem do service worker com o app já aberto)
  const PAGINAS_OK = ['inicio', 'ocorrencias', 'avisos', 'enquetes', 'documentos', 'convites', 'manutencoes', 'cobranca'];
  try { const ir = new URLSearchParams(location.search).get('ir'); if (PAGINAS_OK.includes(ir)) { APP.irDepois = ir; history.replaceState(null, '', location.pathname + location.hash); } } catch (e) { /* ok */ }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { const ir = ev.data && ev.data.ir; if (PAGINAS_OK.includes(ir) && APP.on) go(ir); });
  let ultimaPagina = null;
  const renderAnterior = window.render;
  window.render = function () {
    const uid = APP.on && APP.perfil && APP.perfil.user_id;
    if (APP.on && NV.uid !== uid) { NV.uid = uid; Object.assign(NV, { cont: {}, itens: [], ok: false, em: 0, push: null, pushMsg: '' }); estadoPush(); }
    if (APP.on && APP.irDepois) { const ir = APP.irDepois; APP.irDepois = null; page = ir; }
    renderAnterior();
    if (!APP.on) return;
    if (page !== ultimaPagina) {
      if (ABAS_VISTAS.includes(page) && (NV.cont[page] || !NV.ok)) { NV.cont[page] = 0; NV.itens = NV.itens.filter(i => i.pagina !== page); APP.sb.rpc('marcar_visto', { p_secao: page }).then(() => {}, () => {}); }
      if (page === 'avisos') setTimeout(() => carregar(true), 1500);   // a aba Avisos marca como lidos ao abrir
      else carregar();
      ultimaPagina = page;
    }
    if (page === 'inicio') { const on = $('nv-push-on'), off = $('nv-push-off'); if (on) on.onclick = ativar; if (off) off.onclick = desativar; }
    selos();
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && APP.on) carregar(true); });
})();
