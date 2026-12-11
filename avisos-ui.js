/* V1.24 — Avisos ligados ao banco (a aba era só demonstração).
   Síndico: publica, edita, fixa no topo, define validade, anexa PDF/foto, arquiva; manda no grupo do WhatsApp (link que abre sem login)
   e vê quantos moradores já abriram. Conselho: lê e vê as leituras. Morador: lê; ao abrir a aba, os avisos contam como vistos. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const AV = APP.av = { lista: [], lidos: new Set(), leituras: {}, moradores: 0, ok: false, carregando: false, erro: '', aviso: '', seq: 0, uid: null, verArquivados: false };
  const hoje = () => H.hojeBR();
  const fmtData = d => d ? new Date(d).toLocaleDateString('pt-BR') : '';
  const fmtDia = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '';
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const linkDe = tok => urlApp() + '?a=' + encodeURIComponent(tok);
  const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
  const equipe = () => role === 'sindico' || role === 'conselho';
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  const ativo = a => !a.arquivado_em && (!a.valido_ate || String(a.valido_ate).slice(0, 10) >= hoje());
  function limpa() { AV.seq++; Object.assign(AV, { lista: [], lidos: new Set(), leituras: {}, ok: false, carregando: false, erro: '' }); }

  /* ---------------- carga ---------------- */
  async function carregar() {
    const seq = ++AV.seq; AV.carregando = true; AV.erro = '';
    try {
      const r = await APP.sb.from('avisos').select('id,titulo,conteudo,publicado_em,atualizado_em,fixado,valido_ate,arquivado_em,anexo_path,anexo_nome,token_publico').eq('publicado', true).order('publicado_em', { ascending: false });
      if (r.error) throw r.error;
      const lista = r.data || [];
      let leituras = {}, moradores = 0, lidos = new Set();
      if (equipe()) { (await rpc('avisos_leituras') || []).forEach(x => { leituras[x.aviso_id] = x.lidos; moradores = x.moradores; }); }
      else {
        const l = await APP.sb.from('leituras_avisos').select('aviso_id').eq('user_id', APP.perfil.user_id); if (l.error) throw l.error;
        lidos = new Set((l.data || []).map(x => x.aviso_id));
      }
      if (seq !== AV.seq) return;
      Object.assign(AV, { lista, leituras, moradores, lidos, ok: true, carregando: false });
      espelharNoInicio();
      if (page === 'avisos' && role === 'morador') marcarLidos();
    } catch (e) { if (seq !== AV.seq) return; Object.assign(AV, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'avisos' || page === 'inicio') render();
  }
  // os três avisos mais recentes aparecem no Início (no lugar dos exemplos da demonstração)
  function espelharNoInicio() {
    try {
      if (typeof notices === 'undefined') return;
      const vis = ordenar(AV.lista.filter(ativo));
      notices.splice(0, notices.length, ...vis.map(a => ({ title: esc(a.titulo), date: 'Publicado em ' + fmtData(a.publicado_em), text: esc(a.conteudo.length > 160 ? a.conteudo.slice(0, 157) + '…' : a.conteudo) })));
    } catch (e) { /* início sem avisos */ }
  }
  async function marcarLidos() {
    const novos = AV.lista.filter(a => ativo(a) && !AV.lidos.has(a.id)).map(a => a.id);
    if (!novos.length) return;
    try { await rpc('marcar_avisos_lidos', { p_ids: novos }); } catch (e) { return; }
    // na próxima visita deixam de aparecer como "Novo"; nesta, o selo continua para o morador ver o que chegou
    setTimeout(() => novos.forEach(id => AV.lidos.add(id)), 0);
  }
  const ordenar = l => l.slice().sort((a, b) => (b.fixado - a.fixado) || String(b.publicado_em).localeCompare(String(a.publicado_em)));

  /* ---------------- página ---------------- */
  function cartao(a) {
    const adm = role === 'sindico', novo = role === 'morador' && !AV.lidos.has(a.id), inat = !ativo(a);
    const lidos = AV.leituras[a.id] || 0;
    return '<article class="card" style="margin-bottom:12px' + (a.fixado && !inat ? ';border-left:4px solid var(--primary,#1f5f5b)' : '') + '"><div class="cardhead"><h2>' + esc(a.titulo) + '</h2><span>' +
      (a.fixado && !inat ? '<span class="pill green">Fixado</span> ' : '') + (novo ? '<span class="pill amber">Novo</span> ' : '') +
      (a.arquivado_em ? '<span class="pill">Arquivado</span> ' : inat ? '<span class="pill">Vencido</span> ' : '') + '</span></div>' +
      '<p class="rowmeta" style="margin:0 0 8px">Publicado em ' + fmtData(a.publicado_em) + (a.atualizado_em && fmtData(a.atualizado_em) !== fmtData(a.publicado_em) ? ' · atualizado em ' + fmtData(a.atualizado_em) : '') + (a.valido_ate ? ' · válido até ' + fmtDia(a.valido_ate) : '') + '</p>' +
      '<p style="white-space:pre-wrap;margin:0 0 10px">' + esc(a.conteudo) + '</p>' +
      (a.anexo_path ? '<p style="margin:0 0 10px">📎 <button class="linkbtn" data-av-anexo="' + esc(a.id) + '">' + esc(a.anexo_nome || 'Abrir anexo') + '</button></p>' : '') +
      (equipe() ? '<p class="smallnote" style="margin:0 0 8px">👁 Visto por ' + lidos + ' de ' + AV.moradores + ' moradores no app</p>' : '') +
      (adm ? '<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">' +
        (inat ? '' : '<a class="linkbtn" target="_blank" rel="noopener" href="' + esc(wa(textoGrupo(a))) + '">Mandar no WhatsApp</a><button class="linkbtn" data-av-copia="' + esc(a.id) + '">Copiar link</button>') +
        '<button class="linkbtn" data-av-editar="' + esc(a.id) + '">Editar</button>' +
        '<button class="linkbtn" data-av-arquivar="' + esc(a.id) + '" data-av-valor="' + (a.arquivado_em ? '0' : '1') + '">' + (a.arquivado_em ? 'Reativar' : 'Arquivar') + '</button></div>' : '') +
      '</article>';
  }
  function textoGrupo(a) {
    const t = a.conteudo.length > 700 ? a.conteudo.slice(0, 697) + '…' : a.conteudo;
    return '📢 *Aviso — Edifício Valença*\n*' + a.titulo + '*\n\n' + t + (a.valido_ate ? '\n\n_Válido até ' + fmtDia(a.valido_ate) + '_' : '') +
      (a.anexo_path ? '\n\n📎 Tem anexo: ' + (a.anexo_nome || 'arquivo') : '') + '\n\nVer o aviso' + (a.anexo_path ? ' e o anexo' : '') + ': ' + linkDe(a.token_publico);
  }
  function avisosDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (AV.uid !== uid) { AV.uid = uid; limpa(); }
    const botao = role === 'sindico' ? '<button class="btn" id="av-novo">＋ Novo aviso</button>' : '';
    const sub = role === 'sindico' ? 'Publique comunicados para os moradores e mande no grupo do WhatsApp.' : 'Comunicados do condomínio.';
    if (!AV.ok && !AV.carregando) carregar();
    if (!AV.ok) return head('Avisos', sub, botao) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (AV.erro) return head('Avisos', sub, botao) + '<div class="card"><div class="empty">' + esc(AV.erro) + '<br><button class="linkbtn" id="av-retry">Tentar de novo</button></div></div>';
    const ativos = ordenar(AV.lista.filter(ativo)), antigos = AV.lista.filter(a => !ativo(a));
    let h = head('Avisos', sub, botao) + (AV.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(AV.aviso) + '</p></div>' : '') +
      (ativos.length ? ativos.map(cartao).join('') : '<div class="card"><div class="empty">Nenhum aviso no momento.' + (role === 'sindico' ? '<br><br>Toque em <b>＋ Novo aviso</b> para publicar o primeiro.' : '') + '</div></div>');
    if (equipe() && antigos.length) {
      h += '<div style="margin:18px 0 8px"><button class="linkbtn" id="av-antigos">' + (AV.verArquivados ? 'Esconder' : 'Ver') + ' arquivados e vencidos (' + antigos.length + ')</button></div>' +
        (AV.verArquivados ? antigos.map(cartao).join('') : '');
    }
    return h + '<p id="av-erro" class="agerro" role="alert"></p>';
  }
  window.avisosDbPage = avisosDbPage;

  /* ---------------- formulário ---------------- */
  function form(a) {
    a = a || {};
    H.modal('<div class="cardhead"><h2>' + (a.id ? 'Editar aviso' : 'Novo aviso') + '</h2><button class="linkbtn" id="av-x">Fechar ×</button></div><form id="av-f" class="formgrid">' +
      '<label class="full">Título<input class="field" id="av-t" maxlength="120" required value="' + esc(a.titulo || '') + '" placeholder="Ex.: Limpeza da caixa d’água"></label>' +
      '<label class="full">Texto<textarea class="field" id="av-c" rows="7" maxlength="5000" required placeholder="Escreva o comunicado">' + esc(a.conteudo || '') + '</textarea></label>' +
      '<label>Válido até (opcional)<input class="field" type="date" id="av-v" min="' + hoje() + '" value="' + esc(a.valido_ate ? String(a.valido_ate).slice(0, 10) : '') + '"></label>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:22px"><input type="checkbox" id="av-fx"' + (a.fixado ? ' checked' : '') + '> Fixar no topo</label>' +
      '<label class="full">Anexo (opcional: PDF ou foto, até 10 MB)<input class="field" type="file" id="av-arq" accept="application/pdf,image/jpeg,image/png"></label>' +
      (a.anexo_path ? '<p class="full smallnote" style="margin:-6px 0 0">Anexo atual: ' + esc(a.anexo_nome || 'arquivo') + ' · <label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="av-sem-anexo"> remover</label></p>' : '') +
      '<p class="full smallnote">Depois de publicar, use <b>Mandar no WhatsApp</b> para avisar o grupo do prédio. O link abre o aviso sem login. Depois da validade, o aviso sai da lista e o link para de abrir.</p>' +
      '<p id="av-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="av-ok">' + (a.id ? 'Salvar' : 'Publicar') + '</button></div></form>');
    $('av-x').onclick = H.fechar;
    $('av-f').onsubmit = ev => { ev.preventDefault(); H.ocupado($('av-ok'), async () => {
      const erro = m => { $('av-ferro').textContent = m; };
      try {
        const f = $('av-arq').files && $('av-arq').files[0], tipos = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
        if (f && !tipos[f.type]) return erro('O anexo deve ser PDF, JPG ou PNG.');
        if (f && f.size > 10 * 1048576) return erro('O anexo passa de 10 MB.');
        const id = await rpc('salvar_aviso', { p_id: a.id || null, p_titulo: $('av-t').value.trim(), p_conteudo: $('av-c').value.trim(), p_fixado: $('av-fx').checked, p_valido_ate: $('av-v').value || null });
        if (f) {
          const caminho = APP.perfil.condominio_id + '/' + id + '/' + crypto.randomUUID() + '.' + tipos[f.type];
          const up = await APP.sb.storage.from('avisos').upload(caminho, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
          // endereço assinado para quem abre pelo link sem login: vale até a validade (+30 dias) ou 1 ano
          const v = $('av-v').value, seg = v ? Math.max(86400, Math.floor((new Date(v + 'T23:59:59') - Date.now()) / 1000) + 30 * 86400) : 365 * 86400;
          const s = await APP.sb.storage.from('avisos').createSignedUrl(caminho, seg); if (s.error || !s.data) throw (s.error || new Error('Não foi possível preparar o anexo'));
          await rpc('anexar_aviso', { p_id: id, p_caminho: caminho, p_nome: f.name, p_url: s.data.signedUrl });
        } else if ($('av-sem-anexo') && $('av-sem-anexo').checked) await rpc('anexar_aviso', { p_id: id, p_caminho: null, p_nome: null, p_url: null });
        H.fechar(); AV.aviso = a.id ? 'Aviso atualizado.' : 'Aviso publicado. Toque em "Mandar no WhatsApp" para avisar o grupo.'; recarregar();
      } catch (e) { erro(H.msg(e)); }
    }); };
  }

  /* ---------------- ações ---------------- */
  function recarregar() { limpa(); render(); }
  async function abrirAnexo(a) {
    const jan = window.open('about:blank', '_blank');
    const r = await APP.sb.storage.from('avisos').createSignedUrl(a.anexo_path, 120);
    if (r.error || !r.data) { if (jan && jan.close) jan.close(); const e = $('av-erro'); if (e) e.textContent = 'Não foi possível abrir o anexo.'; return; }
    if (jan) { try { jan.opener = null; } catch (e) { /* ignora */ } jan.location.href = r.data.signedUrl; } else location.href = r.data.signedUrl;
  }
  function bind() {
    const n = $('av-novo'); if (n) n.onclick = () => form(null);
    const rt = $('av-retry'); if (rt) rt.onclick = recarregar;
    const an = $('av-antigos'); if (an) an.onclick = () => { AV.verArquivados = !AV.verArquivados; render(); };
    const acha = id => AV.lista.find(a => a.id === id);
    document.querySelectorAll('[data-av-editar]').forEach(b => { b.onclick = () => form(acha(b.dataset.avEditar)); });
    document.querySelectorAll('[data-av-anexo]').forEach(b => { b.onclick = () => abrirAnexo(acha(b.dataset.avAnexo)); });
    document.querySelectorAll('[data-av-arquivar]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const arq = b.dataset.avValor === '1';
      if (arq && !confirm('Arquivar este aviso? Ele sai da lista dos moradores e o link deixa de abrir.')) return;
      try { await rpc('arquivar_aviso', { p_id: b.dataset.avArquivar, p_arquivar: arq }); AV.aviso = arq ? 'Aviso arquivado.' : 'Aviso reativado.'; recarregar(); }
      catch (e) { const er = $('av-erro'); if (er) er.textContent = H.msg(e); }
    }); });
    document.querySelectorAll('[data-av-copia]').forEach(b => { b.onclick = async () => {
      const a = acha(b.dataset.avCopia); if (!a) return;
      try { await navigator.clipboard.writeText(linkDe(a.token_publico)); b.textContent = 'Copiado ✓'; } catch (e) { prompt('Copie o link:', linkDe(a.token_publico)); }
    }; });
  }
  const renderAnterior = window.render;
  window.render = function () {
    const uid = APP.on && APP.perfil && APP.perfil.user_id; if (APP.on && AV.uid !== uid) { AV.uid = uid; limpa(); }
    if (APP.on && page !== 'avisos' && AV.aviso) AV.aviso = '';
    if (APP.on && page === 'avisos' && AV.ok && !AV.carregando && AV._ultimaPagina !== 'avisos') limpa();   // ao voltar à aba, recarrega
    if (APP.on && page === 'inicio' && !AV.ok && !AV.carregando) carregar();
    AV._ultimaPagina = page;
    renderAnterior();
    if (APP.on && page === 'avisos') bind();
  };
})();
