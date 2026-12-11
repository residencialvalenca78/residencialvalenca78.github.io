/* V1.26 — Ocorrências ligadas ao banco (a aba era só demonstração).
   Morador: abre (título, categoria, unidade, descrição, urgente, até 3 fotos), acompanha e comenta as suas.
   Síndico: vê todas, filtra, muda a situação, responde (com foto) e avisa o morador pelo WhatsApp. Conselho: acompanha. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const CATS = ['Vazamento e hidráulica', 'Elétrica e iluminação', 'Portão e interfone', 'Limpeza', 'Barulho e convivência', 'Segurança', 'Estrutura e fachada', 'Outros'];
  const ST = { aberta: ['Aberta', 'amber'], em_andamento: ['Em andamento', 'green'], concluida: ['Concluída', ''], cancelada: ['Cancelada', ''] };
  const FOTOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
  const OC = APP.oc = { lista: [], unidades: [], minhas: [], ok: false, carregando: false, erro: '', aviso: '', filtro: 'pendentes', cat: '', seq: 0, uid: null };
  const fmt = d => d ? new Date(d).toLocaleDateString('pt-BR') : '';
  const fmtHora = d => d ? new Date(d).toLocaleDateString('pt-BR') + ' ' + new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const equipe = () => role === 'sindico' || role === 'conselho';
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  const nomeUn = id => { const u = OC.unidades.find(x => x.id === id); return u ? 'Apto ' + u.identificacao : 'Área comum'; };
  const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
  function limpa() { OC.seq++; Object.assign(OC, { lista: [], ok: false, carregando: false, erro: '' }); }

  async function carregar() {
    const seq = ++OC.seq; OC.carregando = true; OC.erro = '';
    try {
      const r = await APP.sb.from('ocorrencias').select('id,unidade_id,criado_por,titulo,descricao,status,categoria,urgente,fotos,criada_em,atualizada_em,concluida_em').order('criada_em', { ascending: false });
      if (r.error) throw r.error;
      const u = await APP.sb.from('unidades').select('id,identificacao').order('identificacao', { ascending: true });
      const v = role === 'morador' ? await APP.sb.from('vinculos_unidades').select('unidade_id').eq('user_id', APP.perfil.user_id).eq('ativo', true) : { data: [] };
      if (seq !== OC.seq) return;
      Object.assign(OC, { lista: r.data || [], unidades: u.data || [], minhas: (v.data || []).map(x => x.unidade_id), ok: true, carregando: false });
      espelharNoInicio();
    } catch (e) { if (seq !== OC.seq) return; Object.assign(OC, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'ocorrencias' || page === 'inicio') render();
  }
  // o Início conta as ocorrências pendentes reais (no lugar dos exemplos)
  function espelharNoInicio() {
    try { if (typeof occurrences === 'undefined') return;
      occurrences.splice(0, occurrences.length, ...OC.lista.map(o => ({ title: esc(o.titulo), unit: esc(nomeUn(o.unidade_id)), status: o.status === 'concluida' || o.status === 'cancelada' ? 'Concluída' : (ST[o.status] || ST.aberta)[0], tone: (ST[o.status] || ST.aberta)[1] })));
    } catch (e) { /* ok */ }
  }

  /* ---------------- lista ---------------- */
  const pendente = o => o.status === 'aberta' || o.status === 'em_andamento';
  function ocorrenciasDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (OC.uid !== uid) { OC.uid = uid; limpa(); OC.filtro = role === 'morador' ? 'todas' : 'pendentes'; }
    const botao = '<button class="btn" id="oc-nova">＋ ' + (role === 'morador' ? 'Nova ocorrência' : 'Registrar ocorrência') + '</button>';
    const sub = role === 'morador' ? 'Avise o síndico sobre um problema e acompanhe a resposta.' : 'Solicitações dos moradores: acompanhe, responda e resolva.';
    if (!OC.ok && !OC.carregando) carregar();
    if (!OC.ok) return head('Ocorrências', sub, botao) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (OC.erro) return head('Ocorrências', sub, botao) + '<div class="card"><div class="empty">' + esc(OC.erro) + '<br><button class="linkbtn" id="oc-retry">Tentar de novo</button></div></div>';
    const L = OC.lista;
    let h = head('Ocorrências', sub, botao) + (OC.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(OC.aviso) + '</p></div>' : '');
    if (equipe()) h += '<div class="grid stats">' + cardStat('Abertas', String(L.filter(o => o.status === 'aberta').length), 'Aguardando o síndico', L.some(o => o.status === 'aberta') ? 'negative' : '') +
      cardStat('Em andamento', String(L.filter(o => o.status === 'em_andamento').length), 'Sendo resolvidas') + cardStat('Urgentes', String(L.filter(o => o.urgente && pendente(o)).length), 'Abertas ou em andamento', L.some(o => o.urgente && pendente(o)) ? 'negative' : '') +
      cardStat('Concluídas', String(L.filter(o => o.status === 'concluida').length), 'Desde o início') + '</div>';
    const filtros = { pendentes: 'Abertas e em andamento', aberta: 'Abertas', em_andamento: 'Em andamento', concluida: 'Concluídas', cancelada: 'Canceladas', todas: 'Todas' };
    h += '<div class="card" style="margin-bottom:14px"><div class="toolbar"><select class="field" id="oc-filtro" aria-label="Situação">' + Object.keys(filtros).map(k => '<option value="' + k + '"' + (k === OC.filtro ? ' selected' : '') + '>' + filtros[k] + '</option>').join('') + '</select>' +
      '<select class="field" id="oc-cat" aria-label="Categoria"><option value="">Todas as categorias</option>' + CATS.map(c => '<option' + (c === OC.cat ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div></div>';
    const vis = L.filter(o => (OC.filtro === 'todas' || (OC.filtro === 'pendentes' ? pendente(o) : o.status === OC.filtro)) && (!OC.cat || o.categoria === OC.cat))
      .sort((a, b) => (pendente(b) - pendente(a)) || ((b.urgente && pendente(b)) - (a.urgente && pendente(a))) || String(b.criada_em).localeCompare(String(a.criada_em)));
    h += vis.length ? '<div class="card"><div class="list">' + vis.map(o => { const s = ST[o.status] || ST.aberta;
      return '<div class="listrow" role="button" tabindex="0" data-oc-abrir="' + esc(o.id) + '" style="cursor:pointer"><div class="doticon">⚒</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(o.titulo) + (o.urgente && pendente(o) ? ' <span class="pill red">Urgente</span>' : '') + '</div>' +
        '<div class="rowmeta">' + esc(o.categoria) + ' · ' + esc(nomeUn(o.unidade_id)) + ' · aberta em ' + fmt(o.criada_em) + (o.fotos && o.fotos.length ? ' · 📷 ' + o.fotos.length : '') + '</div></div>' +
        '<div class="rowright"><span class="pill ' + s[1] + '">' + s[0] + '</span></div></div>'; }).join('') + '</div></div>'
      : '<div class="card"><div class="empty">' + (L.length ? 'Nenhuma ocorrência com esse filtro.' : role === 'morador' ? 'Você ainda não abriu nenhuma ocorrência.<br><br>Viu um problema no prédio? Toque em <b>＋ Nova ocorrência</b>.' : 'Nenhuma ocorrência registrada.') + '</div></div>';
    return h + '<p id="oc-erro" class="agerro" role="alert"></p>';
  }
  window.ocorrenciasDbPage = ocorrenciasDbPage;

  /* ---------------- fotos ---------------- */
  async function enviarFotos(id, files) {
    const caminhos = [];
    for (const f of files) {
      if (!FOTOS[f.type]) throw new Error('Envie fotos (JPG, PNG, WEBP ou HEIC).');
      if (f.size > 8 * 1048576) throw new Error('Cada foto pode ter até 8 MB.');
      const c = APP.perfil.condominio_id + '/' + id + '/' + crypto.randomUUID() + '.' + FOTOS[f.type];
      const up = await APP.sb.storage.from('ocorrencias').upload(c, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
      caminhos.push(c);
    }
    return caminhos;
  }
  async function urlFoto(c) { const r = await APP.sb.storage.from('ocorrencias').createSignedUrl(c, 600); return r.error || !r.data ? null : r.data.signedUrl; }

  /* ---------------- nova ocorrência ---------------- */
  function formNova() {
    const opts = (equipe() ? OC.unidades : OC.unidades.filter(u => OC.minhas.includes(u.id)));
    H.modal('<div class="cardhead"><h2>' + (role === 'morador' ? 'Nova ocorrência' : 'Registrar ocorrência') + '</h2><button class="linkbtn" id="oc-x">Fechar ×</button></div><form id="oc-f" class="formgrid">' +
      '<label class="full">O que aconteceu?<input class="field" id="oc-t" maxlength="120" required placeholder="Ex.: Lâmpada queimada no corredor do 2º andar"></label>' +
      '<label>Categoria<select class="field" id="oc-c">' + CATS.map(c => '<option>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label>Onde<select class="field" id="oc-u"><option value="">Área comum</option>' + opts.map(u => '<option value="' + esc(u.id) + '"' + (role === 'morador' && opts.length === 1 ? ' selected' : '') + '>Apto ' + esc(u.identificacao) + '</option>').join('') + '</select></label>' +
      '<label class="full">Descrição<textarea class="field" id="oc-d" rows="5" maxlength="3000" required placeholder="Conte os detalhes: onde exatamente, desde quando, o que já tentou…"></textarea></label>' +
      '<label class="full">Fotos (opcional, até 3)<input class="field" type="file" id="oc-fotos" accept="image/*" multiple></label>' +
      '<label class="full" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="oc-urg"> É urgente (risco, vazamento grande, falta de luz ou água, segurança)</label>' +
      '<p id="oc-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="oc-ok">Enviar</button></div></form>');
    $('oc-x').onclick = H.fechar;
    $('oc-f').onsubmit = ev => { ev.preventDefault(); H.ocupado($('oc-ok'), async () => {
      const erro = m => { $('oc-ferro').textContent = m; };
      try {
        const fs = [...(($('oc-fotos').files) || [])];
        if (fs.length > 3) return erro('No máximo 3 fotos.');
        const id = crypto.randomUUID(), fotos = await enviarFotos(id, fs);
        await rpc('abrir_ocorrencia', { p_id: id, p_titulo: $('oc-t').value.trim(), p_descricao: $('oc-d').value.trim(), p_categoria: $('oc-c').value, p_unidade_id: $('oc-u').value || null, p_urgente: $('oc-urg').checked, p_fotos: fotos });
        H.fechar(); OC.aviso = role === 'morador' ? 'Ocorrência enviada ao síndico. Acompanhe a resposta por aqui.' : 'Ocorrência registrada.'; limpa(); render();
      } catch (e) { erro(H.msg(e)); }
    }); };
  }

  /* ---------------- detalhe ---------------- */
  function textoMorador(o, msg) {
    const s = (ST[o.status] || ST.aberta)[0];
    return '*Edifício Valença — sua ocorrência*\n*' + o.titulo + '*\nSituação: *' + s + '*' + (msg ? '\n\n' + msg : '') + '\n\nAcompanhe no app: ' + location.origin + location.pathname.replace(/index\.html$/, '');
  }
  async function detalhe(id) {
    const o = OC.lista.find(x => x.id === id); if (!o) return;
    H.modal('<div class="cardhead"><h2>' + esc(o.titulo) + '</h2><button class="linkbtn" id="oc-x">Fechar ×</button></div><div class="empty">Carregando…</div>');
    $('oc-x').onclick = H.fechar;
    let hist = [], fotos = {};
    try {
      hist = await rpc('historico_ocorrencia', { p_id: id }) || [];
      const todas = (o.fotos || []).concat(hist.filter(x => x.foto_path).map(x => x.foto_path));
      for (const c of todas) fotos[c] = await urlFoto(c);
    } catch (e) { H.modal('<div class="cardhead"><h2>' + esc(o.titulo) + '</h2><button class="linkbtn" id="oc-x">Fechar ×</button></div><p class="agerro">' + esc(H.msg(e)) + '</p>'); $('oc-x').onclick = H.fechar; return; }
    const s = ST[o.status] || ST.aberta, adm = role === 'sindico', pode = adm || o.criado_por === APP.perfil.user_id || OC.minhas.includes(o.unidade_id);
    const img = c => fotos[c] ? '<a href="' + esc(fotos[c]) + '" target="_blank" rel="noopener"><img src="' + esc(fotos[c]) + '" alt="Foto da ocorrência" style="width:96px;height:96px;object-fit:cover;border-radius:8px;border:1px solid var(--line,#ddd)"></a>' : '';
    const ultimo = hist.filter(x => x.autor_papel === 'sindico').slice(-1)[0];
    H.modal('<div class="cardhead"><h2>' + esc(o.titulo) + '</h2><button class="linkbtn" id="oc-x">Fechar ×</button></div>' +
      '<p style="margin:0 0 6px"><span class="pill ' + s[1] + '">' + s[0] + '</span>' + (o.urgente ? ' <span class="pill red">Urgente</span>' : '') + '</p>' +
      '<p class="rowmeta" style="margin:0 0 10px">' + esc(o.categoria) + ' · ' + esc(nomeUn(o.unidade_id)) + ' · aberta em ' + fmtHora(o.criada_em) + '</p>' +
      '<p style="white-space:pre-wrap;margin:0 0 10px">' + esc(o.descricao) + '</p>' +
      ((o.fotos || []).length ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px">' + o.fotos.map(img).join('') + '</div>' : '') +
      '<h3 style="font-size:15px;margin:14px 0 8px">Histórico</h3><div style="border-left:2px solid var(--line,#ddd);padding-left:12px">' + hist.map(x =>
        '<div style="margin:0 0 10px"><div class="rowmeta">' + fmtHora(x.created_at) + ' · <b>' + esc(x.autor_nome) + '</b>' + (x.autor_papel === 'sindico' ? ' (síndico)' : '') + (x.status_novo && x.status_anterior ? ' · ' + esc((ST[x.status_anterior] || [''])[0]) + ' → ' + esc((ST[x.status_novo] || [''])[0]) : '') + '</div>' +
        '<div style="white-space:pre-wrap">' + esc(x.descricao) + '</div>' + (x.foto_path ? '<div style="margin-top:6px">' + img(x.foto_path) + '</div>' : '') + '</div>').join('') + '</div>' +
      (adm ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">' + Object.keys(ST).filter(k => k !== o.status).map(k => '<button class="btn secondary small" data-oc-status="' + k + '">' + (k === 'aberta' ? 'Reabrir' : 'Marcar: ' + ST[k][0]) + '</button>').join('') +
        '<a class="btn secondary small" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(wa(textoMorador(o, ultimo ? ultimo.descricao : ''))) + '">Avisar o morador (WhatsApp)</a></div>' : '') +
      (pode ? '<form id="oc-fc" class="formgrid" style="margin-top:8px"><label class="full">' + (adm ? 'Responder ou comentar' : 'Comentar') + '<textarea class="field" id="oc-ct" rows="3" maxlength="2000" placeholder="' + (adm ? 'Ex.: O eletricista vem amanhã de manhã.' : 'Ex.: O problema voltou hoje à noite.') + '"></textarea></label>' +
        '<label class="full">Foto (opcional)<input class="field" type="file" id="oc-cf" accept="image/*"></label><p id="oc-cerro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="oc-cok">Enviar comentário</button></div></form>' : ''));
    $('oc-x').onclick = H.fechar;
    const fc = $('oc-fc'); if (fc) fc.onsubmit = ev => { ev.preventDefault(); H.ocupado($('oc-cok'), async () => {
      try { const f = $('oc-cf').files && $('oc-cf').files[0]; const foto = f ? (await enviarFotos(o.id, [f]))[0] : null;
        await rpc('comentar_ocorrencia', { p_id: o.id, p_texto: $('oc-ct').value.trim(), p_foto: foto }); await recarregarEDetalhe(o.id); }
      catch (e) { $('oc-cerro').textContent = H.msg(e); }
    }); };
    document.querySelectorAll('[data-oc-status]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const st = b.dataset.ocStatus; let com = ($('oc-ct') && $('oc-ct').value.trim()) || '';
      if (st === 'cancelada' && !com) { com = prompt('Por que a ocorrência foi cancelada?') || ''; if (!com.trim()) return; }
      try { await rpc('mudar_status_ocorrencia', { p_id: o.id, p_status: st, p_comentario: com || null }); await recarregarEDetalhe(o.id); }
      catch (e) { const er = $('oc-cerro'); if (er) er.textContent = H.msg(e); }
    }); });
  }
  async function recarregarEDetalhe(id) { limpa(); await carregar(); await detalhe(id); }

  function bind() {
    const n = $('oc-nova'); if (n) n.onclick = formNova;
    const rt = $('oc-retry'); if (rt) rt.onclick = () => { limpa(); render(); };
    const fl = $('oc-filtro'); if (fl) fl.onchange = () => { OC.filtro = fl.value; render(); };
    const ct = $('oc-cat'); if (ct) ct.onchange = () => { OC.cat = ct.value; render(); };
    document.querySelectorAll('[data-oc-abrir]').forEach(r => { r.onclick = () => detalhe(r.dataset.ocAbrir); r.onkeydown = e => { if (e.key === 'Enter') detalhe(r.dataset.ocAbrir); }; });
  }
  const renderAnterior = window.render;
  window.render = function () {
    const uid = APP.on && APP.perfil && APP.perfil.user_id; if (APP.on && OC.uid !== uid) { OC.uid = uid; limpa(); OC.filtro = role === 'morador' ? 'todas' : 'pendentes'; }
    if (APP.on && page !== 'ocorrencias' && OC.aviso) OC.aviso = '';
    if (APP.on && page === 'ocorrencias' && OC.ok && !OC.carregando && OC._ultima !== 'ocorrencias') limpa();   // ao voltar à aba, recarrega
    if (APP.on && page === 'inicio' && !OC.ok && !OC.carregando) carregar();
    OC._ultima = page;
    renderAnterior();
    if (APP.on && page === 'ocorrencias') bind();
  };
})();
