/* V1.18 — Categorias financeiras no layout do Bling (aba "Categorias" dentro do Financeiro).
   Receitas e Despesas, cada uma com GRUPOS e CATEGORIAS (2 níveis). As categorias de antes continuam com os mesmos nomes.
   Síndico: inclui, edita (renomeia se nunca usada; move sempre), move várias de uma vez, desativa/reativa e exclui (se nunca usada).
   Conselho: consulta. Morador: não vê. Regras no banco: migração 20261207_013.
   Também oferece aos formulários (livro-caixa, extrato e contas a pagar) a lista agrupada: window.CATFIN.opcoes(tipo, selecionada). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ligado = () => !!(window.APP && APP.on && APP.sb);
  const H = () => window.CXH;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const equipe = () => ligado() && (role === 'sindico' || role === 'conselho');
  const adm = () => ligado() && role === 'sindico';
  const PAGINAS_FIN = ['financeiro', 'dashboard', 'contaspagar', 'categorias', 'contasreceber', 'aplicacao', 'previsao', 'dre', 'prestacao'];

  labels.categorias = 'Financeiro · Categorias';

  const CF = window.CATFIN = { lista: null, carregando: false, erro: '', seq: 0, uid: null, tipo: 'receita', busca: '', inativas: false, sel: new Set(), aviso: '' };

  /* ---------------- dados ---------------- */
  async function carregar(redesenha) {
    if (!equipe()) return;
    const seq = ++CF.seq; CF.carregando = true; CF.erro = '';
    try {
      const r = await APP.sb.rpc('listar_categorias_financeiras');
      if (r.error) throw r.error;
      if (seq !== CF.seq) return;
      Object.assign(CF, { lista: r.data || [], carregando: false });
    } catch (e) {
      if (seq !== CF.seq) return;
      Object.assign(CF, { erro: H() ? H().msg(e) : String((e && e.message) || e), carregando: false, lista: CF.lista });
    }
    if (redesenha !== false && page === 'categorias') render();
  }
  CF.carregar = carregar;
  function sessao() { const uid = ligado() && APP.perfil ? APP.perfil.user_id : null; if (CF.uid !== uid) { CF.uid = uid; CF.lista = null; CF.sel = new Set(); CF.seq++; } }
  const grupos = tipo => (CF.lista || []).filter(c => c.tipo === tipo && !c.pai_id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const filhas = (g, todas) => (CF.lista || []).filter(c => c.pai_id === g.id && (todas || c.ativa)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  /* Opções agrupadas para os formulários: <optgroup> = grupo, <option> = categoria ativa.
     Sem a lista do banco (ainda carregando ou falhou) usa a lista fixa de antes. A categoria já gravada sempre aparece. */
  CF.opcoes = function (tipo, sel, comVazia) {
    const vazia = comVazia ? '<option value="">Escolha…</option>' : '';
    const opt = n => '<option' + (n === sel ? ' selected' : '') + '>' + esc(n) + '</option>';
    if (!CF.lista || !CF.lista.length) {
      const base = (H() && H().CATEGORIAS) || [];
      return vazia + (sel && !base.includes(sel) ? opt(sel) : '') + base.map(opt).join('');
    }
    let achou = false;
    const html = grupos(tipo).filter(g => g.ativa).map(g => {
      const fs = filhas(g, false); if (!fs.length) return '';
      return '<optgroup label="' + esc(g.nome) + '">' + fs.map(c => { if (c.nome === sel) achou = true; return opt(c.nome); }).join('') + '</optgroup>';
    }).join('');
    return vazia + (sel && !achou ? '<optgroup label="Categoria atual">' + opt(sel) + '</optgroup>' : '') + html;
  };

  /* ---------------- tela (layout do Bling) ---------------- */
  function linha(c, nivel) {
    const a = adm(), grupo = nivel === 1;
    const marca = a && !grupo ? '<input type="checkbox" class="cf-chk" data-cf-sel="' + esc(c.id) + '"' + (CF.sel.has(c.id) ? ' checked' : '') + ' aria-label="Selecionar ' + esc(c.nome) + '">' : '<span class="cf-chk"></span>';
    const menu = a ? '<div class="cf-menu"><button class="cf-kebab" data-cf-menu="' + esc(c.id) + '" aria-label="Ações de ' + esc(c.nome) + '">⋮</button></div>' : '';
    return '<div class="cf-row ' + (grupo ? 'cf-grupo' : 'cf-cat') + (c.ativa ? '' : ' cf-off') + '">' + marca +
      '<span class="cf-nome">' + esc(c.nome) + (c.ativa ? '' : ' <span class="pill">Inativa</span>') + (grupo && c.movimenta_aplicacao ? ' <span class="pill amber" title="Transferências entre conta corrente e aplicação; fora do DRE">Aplicação</span>' : '') + '</span>' + menu + '</div>';
  }
  function lista() {
    const tipo = CF.tipo, q = CF.busca.trim().toLowerCase();
    const gs = grupos(tipo).filter(g => CF.inativas || g.ativa);
    let corpo = '';
    gs.forEach(g => {
      const fs = filhas(g, CF.inativas).filter(c => !q || c.nome.toLowerCase().includes(q) || g.nome.toLowerCase().includes(q));
      if (q && !fs.length && !g.nome.toLowerCase().includes(q)) return;
      corpo += linha(g, 1) + fs.map(c => linha(c, 2)).join('');
    });
    return '<div class="cf-lista"><div class="cf-row cf-cab"><span class="cf-chk"></span><span class="cf-nome">Categorias</span></div>' +
      '<div class="cf-row cf-raiz"><span class="cf-nome">' + (tipo === 'receita' ? '1. RECEITAS' : '2. DESPESAS') + '</span></div>' +
      (corpo || '<div class="empty">Nenhuma categoria encontrada.</div>') + '</div>';
  }
  function categoriasPage() {
    sessao();
    const a = adm(), rot = CF.tipo === 'receita' ? 'receitas' : 'despesas';
    const sub = a ? 'Plano de categorias no formato do Bling: grupos e categorias de receitas e despesas.' : 'Plano de categorias do condomínio (somente leitura).';
    const abas = window.FinAbas ? window.FinAbas() : '';
    if (!equipe()) return head('Financeiro', 'Categorias') + abas + '<div class="notice">Acesso restrito ao síndico e ao conselho.</div>';
    if (CF.lista === null && !CF.carregando) carregar();
    const botoes = a ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn secondary" id="cf-mover"' + (CF.sel.size ? '' : ' disabled') + '>⇆ Mover categorias' + (CF.sel.size ? ' (' + CF.sel.size + ')' : '') + '</button>' +
      '<button class="btn" id="cf-novo">＋ Incluir categoria de ' + rot + '</button></div>' : '';
    if (CF.lista === null) return head('Financeiro', sub, botoes) + abas + '<div class="card"><div class="empty">' + (CF.erro ? esc(CF.erro) + '<br><button class="linkbtn" id="cf-retry">Tentar de novo</button>' : 'Carregando…') + '</div></div>';
    const aviso = CF.aviso ? '<div class="card" style="margin-bottom:18px"><p style="margin:0 0 8px">' + esc(CF.aviso) + '</p><button class="linkbtn" id="cf-aviso-x">Dispensar</button></div>' : '';
    return head('Financeiro', sub, botoes) + abas + aviso +
      '<div class="card cf-card"><div class="toolbar"><input class="field grow" id="cf-busca" placeholder="Pesquise por nome da categoria.." value="' + esc(CF.busca) + '">' +
      '<label class="cf-inat"><input type="checkbox" id="cf-inativas"' + (CF.inativas ? ' checked' : '') + '> Mostrar inativas</label></div>' +
      '<div class="cf-tabs" role="tablist"><button role="tab" data-cf-tipo="receita"' + (CF.tipo === 'receita' ? ' class="on"' : '') + '>Receitas</button><button role="tab" data-cf-tipo="despesa"' + (CF.tipo === 'despesa' ? ' class="on"' : '') + '>Despesas</button></div>' +
      '<div id="cf-corpo">' + lista() + '</div>' +
      '<p class="smallnote">' + (a ? 'Os lançamentos usam as categorias; os grupos só organizam. Categoria já usada pode ser movida e desativada, mas não renomeada nem excluída (o histórico guarda o nome).' : 'Conselho: consulta, sem edição.') + '</p></div>';
  }
  window.categoriasFinPage = categoriasPage;

  /* ---------------- ações (síndico) ---------------- */
  const achar = id => (CF.lista || []).find(c => c.id === id);
  function fecharMenus() { document.querySelectorAll('.cf-pop').forEach(p => p.remove()); }
  function abrirMenu(btn) {
    fecharMenus();
    const c = achar(btn.dataset.cfMenu); if (!c) return;
    const grupo = !c.pai_id, podeExcluir = grupo ? !(CF.lista || []).some(x => x.pai_id === c.id) : !Number(c.usos);
    const pop = document.createElement('div'); pop.className = 'cf-pop';
    pop.innerHTML = '<button data-cf-ac="editar">Editar</button><button data-cf-ac="ativa">' + (c.ativa ? 'Desativar' : 'Reativar') + '</button>' + (grupo ? '<button data-cf-ac="aplic">' + (c.movimenta_aplicacao ? 'Desmarcar movimentação da aplicação' : 'Marcar como movimentação da aplicação') + '</button>' : '') + (podeExcluir ? '<button data-cf-ac="excluir" class="cf-del">Excluir</button>' : '');
    btn.parentElement.appendChild(pop);
    pop.querySelectorAll('[data-cf-ac]').forEach(b => { b.onclick = ev => { ev.stopPropagation(); fecharMenus(); acao(c, b.dataset.cfAc); }; });
  }
  document.addEventListener('click', ev => { if (!ev.target.closest || !ev.target.closest('.cf-menu')) fecharMenus(); });
  async function chama(nome, args, msgOk) {
    const r = await APP.sb.rpc(nome, args);
    if (r.error) { CF.aviso = H().msg(r.error); render(); return false; }
    CF.aviso = msgOk || ''; await carregar(); return true;
  }
  function acao(c, ac) {
    if (ac === 'editar') return form(c);
    if (ac === 'ativa') return chama('ativar_categoria_financeira', { p_id: c.id, p_ativa: !c.ativa }, (c.ativa ? 'Desativada: ' : 'Reativada: ') + c.nome + (c.ativa ? '. Ela some das listas de lançamento; o histórico continua.' : '.'));
    if (ac === 'aplic') return chama('marcar_grupo_aplicacao', { p_id: c.id, p_valor: !c.movimenta_aplicacao }, c.movimenta_aplicacao ? 'O grupo ' + c.nome + ' voltou a entrar no DRE.' : 'O grupo ' + c.nome + ' agora alimenta a aplicação e fica fora do DRE.');
    if (ac === 'excluir') { if (!confirm('Excluir "' + c.nome + '"?')) return; return chama('excluir_categoria_financeira', { p_id: c.id }, 'Excluída: ' + c.nome + '.'); }
  }
  function opcoesGrupo(tipo, sel) {
    return grupos(tipo).filter(g => g.ativa || g.id === sel).map(g => '<option value="' + esc(g.id) + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.nome) + '</option>').join('');
  }
  function form(c) {
    const novo = !c, tipo = novo ? CF.tipo : c.tipo, grupo = c && !c.pai_id, usada = c && Number(c.usos) > 0;
    const tit = novo ? 'Incluir categoria de ' + (tipo === 'receita' ? 'receitas' : 'despesas') : 'Editar ' + (grupo ? 'grupo' : 'categoria');
    H().modal('<div class="cardhead"><h2>' + tit + '</h2><button class="linkbtn" id="cf-x">Fechar ×</button></div><form id="cf-f" class="formgrid">' +
      '<label class="full">Nome<input class="field" id="cf-nome" maxlength="60" required value="' + esc(c ? c.nome : '') + '"' + (usada ? ' readonly' : '') + '></label>' +
      (usada ? '<p class="smallnote full" style="margin-top:-6px">Já usada em ' + Number(c.usos) + ' registro(s): o nome não muda. Para trocar, desative esta e crie outra.</p>' : '') +
      '<label class="full">Categoria pai' + (grupo ? '<select class="field" id="cf-pai" disabled><option value="">Nenhuma (é um grupo)</option></select>'
        : '<select class="field" id="cf-pai">' + (novo ? '<option value="">Nenhuma (criar um grupo)</option>' : '') + opcoesGrupo(tipo, c && c.pai_id) + '</select>') + '</label>' +
      '<p class="smallnote full">' + (tipo === 'receita' ? 'Receitas' : 'Despesas') + ' · grupos organizam; lançamentos usam as categorias.</p>' +
      '<p id="cf-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cf-ok">Salvar</button></div></form>');
    $('cf-x').onclick = H().fechar;
    if (novo) { const p = $('cf-pai'); const g = grupos(tipo).find(x => x.ativa); if (p && g && CF.ultimoPai && grupos(tipo).some(x => x.id === CF.ultimoPai)) p.value = CF.ultimoPai; }
    $('cf-f').onsubmit = ev => {
      ev.preventDefault();
      const nome = $('cf-nome').value.trim(), pai = grupo ? null : ($('cf-pai').value || null);
      if (!nome) return ($('cf-erro').textContent = 'Informe o nome.');
      H().ocupado($('cf-ok'), async () => {
        const r = await APP.sb.rpc('salvar_categoria_financeira', { p_id: c ? c.id : null, p_tipo: tipo, p_nome: nome, p_pai_id: pai });
        if (r.error) return ($('cf-erro').textContent = H().msg(r.error));
        if (pai) CF.ultimoPai = pai;
        CF.aviso = novo ? (pai ? 'Categoria incluída: ' : 'Grupo incluído: ') + nome + '.' : 'Alteração salva.';
        H().fechar(); await carregar();
      });
    };
  }
  function formMover() {
    const ids = [...CF.sel].filter(id => achar(id)); if (!ids.length) return;
    const tipos = new Set(ids.map(id => achar(id).tipo)); if (tipos.size > 1) { CF.aviso = 'Selecione categorias de um mesmo lado (Receitas ou Despesas).'; return render(); }
    const tipo = [...tipos][0];
    H().modal('<div class="cardhead"><h2>Mover categorias</h2><button class="linkbtn" id="cf-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0">' + ids.map(id => esc(achar(id).nome)).join(', ') + '</p><form id="cf-f" class="formgrid">' +
      '<label class="full">Para o grupo<select class="field" id="cf-pai">' + opcoesGrupo(tipo, null) + '</select></label>' +
      '<p id="cf-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cf-ok">Mover</button></div></form>');
    $('cf-x').onclick = H().fechar;
    $('cf-f').onsubmit = ev => {
      ev.preventDefault(); const pai = $('cf-pai').value; if (!pai) return ($('cf-erro').textContent = 'Escolha o grupo.');
      H().ocupado($('cf-ok'), async () => {
        for (const id of ids) {
          const c = achar(id);
          const r = await APP.sb.rpc('salvar_categoria_financeira', { p_id: id, p_tipo: c.tipo, p_nome: c.nome, p_pai_id: pai });
          if (r.error) return ($('cf-erro').textContent = c.nome + ': ' + H().msg(r.error));
        }
        CF.sel = new Set(); CF.aviso = ids.length + ' categoria(s) movida(s) para ' + (achar(pai) || {}).nome + '.'; H().fechar(); await carregar();
      });
    };
  }
  function bind() {
    const rt = $('cf-retry'); if (rt) rt.onclick = () => { CF.lista = null; render(); };
    const ax = $('cf-aviso-x'); if (ax) ax.onclick = () => { CF.aviso = ''; render(); };
    document.querySelectorAll('[data-cf-tipo]').forEach(b => { b.onclick = () => { CF.tipo = b.dataset.cfTipo; render(); }; });
    const refaz = () => { $('cf-corpo').innerHTML = lista(); bindLista(); };
    const bs = $('cf-busca'); if (bs) bs.oninput = () => { CF.busca = bs.value; refaz(); };
    const ia = $('cf-inativas'); if (ia) ia.onchange = () => { CF.inativas = ia.checked; refaz(); };
    const nv = $('cf-novo'); if (nv && adm()) nv.onclick = () => form(null);
    const mv = $('cf-mover'); if (mv && adm()) mv.onclick = formMover;
    bindLista();
  }
  function bindLista() {
    if (!adm()) return;
    document.querySelectorAll('[data-cf-menu]').forEach(b => { b.onclick = ev => { ev.stopPropagation(); abrirMenu(b); }; });
    document.querySelectorAll('[data-cf-sel]').forEach(b => { b.onchange = () => {
      if (b.checked) CF.sel.add(b.dataset.cfSel); else CF.sel.delete(b.dataset.cfSel);
      const mv = $('cf-mover'); if (mv) { mv.disabled = !CF.sel.size; mv.textContent = '⇆ Mover categorias' + (CF.sel.size ? ' (' + CF.sel.size + ')' : ''); }
    }; });
  }

  const genericBaseCF = genericPage;
  genericPage = function () { return page === 'categorias' ? categoriasPage() : genericBaseCF(); };
  const bindBaseCF = bindPage;
  bindPage = function () {
    bindBaseCF();
    if (page === 'categorias') { document.querySelectorAll('[data-page="financeiro"]').forEach(b => b.classList.add('active')); bind(); }
  };
  const renderBaseCF = window.render;
  window.render = function () {
    if (page === 'categorias' && (!ligado() || role === 'morador')) page = 'financeiro';
    renderBaseCF();
    // carrega a lista para os formulários assim que o síndico ou o conselho abrem o Financeiro
    if (PAGINAS_FIN.includes(page) && equipe()) { sessao(); if (CF.lista === null && !CF.carregando) carregar(false); }
  };

  const css = document.createElement('style');
  css.textContent = '.cf-tabs{display:flex;gap:22px;border-bottom:1px solid var(--line);margin:4px 0 12px}.cf-tabs button{border:0;background:none;padding:8px 2px;font-weight:600;color:var(--muted);border-bottom:3px solid transparent;margin-bottom:-1px}' +
    '.cf-tabs button.on{color:#1d8a4b;border-bottom-color:#1d8a4b}.cf-lista{border-radius:10px;overflow:visible}' +
    '.cf-row{display:flex;align-items:center;gap:12px;min-height:46px;padding:6px 12px;border-bottom:1px solid var(--line);position:relative}.cf-chk{width:18px;flex:none}' +
    '.cf-cab{background:#eef2f1;border-radius:10px 10px 0 0;font-weight:800;border-bottom:0}.cf-raiz{font-weight:800;font-size:13px;letter-spacing:.02em}' +
    '.cf-grupo .cf-nome{font-weight:800}.cf-cat{margin-left:12px;padding-left:22px;border-left:3px solid #2fae66}.cf-off{opacity:.55}.cf-nome{flex:1;min-width:0}' +
    '.cf-menu{position:relative;margin-left:auto}.cf-kebab{border:0;background:none;font-size:20px;line-height:1;padding:4px 10px;border-radius:8px;color:var(--ink)}.cf-kebab:hover{background:#eef2f1}' +
    '.cf-pop{position:absolute;right:0;top:100%;z-index:20;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);display:grid;min-width:150px;max-width:280px;padding:4px}' +
    '.cf-pop button{border:0;background:none;text-align:left;padding:9px 12px;border-radius:7px}.cf-pop button:hover{background:#eef2f1}.cf-pop .cf-del{color:var(--red)}' +
    '.cf-inat{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}';
  document.head.appendChild(css);
})();
