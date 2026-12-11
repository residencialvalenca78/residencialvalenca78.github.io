/* V1.25 — Documentos ligados ao banco (a aba era só demonstração).
   Síndico: adiciona (arquivo, título, categoria, descrição, quem vê), edita, troca a versão do arquivo, arquiva; compartilha no WhatsApp
   os documentos para todos os moradores (link que abre sem login). Conselho e moradores: veem e abrem o que podem ver. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const CATS = ['Convenção e regimento', 'Atas de assembleia', 'Prestação de contas', 'Contratos', 'Seguro', 'Plantas e laudos', 'Outros'];
  const VIS = { moradores: 'Todos os moradores', conselho: 'Conselho e síndico', sindico: 'Só o síndico' };
  const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
  const DC = APP.dc = { lista: [], ok: false, carregando: false, erro: '', aviso: '', busca: '', seq: 0, uid: null, verArquivados: false };
  const fmtData = d => d ? new Date(d).toLocaleDateString('pt-BR') : '';
  const tam = b => !b ? '' : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
  const ext = d => (String(d.nome_arquivo || '').split('.').pop() || '').toUpperCase();
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const linkDe = tok => urlApp() + '?d=' + encodeURIComponent(tok);
  const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  function limpa() { DC.seq++; Object.assign(DC, { lista: [], ok: false, carregando: false, erro: '' }); }

  async function carregar() {
    const seq = ++DC.seq; DC.carregando = true; DC.erro = '';
    try {
      const r = await APP.sb.from('documentos').select('id,titulo,categoria,descricao,caminho_storage,nome_arquivo,visibilidade,created_at,atualizado_em,arquivado_em,tamanho_bytes,tipo_arquivo,token_publico,link_expira_em').order('created_at', { ascending: false });
      if (r.error) throw r.error;
      if (seq !== DC.seq) return;
      Object.assign(DC, { lista: r.data || [], ok: true, carregando: false });
    } catch (e) { if (seq !== DC.seq) return; Object.assign(DC, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'documentos') render();
  }

  /* ---------------- página ---------------- */
  function linha(d) {
    const adm = role === 'sindico';
    return '<div class="listrow"><div class="doticon">▤</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(d.titulo) + '</div>' +
      (d.descricao ? '<div class="rowmeta">' + esc(d.descricao) + '</div>' : '') +
      '<div class="rowmeta">' + esc(ext(d)) + (d.tamanho_bytes ? ' · ' + tam(d.tamanho_bytes) : '') + ' · ' + (d.atualizado_em && fmtData(d.atualizado_em) !== fmtData(d.created_at) ? 'atualizado em ' + fmtData(d.atualizado_em) : 'adicionado em ' + fmtData(d.created_at)) +
        (role !== 'morador' ? ' · ' + esc(VIS[d.visibilidade] || d.visibilidade) : '') + '</div>' +
      (adm ? '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px">' +
        (d.visibilidade === 'moradores' && !d.arquivado_em ? '<button class="linkbtn" data-dc-wa="' + esc(d.id) + '">Mandar no WhatsApp</button><button class="linkbtn" data-dc-copia="' + esc(d.id) + '">Copiar link</button>' : '') +
        '<button class="linkbtn" data-dc-editar="' + esc(d.id) + '">Editar</button><button class="linkbtn" data-dc-arquivar="' + esc(d.id) + '" data-dc-valor="' + (d.arquivado_em ? '0' : '1') + '">' + (d.arquivado_em ? 'Reativar' : 'Arquivar') + '</button></div>' : '') +
      '</div><div class="rowright">' + (d.arquivado_em ? '<span class="pill">Arquivado</span> ' : '') + '<button class="btn secondary small" data-dc-abrir="' + esc(d.id) + '">Abrir</button></div></div>';
  }
  function documentosDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (DC.uid !== uid) { DC.uid = uid; limpa(); }
    const botao = role === 'sindico' ? '<button class="btn" id="dc-novo">＋ Adicionar documento</button>' : '';
    const sub = role === 'sindico' ? 'Arquivo digital do condomínio. Escolha quem pode ver cada documento.' : 'Arquivo digital do condomínio.';
    if (!DC.ok && !DC.carregando) carregar();
    if (!DC.ok) return head('Documentos', sub, botao) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (DC.erro) return head('Documentos', sub, botao) + '<div class="card"><div class="empty">' + esc(DC.erro) + '<br><button class="linkbtn" id="dc-retry">Tentar de novo</button></div></div>';
    const q = DC.busca.trim().toLowerCase(), casa = d => !q || (d.titulo + ' ' + (d.descricao || '') + ' ' + d.categoria + ' ' + d.nome_arquivo).toLowerCase().includes(q);
    const ativos = DC.lista.filter(d => !d.arquivado_em && casa(d)), arquivados = DC.lista.filter(d => d.arquivado_em && casa(d));
    let h = head('Documentos', sub, botao) + (DC.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(DC.aviso) + '</p></div>' : '') +
      (DC.lista.length ? '<div class="card" style="margin-bottom:14px"><div class="toolbar"><input class="field grow" id="dc-busca" type="search" placeholder="Buscar documento" value="' + esc(DC.busca) + '"></div></div>' : '');
    if (!ativos.length) h += '<div class="card"><div class="empty">' + (q ? 'Nenhum documento encontrado.' : 'Nenhum documento ainda.' + (role === 'sindico' ? '<br><br>Toque em <b>＋ Adicionar documento</b> para enviar o primeiro (convenção, regimento, atas…).' : '')) + '</div></div>';
    CATS.forEach(c => { const xs = ativos.filter(d => d.categoria === c); if (xs.length) h += '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>' + esc(c) + '</h2><span class="pill">' + xs.length + '</span></div><div class="list">' + xs.map(linha).join('') + '</div></div>'; });
    if (role === 'sindico' && arquivados.length) h += '<div style="margin:18px 0 8px"><button class="linkbtn" id="dc-arquivados">' + (DC.verArquivados ? 'Esconder' : 'Ver') + ' arquivados (' + arquivados.length + ')</button></div>' +
      (DC.verArquivados ? '<div class="card"><div class="list">' + arquivados.map(linha).join('') + '</div></div>' : '');
    return h + '<p id="dc-erro" class="agerro" role="alert"></p>';
  }
  window.documentosDbPage = documentosDbPage;

  /* ---------------- formulário ---------------- */
  function form(d) {
    d = d || {};
    H.modal('<div class="cardhead"><h2>' + (d.id ? 'Editar documento' : 'Adicionar documento') + '</h2><button class="linkbtn" id="dc-x">Fechar ×</button></div><form id="dc-f" class="formgrid">' +
      '<label class="full">' + (d.id ? 'Trocar o arquivo (opcional)' : 'Arquivo') + ' — PDF, foto, Word ou Excel, até 20 MB<input class="field" type="file" id="dc-arq" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"' + (d.id ? '' : ' required') + '></label>' +
      (d.id ? '<p class="full smallnote" style="margin:-6px 0 0">Arquivo atual: ' + esc(d.nome_arquivo) + '</p>' : '') +
      '<label class="full">Título<input class="field" id="dc-t" maxlength="150" required value="' + esc(d.titulo || '') + '" placeholder="Ex.: Ata da assembleia de 20/12/2026"></label>' +
      '<label>Categoria<select class="field" id="dc-c">' + CATS.map(c => '<option' + (c === d.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label>Quem pode ver<select class="field" id="dc-v">' + Object.keys(VIS).map(k => '<option value="' + k + '"' + (k === (d.visibilidade || 'moradores') ? ' selected' : '') + '>' + VIS[k] + '</option>').join('') + '</select></label>' +
      '<label class="full">Descrição (opcional)<input class="field" id="dc-d" maxlength="500" value="' + esc(d.descricao || '') + '"></label>' +
      '<p id="dc-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="dc-ok">' + (d.id ? 'Salvar' : 'Adicionar') + '</button></div></form>');
    $('dc-x').onclick = H.fechar;
    const arq = $('dc-arq'); arq.onchange = () => { const f = arq.files && arq.files[0]; if (f && !$('dc-t').value.trim()) $('dc-t').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150); };
    $('dc-f').onsubmit = ev => { ev.preventDefault(); H.ocupado($('dc-ok'), async () => {
      const erro = m => { $('dc-ferro').textContent = m; };
      try {
        const f = arq.files && arq.files[0];
        if (!d.id && !f) return erro('Escolha o arquivo.');
        if (f && !TIPOS[f.type]) return erro('Envie PDF, foto (JPG/PNG), Word ou Excel.');
        if (f && f.size > 20 * 1048576) return erro('O arquivo passa de 20 MB.');
        let caminho = null;
        if (f) {
          const id = d.id || crypto.randomUUID();
          caminho = APP.perfil.condominio_id + '/' + id + '/' + crypto.randomUUID() + '.' + TIPOS[f.type];
          const up = await APP.sb.storage.from('documentos').upload(caminho, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
        }
        await rpc('salvar_documento', { p_id: d.id || null, p_titulo: $('dc-t').value.trim(), p_categoria: $('dc-c').value, p_descricao: $('dc-d').value.trim() || null, p_visibilidade: $('dc-v').value,
          p_caminho: caminho, p_nome_arquivo: f ? f.name : null, p_tamanho: f ? f.size : null, p_tipo: f ? f.type : null });
        H.fechar(); DC.aviso = d.id ? 'Documento atualizado.' : 'Documento adicionado.'; recarregar();
      } catch (e) { erro(H.msg(e)); }
    }); };
  }

  /* ---------------- ações ---------------- */
  function recarregar() { limpa(); render(); }
  const acha = id => DC.lista.find(d => d.id === id);
  async function abrir(d) {
    const jan = window.open('about:blank', '_blank');
    const r = await APP.sb.storage.from('documentos').createSignedUrl(d.caminho_storage, 120);
    if (r.error || !r.data) { if (jan && jan.close) jan.close(); const e = $('dc-erro'); if (e) e.textContent = 'Não foi possível abrir o documento.'; return; }
    if (jan) { try { jan.opener = null; } catch (e) { /* ignora */ } jan.location.href = r.data.signedUrl; } else location.href = r.data.signedUrl;
  }
  // link sem login: endereço assinado do arquivo por 1 ano (refeito quando falta menos de 30 dias)
  async function linkPublico(d) {
    if (d.token_publico && d.link_expira_em && new Date(d.link_expira_em) - Date.now() > 30 * 86400000) return d.token_publico;
    const seg = 365 * 86400, s = await APP.sb.storage.from('documentos').createSignedUrl(d.caminho_storage, seg);
    if (s.error || !s.data) throw (s.error || new Error('Não foi possível preparar o link'));
    const tok = await rpc('link_documento', { p_id: d.id, p_url: s.data.signedUrl, p_expira_em: new Date(Date.now() + seg * 1000).toISOString() });
    d.token_publico = tok; d.link_expira_em = new Date(Date.now() + seg * 1000).toISOString();
    return tok;
  }
  const textoWa = (d, tok) => '📄 *Documento — Edifício Valença*\n*' + d.titulo + '*' + (d.descricao ? '\n' + d.descricao : '') + '\n_' + d.categoria + '_\n\nAbrir: ' + linkDe(tok);
  function bind() {
    const n = $('dc-novo'); if (n) n.onclick = () => form(null);
    const rt = $('dc-retry'); if (rt) rt.onclick = recarregar;
    const bu = $('dc-busca'); if (bu) bu.oninput = () => { DC.busca = bu.value; const pos = bu.selectionStart; render(); const b2 = $('dc-busca'); if (b2) { b2.focus(); try { b2.setSelectionRange(pos, pos); } catch (e) { /* ok */ } } };
    const ar = $('dc-arquivados'); if (ar) ar.onclick = () => { DC.verArquivados = !DC.verArquivados; render(); };
    const erro = m => { const e = $('dc-erro'); if (e) e.textContent = m; };
    document.querySelectorAll('[data-dc-abrir]').forEach(b => { b.onclick = () => abrir(acha(b.dataset.dcAbrir)); });
    document.querySelectorAll('[data-dc-editar]').forEach(b => { b.onclick = () => form(acha(b.dataset.dcEditar)); });
    document.querySelectorAll('[data-dc-arquivar]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const arq = b.dataset.dcValor === '1';
      if (arq && !confirm('Arquivar este documento? Ele sai da lista dos moradores e o link deixa de abrir.')) return;
      try { await rpc('arquivar_documento', { p_id: b.dataset.dcArquivar, p_arquivar: arq }); DC.aviso = arq ? 'Documento arquivado.' : 'Documento reativado.'; recarregar(); } catch (e) { erro(H.msg(e)); }
    }); });
    document.querySelectorAll('[data-dc-wa]').forEach(b => { b.onclick = () => {
      const d = acha(b.dataset.dcWa), jan = window.open('about:blank', '_blank');   // aberta já no toque (depois o navegador bloquearia)
      H.ocupado(b, async () => { try { const tok = await linkPublico(d); if (jan && !jan.closed) jan.location.href = wa(textoWa(d, tok)); else window.open(wa(textoWa(d, tok)), '_blank'); }
        catch (e) { if (jan && jan.close) jan.close(); erro(H.msg(e)); } });
    }; });
    document.querySelectorAll('[data-dc-copia]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const d = acha(b.dataset.dcCopia);
      try { const tok = await linkPublico(d); try { await navigator.clipboard.writeText(linkDe(tok)); b.textContent = 'Copiado ✓'; } catch (e) { prompt('Copie o link:', linkDe(tok)); } } catch (e) { erro(H.msg(e)); }
    }); });
  }
  const renderAnterior = window.render;
  window.render = function () {
    if (APP.on && page !== 'documentos' && DC.aviso) DC.aviso = '';
    if (APP.on && page === 'documentos' && DC.ok && !DC.carregando && DC._ultima !== 'documentos') limpa();   // ao voltar à aba, recarrega
    DC._ultima = page;
    renderAnterior();
    if (APP.on && page === 'documentos') bind();
  };
})();
