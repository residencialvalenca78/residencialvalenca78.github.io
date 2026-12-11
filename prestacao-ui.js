/* V1.30 — Prestação de contas mensal (no layout da planilha "Prestação de contas - boleto").
   Síndica (Financeiro → Prestação de contas): escolhe o mês, o app monta a partir do livro-caixa (por categoria), do saldo
   em conta e do Fundo de Obras (aplicação); ela revisa textos e valores, vê o PDF e publica.
   Publicada: vai junto com o boleto do mês seguinte (link do boleto, WhatsApp) e aparece em "Minha cobrança".
   O modelo (linhas, textos e categorias de cada linha) é guardado a cada publicação e reaproveitado no mês seguinte. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const r$ = c => (Number(c || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const br = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const mesAnterior = () => { const [y, m] = hoje().split('-').map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };
  const nomeMes = ym => MESES[Number(ym.slice(5, 7)) - 1] + '/' + ym.slice(0, 4);
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const norm = s => String(s || '').trim().toLowerCase();

  // modelo inicial = a planilha de Outubro/2026 da síndica (cada linha ligada às categorias do livro-caixa)
  const MODELO_PADRAO = {
    cabecalho: { titulo: 'CONDOMÍNIO DO EDIFÍCIO VALENÇA  - CNPJ 03.166.513/0001-65' },
    receitas: [
      { cod: '1.1', descricao: 'Cotas condominiais', categorias: ['Taxa condominial'] },
      { cod: '1.2', descricao: 'Juros e multas', categorias: [] }],
    despesas: [
      { cod: '2.1', descricao: 'Limpeza e Conservação', categorias: ['Limpeza'] },
      { cod: '2.2', descricao: 'Consumo', categorias: [], filhos: [
        { cod: '2.2.1', descricao: 'Água — COPASA', categorias: ['Água e esgoto'] },
        { cod: '2.2.2', descricao: 'Energia Elétrica', categorias: ['Energia das áreas comuns'] },
        { cod: '2.2.3', descricao: 'Gás', categorias: ['Gás'] }] },
      { cod: '2.3', descricao: 'Manutenção e Obras', categorias: [], filhos: [
        { cod: '2.3.1', descricao: 'Reforma Fachada 2M (parc.12)', categorias: ['Obras'] },
        { cod: '2.3.2', descricao: 'Serviços internos e reembolsados.', categorias: ['Manutenção e reparos'] }] },
      { cod: '2.4', descricao: 'WRAMOS GERENCIAMENTO CONTABIL LTDA 12.258.031/0001-26', categorias: ['Honorários'] },
      { cod: '2.5', descricao: 'Seguro — Allianz', categorias: ['Seguro'] },
      { cod: '2.6', descricao: 'Despesas bancárias e diversas', categorias: ['Outras despesas', 'Taxas e impostos'] },
      { cod: '2.7', descricao: 'Transf. Fundo de Obras', categorias: ['Fundo de reserva'] }],
    local: 'Belo Horizonte', assinatura: 'Lilian Dias Teixeira'
  };

  const PC = APP.pc = { mes: mesAnterior(), reg: null, ing: null, dados: null, ok: false, carregando: false, erro: '', aviso: '', sujo: false, publicadas: null, seq: 0, uid: null };
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------- montar a partir do livro-caixa ---------- */
  const proxParcela = t => String(t).replace(/(parc\.?\s*)(\d+)(\s*\/\s*(\d+))?/i, (m, a, n, b, tot) => { const k = Number(n) + 1; return tot && k > Number(tot) ? m : a + k + (b || ''); });
  function valorDe(ing, tipo, cats, usadas) {
    let v = 0; (cats || []).forEach(c => (ing.categorias || []).forEach(x => { if (x.tipo === tipo && norm(x.categoria) === norm(c)) { v += Number(x.valor_centavos); usadas.add(tipo + '|' + norm(x.categoria)); } }));
    return v;
  }
  function montar(ing, base, avancarParcelas) {
    const mod = clone(base || ing.modelo || MODELO_PADRAO), usadas = new Set();
    ['receitas', 'despesas'].forEach(sec => {
      const tipo = sec === 'receitas' ? 'receita' : 'despesa';
      (mod[sec] || []).forEach(l => {
        if (avancarParcelas) { l.descricao = proxParcela(l.descricao); (l.filhos || []).forEach(f => { f.descricao = proxParcela(f.descricao); }); }
        if (l.filhos && l.filhos.length) { l.filhos.forEach(f => { f.valor_centavos = f.categorias && f.categorias.length ? valorDe(ing, tipo, f.categorias, usadas) : 0; }); l.valor_centavos = l.filhos.reduce((s, f) => s + Number(f.valor_centavos || 0), 0); }
        else l.valor_centavos = l.categorias && l.categorias.length ? valorDe(ing, tipo, l.categorias, usadas) : 0;
      });
      // categorias do mês que nenhuma linha usa viram linhas novas (para nada ficar de fora)
      (ing.categorias || []).filter(x => x.tipo === tipo && !usadas.has(tipo + '|' + norm(x.categoria))).forEach(x => {
        const n = (mod[sec] || []).length + 1;
        mod[sec].push({ cod: (sec === 'receitas' ? '1.' : '2.') + n, descricao: x.categoria, categorias: [x.categoria], valor_centavos: Number(x.valor_centavos), nova: true });
      });
    });
    const comp = ing.competencia.slice(0, 7), [y, m] = hoje().split('-');
    mod.cabecalho = Object.assign({}, MODELO_PADRAO.cabecalho, mod.cabecalho || {}, { ref: 'Ref.: ' + comp.slice(5, 7) + '/' + comp.slice(0, 4), competencia: 'Competência: ' + nomeMes(comp), emissao: 'Emissão: ' + ABREV[Number(m) - 1] + '/' + y });
    mod.saldo_conta = { data: ing.saldo_conta_data, valor_centavos: ing.saldo_conta_centavos == null ? null : Number(ing.saldo_conta_centavos) };
    const f = ing.fundo || {}, ant = (() => { const d = new Date(Date.UTC(Number(comp.slice(0, 4)), Number(comp.slice(5, 7)) - 2, 1)); return MESES[d.getUTCMonth()] + '/' + d.getUTCFullYear(); })();
    mod.fundo = { titulo: 'FUNDO DE OBRAS — SALDO DA APLICAÇÃO FINANCEIRA', anterior_rotulo: 'Saldo anterior (' + ant + ')', anterior_centavos: f.saldo_inicial_centavos == null ? null : Number(f.saldo_inicial_centavos),
      depositos_rotulo: '(+) Depósito realizado em ' + ABREV[Number(comp.slice(5, 7)) - 1].toLowerCase() + '/' + comp.slice(2, 4), depositos_centavos: Number(f.depositos_centavos || 0),
      resgates_rotulo: '(-) Resgates do mês', resgates_centavos: Number(f.resgates_centavos || 0), rendimentos_rotulo: '(+) Rendimentos do mês', rendimentos_centavos: Number(f.rendimento_centavos || 0) };
    mod.local = mod.local || MODELO_PADRAO.local; mod.assinatura = mod.assinatura || ing.sindico || '';
    mod.data_emissao = hoje();
    mod.conferencia = { receitas_livro: (ing.categorias || []).filter(x => x.tipo === 'receita').reduce((s, x) => s + Number(x.valor_centavos), 0),
                        despesas_livro: (ing.categorias || []).filter(x => x.tipo === 'despesa').reduce((s, x) => s + Number(x.valor_centavos), 0) };
    return mod;
  }
  const totalSec = ls => (ls || []).reduce((s, l) => s + Number(l.valor_centavos || 0), 0);
  const saldoFundo = f => f && f.anterior_centavos != null ? Number(f.anterior_centavos) + Number(f.depositos_centavos || 0) - Number(f.resgates_centavos || 0) + Number(f.rendimentos_centavos || 0) : null;

  /* ---------- carga ---------- */
  async function carregar() {
    const seq = ++PC.seq; PC.carregando = true; PC.erro = '';
    try {
      const comp = PC.mes + '-01';
      const [ing, reg] = await Promise.all([rpc('prestacao_dados_mes', { p_comp: comp }),
        APP.sb.from('prestacoes_contas').select('id,competencia,status,dados,pdf_path,pdf_url,pdf_url_expira,token_publico,publicada_em,atualizado_em').eq('competencia', comp)]);
      if (reg.error) throw reg.error;
      if (seq !== PC.seq) return;
      const r = (reg.data || [])[0] || null;
      Object.assign(PC, { ing, reg: r, dados: r ? r.dados : montar(ing, ing.modelo || (ing.anterior && stripValores(ing.anterior)) || null, !!(ing.anterior || ing.modelo)), sujo: !r, ok: true, carregando: false });
    } catch (e) { if (seq !== PC.seq) return; Object.assign(PC, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'prestacao') render();
  }
  const stripValores = d => { const c = clone(d); delete c.conferencia; return c; };

  /* ---------- página da síndica ---------- */
  function prestacaoPage() {
    if (!window.APP || !APP.on || role !== 'sindico') return head('Financeiro', 'Prestação de contas') + (window.FinAbas ? FinAbas() : '') + '<div class="notice">Disponível só para a síndica.</div>';
    const uid = APP.perfil && APP.perfil.user_id; if (PC.uid !== uid) { PC.uid = uid; PC.ok = false; }
    if (!PC.ok && !PC.carregando) carregar();
    let h = head('Financeiro', 'Prestação de contas mensal: vai junto com o boleto do mês seguinte.') + (window.FinAbas ? FinAbas() : '');
    h += '<div class="card" style="margin-bottom:14px"><div class="toolbar" style="align-items:flex-end;gap:10px;flex-wrap:wrap"><label style="font-size:13px;color:var(--muted)">Mês da prestação<input class="field" type="month" id="pc-mes" value="' + PC.mes + '"></label>' +
      (PC.reg ? '<span class="pill ' + (PC.reg.status === 'publicada' ? 'green' : 'amber') + '">' + (PC.reg.status === 'publicada' ? 'Publicada em ' + new Date(PC.reg.publicada_em).toLocaleDateString('pt-BR') : 'Rascunho salvo') + '</span>' : PC.ok ? '<span class="pill">Nova (ainda não salva)</span>' : '') +
      (PC.sujo && PC.reg ? '<span class="pill amber">Alterações não salvas</span>' : '') + '</div>' +
      '<p class="smallnote" style="margin:8px 0 0">Vai junto com o boleto de <b>' + nomeMes(proxMes(PC.mes)) + '</b>.</p></div>';
    if (PC.aviso) h += '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(PC.aviso) + '</p></div>';
    if (!PC.ok) return h + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (PC.erro) return h + '<div class="card"><div class="empty">' + esc(PC.erro) + '</div></div>';
    const d = PC.dados, tr = totalSec(d.receitas), td = totalSec(d.despesas), cf = d.conferencia || {};
    const difR = cf.receitas_livro != null ? tr - cf.receitas_livro : 0, difD = cf.despesas_livro != null ? td - cf.despesas_livro : 0;
    h += '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>Cabeçalho</h2></div><div class="formgrid">' +
      '<label class="full">Título<input class="field" data-pc-campo="cabecalho.titulo" value="' + esc(d.cabecalho.titulo) + '"></label>' +
      '<label>Referência<input class="field" data-pc-campo="cabecalho.ref" value="' + esc(d.cabecalho.ref) + '"></label>' +
      '<label>Competência<input class="field" data-pc-campo="cabecalho.competencia" value="' + esc(d.cabecalho.competencia) + '"></label>' +
      '<label>Emissão<input class="field" data-pc-campo="cabecalho.emissao" value="' + esc(d.cabecalho.emissao) + '"></label></div></div>';
    h += secaoHtml('receitas', 'Receitas', d.receitas, tr, difR, cf.receitas_livro) + secaoHtml('despesas', 'Despesas', d.despesas, td, difD, cf.despesas_livro);
    const sf = saldoFundo(d.fundo), f = d.fundo || {};
    h += '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>Saldo em conta e Fundo de Obras</h2></div><div class="formgrid">' +
      '<label>Saldo em conta em ' + br(d.saldo_conta && d.saldo_conta.data) + '<input class="field" inputmode="decimal" data-pc-valor="saldo_conta.valor_centavos" value="' + (d.saldo_conta && d.saldo_conta.valor_centavos != null ? r$(d.saldo_conta.valor_centavos) : '') + '"><small>Do livro-caixa no fim do mês.</small></label>' +
      '<label>' + esc(f.anterior_rotulo || 'Saldo anterior') + '<input class="field" inputmode="decimal" data-pc-valor="fundo.anterior_centavos" value="' + (f.anterior_centavos != null ? r$(f.anterior_centavos) : '') + '"></label>' +
      '<label>' + esc(f.depositos_rotulo) + '<input class="field" inputmode="decimal" data-pc-valor="fundo.depositos_centavos" value="' + r$(f.depositos_centavos) + '"></label>' +
      '<label>' + esc(f.resgates_rotulo) + '<input class="field" inputmode="decimal" data-pc-valor="fundo.resgates_centavos" value="' + r$(f.resgates_centavos) + '"></label>' +
      '<label>' + esc(f.rendimentos_rotulo) + '<input class="field" inputmode="decimal" data-pc-valor="fundo.rendimentos_centavos" value="' + r$(f.rendimentos_centavos) + '"><small>Da aba Aplicação.</small></label>' +
      '<label>(=) Saldo do Fundo de Obras<input class="field" readonly value="' + (sf == null ? '' : r$(sf)) + '"></label>' +
      '<label>Local<input class="field" data-pc-campo="local" value="' + esc(d.local) + '"></label><label>Data<input class="field" type="date" data-pc-campo="data_emissao" value="' + esc(d.data_emissao || hoje()) + '"></label>' +
      '<label class="full">Assinatura<input class="field" data-pc-campo="assinatura" value="' + esc(d.assinatura) + '"></label></div></div>';
    const pub = PC.reg && PC.reg.status === 'publicada';
    h += '<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn secondary" id="pc-recalc">Recalcular do livro-caixa</button><button class="btn secondary" id="pc-salvar">Salvar rascunho</button>' +
      '<button class="btn secondary" id="pc-ver">Ver PDF</button><button class="btn" id="pc-publicar">' + (pub ? 'Publicar de novo' : 'Publicar') + '</button>' +
      (pub ? '<button class="btn secondary" id="pc-wa">Mandar no WhatsApp</button><button class="btn secondary" id="pc-copiar">Copiar link</button><button class="linkbtn" id="pc-tirar">Tirar do ar</button>' : '') + '</div>' +
      '<p class="smallnote" style="margin:10px 0 0">' + (pub ? 'Publicada: os moradores já veem esta prestação no app e no link do boleto. Se mudar algo, toque em "Publicar de novo": o mesmo link passa a mostrar a versão nova.' : 'Ao publicar, o PDF fica disponível no app, no link do boleto de ' + nomeMes(proxMes(PC.mes)) + ' e na mensagem do WhatsApp.') + '</p>' +
      '<p id="pc-erro" class="agerro" role="alert"></p></div>';
    return h;
  }
  window.prestacaoPage = prestacaoPage;
  if (window.FinUtil && FinUtil.pagina) FinUtil.pagina('prestacao', 'Prestação de contas', prestacaoPage, () => {});
  const proxMes = ym => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1)); return d.toISOString().slice(0, 7); };
  function secaoHtml(sec, nome, linhas, total, dif, livro) {
    const linha = (l, caminho, filho) => {
      const temFilhos = !filho && l.filhos && l.filhos.length;
      return '<div class="listrow" style="flex-direction:column;align-items:stretch;gap:4px;' + (filho ? 'padding-left:18px;' : '') + (l.nova ? 'background:#fff8e6;' : '') + '">' +
        '<div style="display:flex;gap:6px"><input class="field" style="width:62px;flex:none' + (filho ? ';color:#4472c4' : ';font-weight:700') + '" data-pc-campo="' + caminho + '.cod" value="' + esc(l.cod) + '" aria-label="Código">' +
        '<input class="field" style="flex:1;min-width:0;width:0' + (filho ? ';color:#4472c4' : ';font-weight:700') + '" data-pc-campo="' + caminho + '.descricao" value="' + esc(l.descricao) + '" aria-label="Descrição"></div>' +
        '<div style="display:flex;gap:6px;align-items:center"><div class="rowmeta" style="flex:1;min-width:0">' + (temFilhos ? 'Soma das linhas abaixo' : (l.categorias && l.categorias.length ? 'Livro-caixa: ' + esc(l.categorias.join(', ')) : 'Valor digitado')) +
        (l.nova ? ' · <b>categoria nova no mês</b>' : '') + '<br>' + (temFilhos ? '' : '<button class="linkbtn" data-pc-cats="' + caminho + '">ligar categorias</button>') +
        (!filho ? (temFilhos ? '' : ' · ') + '<button class="linkbtn" data-pc-addfilho="' + caminho + '">＋ sublinha</button>' : '') + '</div>' +
        '<input class="field" style="width:118px;flex:none;text-align:right" inputmode="decimal" data-pc-valor="' + caminho + '.valor_centavos" value="' + r$(l.valor_centavos) + '"' + (temFilhos ? ' readonly' : '') + ' aria-label="Valor">' +
        '<button class="linkbtn" title="Remover" aria-label="Remover linha" data-pc-del="' + caminho + '" style="font-size:18px">×</button></div></div>' +
        (temFilhos ? l.filhos.map((f, k) => linha(f, caminho + '.filhos.' + k, true)).join('') : '');
    };
    const conf = livro == null ? '' : dif === 0 ? '<span class="pill green">Confere com o livro-caixa</span>' : '<span class="pill amber">' + (dif > 0 ? 'R$ ' + r$(dif) + ' a mais' : 'R$ ' + r$(-dif) + ' a menos') + ' que o livro-caixa (' + r$(livro) + ')</span>';
    return '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>' + nome + '</h2>' + conf + '</div><div class="list">' + (linhas || []).map((l, i) => linha(l, sec + '.' + i, false)).join('') + '</div>' +
      '<p style="margin:8px 0 0"><button class="linkbtn" data-pc-add="' + sec + '">＋ linha</button></p>' +
      '<div style="display:flex;justify-content:space-between;font-weight:700;margin-top:10px;border-top:1px solid var(--line);padding-top:8px"><span>Total de ' + nome.toLowerCase() + '</span><span>R$ ' + r$(total) + '</span></div></div>';
  }

  /* ---------- edição ---------- */
  const pega = (o, cam) => cam.split('.').reduce((x, k) => x == null ? x : x[k], o);
  const poe = (o, cam, v) => { const ks = cam.split('.'), u = ks.pop(); const alvo = ks.reduce((x, k) => x[k], o); alvo[u] = v; };
  function recalcPais(d) { ['receitas', 'despesas'].forEach(s => (d[s] || []).forEach(l => { if (l.filhos && l.filhos.length) l.valor_centavos = l.filhos.reduce((t, f) => t + Number(f.valor_centavos || 0), 0); })); }
  function lerCampos() {
    document.querySelectorAll('[data-pc-campo]').forEach(i => { poe(PC.dados, i.dataset.pcCampo, i.value); });
    document.querySelectorAll('[data-pc-valor]').forEach(i => { if (i.readOnly) return; const t = i.value.trim(); const v = t === '' ? null : window.parseCentavos(t.replace(/^-/, '')); if (v !== null) poe(PC.dados, i.dataset.pcValor, t.startsWith('-') ? -v : v); else if (t === '') poe(PC.dados, i.dataset.pcValor, i.dataset.pcValor.startsWith('saldo_conta') || i.dataset.pcValor === 'fundo.anterior_centavos' ? null : 0); });
    recalcPais(PC.dados);
  }
  function formCats(cam) {
    const l = pega(PC.dados, cam), tipo = cam.startsWith('receitas') ? 'receita' : 'despesa';
    const todas = Array.from(new Set((PC.ing.categorias || []).filter(x => x.tipo === tipo).map(x => x.categoria).concat(l.categorias || [])
      .concat(window.CATFIN && Array.isArray(CATFIN.lista) ? CATFIN.lista.filter(c => c.tipo === tipo && c.pai_id).map(c => c.nome) : []))).sort((a, b) => a.localeCompare(b));
    H.modal('<div class="cardhead"><h2>Categorias da linha</h2><button class="linkbtn" id="pc-x">Fechar ×</button></div><p class="rowmeta" style="margin:0 0 8px">' + esc(l.descricao) + '</p>' +
      '<p class="smallnote" style="margin:0 0 8px">O valor da linha será a soma destas categorias do livro-caixa no mês. Sem nenhuma, o valor é digitado.</p><div class="list">' +
      (todas.length ? todas.map(c => { const v = (PC.ing.categorias || []).find(x => x.tipo === tipo && norm(x.categoria) === norm(c));
        return '<label class="listrow" style="cursor:pointer"><input type="checkbox" value="' + esc(c) + '"' + ((l.categorias || []).some(x => norm(x) === norm(c)) ? ' checked' : '') + '> <span style="flex:1">' + esc(c) + '</span><span class="rowmeta">' + (v ? 'R$ ' + r$(v.valor_centavos) : '—') + '</span></label>'; }).join('')
        : '<div class="empty">Nenhuma categoria com movimento no mês.</div>') + '</div><div style="margin-top:10px"><button class="btn" id="pc-cats-ok">Aplicar</button></div>');
    $('pc-x').onclick = H.fechar;
    $('pc-cats-ok').onclick = () => {
      l.categorias = [...document.querySelectorAll('#cxmodal input[type=checkbox]:checked')].map(i => i.value);
      const usadas = new Set(); l.valor_centavos = l.categorias.length ? valorDe(PC.ing, tipo, l.categorias, usadas) : l.valor_centavos; delete l.nova;
      recalcPais(PC.dados); PC.sujo = true; H.fechar(); render();
    };
  }

  /* ---------- PDF no layout da planilha ---------- */
  let pdfLib = null;
  function carregarPdfLib() {
    if (window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) return Promise.resolve();
    const s = src => new Promise((ok, falha) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => falha(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet.')); document.head.appendChild(e); });
    if (!pdfLib) pdfLib = (window.jspdf ? Promise.resolve() : s('./vendor/jspdf.umd.min.js')).then(() => window.jspdf.jsPDF.API.autoTable ? null : s('./vendor/jspdf.plugin.autotable.min.js')).catch(e => { pdfLib = null; throw e; });
    return pdfLib;
  }
  /* A fonte padrão do PDF (Helvetica/WinAnsi) não tem alguns símbolos, como o sinal de menos '−' (U+2212):
     sem esta troca o jsPDF imprime a linha letra por letra e o texto vaza da célula. */
  const WINANSI = /[^\x00-\xFF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/g;
  const textoPdf = t => String(t).replace(/[\u2212\u2010\u2011\u2012\u2043]/g, '-').replace(/[\u00A0\u2007\u202F]/g, ' ').replace(WINANSI, '');
  const limparPdf = o => Array.isArray(o) ? o.map(limparPdf) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, limparPdf(v)])) : typeof o === 'string' ? textoPdf(o) : o;
  async function gerarPdf(d) {
    await carregarPdfLib();
    if (window.PdfFonte) window.PdfFonte();
    d = limparPdf(d);
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), M = 12;
    if (window.PdfFonte) window.PdfFonte(doc);
    const AZUL = [31, 56, 100], AZUL2 = [47, 84, 150], CINZA = [217, 217, 217], CLARO = [242, 242, 242], SUB = [68, 114, 196];
    const plano = ls => { const out = []; (ls || []).forEach(l => { out.push({ l, sub: false }); (l.filhos || []).forEach(f => out.push({ l: f, sub: true })); }); return out; };
    const R = plano(d.receitas), D = plano(d.despesas), n = Math.max(R.length, D.length, 10);
    const cel = (x, lado) => x ? [{ content: x.l.cod || '', styles: x.sub ? { textColor: SUB } : { fontStyle: 'bold' } }, { content: (x.sub ? '  ' : '') + (x.l.descricao || ''), styles: x.sub ? { textColor: SUB } : { fontStyle: 'bold' } },
      { content: r$(x.l.valor_centavos), styles: { halign: 'right', textColor: x.sub ? SUB : 20, fontStyle: x.sub ? 'normal' : 'bold' } }] : ['', '', ''];
    const body = []; for (let i = 0; i < n; i++) body.push([...cel(R[i]), '', ...cel(D[i])]);
    const c = d.cabecalho || {};
    doc.autoTable({
      startY: 16, margin: { left: M, right: M }, theme: 'grid', tableWidth: W - 2 * M,
      styles: { fontSize: 7.6, cellPadding: 1.3, lineColor: [190, 190, 190], lineWidth: 0.15, textColor: 20, overflow: 'linebreak' },
      head: [[{ content: c.titulo || '', colSpan: 7, styles: { halign: 'center', fillColor: CLARO, textColor: AZUL, fontSize: 10, fontStyle: 'bold' } }],
             [{ content: 'PRESTAÇÃO DE CONTAS MENSAL', colSpan: 2, styles: { fillColor: AZUL2, textColor: 255, halign: 'center' } }, { content: c.ref || '', styles: { fillColor: CLARO, textColor: 20, halign: 'center' } }, { content: '', styles: { fillColor: 255 } },
              { content: c.competencia || '', colSpan: 2, styles: { fillColor: CLARO, textColor: 20, halign: 'center' } }, { content: c.emissao || '', styles: { fillColor: CLARO, textColor: 20, halign: 'center' } }],
             [{ content: 'RECEITAS', colSpan: 3, styles: { fillColor: AZUL2, textColor: 255, halign: 'center' } }, { content: '', styles: { fillColor: 255 } }, { content: 'DESPESAS', colSpan: 3, styles: { fillColor: AZUL2, textColor: 255, halign: 'center' } }]],
      body,
      foot: [[{ content: 'TOTAL DE RECEITAS', colSpan: 2, styles: { halign: 'center' } }, { content: r$(totalSec(d.receitas)), styles: { halign: 'right' } }, { content: '', styles: { fillColor: 255 } },
              { content: 'TOTAL DE DESPESAS', colSpan: 2, styles: { halign: 'center' } }, { content: r$(totalSec(d.despesas)), styles: { halign: 'right' } }]],
      footStyles: { fillColor: CINZA, textColor: 20, fontStyle: 'bold', lineColor: [120, 120, 120], lineWidth: 0.3 },
      headStyles: { fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 52 }, 2: { cellWidth: 24 }, 3: { cellWidth: 3, fillColor: 255, lineWidth: 0 }, 4: { cellWidth: 11 }, 5: { cellWidth: 'auto' }, 6: { cellWidth: 29 } }
    });
    let y = doc.lastAutoTable.finalY + 1.5;
    const sc = d.saldo_conta || {}, f = d.fundo || {}, sf = saldoFundo(f);
    const barra = (rot, val, fill, cor) => [{ content: rot, styles: { halign: 'right', fillColor: fill, textColor: cor, fontStyle: 'bold' } }, { content: val, styles: { halign: 'right', fillColor: fill, textColor: cor, fontStyle: 'bold' } }];
    const linhasFundo = [[{ content: f.titulo || 'FUNDO DE OBRAS', colSpan: 2, styles: { halign: 'center', fillColor: [128, 128, 128], textColor: 255, fontStyle: 'bold' } }],
      [{ content: f.anterior_rotulo || 'Saldo anterior', styles: { halign: 'right' } }, { content: f.anterior_centavos == null ? '—' : r$(f.anterior_centavos), styles: { halign: 'right' } }],
      [{ content: f.depositos_rotulo || '(+) Depósitos', styles: { halign: 'right' } }, { content: r$(f.depositos_centavos), styles: { halign: 'right' } }]];
    if (Number(f.resgates_centavos)) linhasFundo.push([{ content: f.resgates_rotulo || '(-) Resgates', styles: { halign: 'right' } }, { content: '-' + r$(f.resgates_centavos), styles: { halign: 'right' } }]);
    linhasFundo.push([{ content: f.rendimentos_rotulo || '(+) Rendimentos', styles: { halign: 'right' } }, { content: r$(f.rendimentos_centavos), styles: { halign: 'right' } }]);
    linhasFundo.push(barra('(=) SALDO FUNDO DE OBRAS', sf == null ? '—' : r$(sf), AZUL, 255));
    doc.autoTable({ startY: y, margin: { left: M, right: M }, theme: 'grid', tableWidth: W - 2 * M, styles: { fontSize: 7.8, cellPadding: 1.4, lineColor: [190, 190, 190], lineWidth: 0.15, textColor: 20 },
      body: [barra('Saldo em conta em ' + br(sc.data) + ':', sc.valor_centavos == null ? '—' : r$(sc.valor_centavos), AZUL, 255)].concat(linhasFundo),
      columnStyles: { 0: { cellWidth: W - 2 * M - 24 }, 1: { cellWidth: 24 } } });
    y = doc.lastAutoTable.finalY + 22;
    doc.setDrawColor(120); doc.setLineWidth(0.3); doc.line(M + 10, y, M + 70, y);
    doc.setFontSize(8.5); doc.setTextColor(...AZUL); doc.setFont('helvetica', 'bold'); doc.text(d.assinatura || '', M + 40, y + 4.5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(40); doc.text((d.local ? d.local + ', ' : '') + br(d.data_emissao || hoje()), W - M - 10, y - 1, { align: 'right' });
    return doc.output('blob');
  }
  window.PrestacaoPdf = gerarPdf;

  /* ---------- ações ---------- */
  async function salvar() { lerCampos(); const id = await rpc('salvar_prestacao', { p_comp: PC.mes + '-01', p_dados: PC.dados }); PC.sujo = false; return id; }
  const pegaErro = m => { const e = $('pc-erro'); if (e) e.textContent = m; };
  function textoWa(tok) {
    return '📊 *Prestação de contas — ' + nomeMes(PC.mes) + '*\nEdifício Valença\n\nTotal de receitas: R$ ' + r$(totalSec(PC.dados.receitas)) + '\nTotal de despesas: R$ ' + r$(totalSec(PC.dados.despesas)) +
      (PC.dados.saldo_conta && PC.dados.saldo_conta.valor_centavos != null ? '\nSaldo em conta: R$ ' + r$(PC.dados.saldo_conta.valor_centavos) : '') + '\n\nVer o PDF: ' + urlApp() + '?p=' + tok;
  }
  function bind() {
    const m = $('pc-mes'); if (m) m.onchange = () => { if (m.value) { PC.mes = m.value; PC.ok = false; PC.aviso = ''; render(); } };
    document.querySelectorAll('[data-pc-campo],[data-pc-valor]').forEach(i => { i.onchange = () => { lerCampos(); PC.sujo = true; if (i.dataset.pcValor) render(); }; });
    document.querySelectorAll('[data-pc-del]').forEach(b => { b.onclick = () => { lerCampos(); const cam = b.dataset.pcDel.split('.'), i = Number(cam.pop()); pega(PC.dados, cam.join('.')).splice(i, 1); recalcPais(PC.dados); PC.sujo = true; render(); }; });
    document.querySelectorAll('[data-pc-add]').forEach(b => { b.onclick = () => { lerCampos(); const s = PC.dados[b.dataset.pcAdd]; s.push({ cod: (b.dataset.pcAdd === 'receitas' ? '1.' : '2.') + (s.length + 1), descricao: '', categorias: [], valor_centavos: 0 }); PC.sujo = true; render(); }; });
    document.querySelectorAll('[data-pc-addfilho]').forEach(b => { b.onclick = () => { lerCampos(); const l = pega(PC.dados, b.dataset.pcAddfilho); l.filhos = l.filhos || [];
      if (!l.filhos.length && Number(l.valor_centavos)) l.filhos.push({ cod: l.cod + '.1', descricao: l.descricao, categorias: l.categorias || [], valor_centavos: l.valor_centavos });
      l.filhos.push({ cod: l.cod + '.' + (l.filhos.length + 1), descricao: '', categorias: [], valor_centavos: 0 }); l.categorias = []; recalcPais(PC.dados); PC.sujo = true; render(); }; });
    document.querySelectorAll('[data-pc-cats]').forEach(b => { b.onclick = () => { lerCampos(); formCats(b.dataset.pcCats); }; });
    const on = (id, fn) => { const e = $(id); if (e) e.onclick = () => H.ocupado(e, async () => { pegaErro(''); try { await fn(); } catch (er) { pegaErro(H.msg(er)); } }); };
    on('pc-recalc', async () => { lerCampos(); const base = clone(PC.dados); PC.dados = montar(PC.ing, base, false); Object.assign(PC.dados, { cabecalho: Object.assign(base.cabecalho, { emissao: PC.dados.cabecalho.emissao }), local: base.local, assinatura: base.assinatura }); PC.sujo = true; PC.aviso = 'Valores recalculados com o livro-caixa e a aplicação.'; render(); });
    on('pc-salvar', async () => { await salvar(); PC.aviso = 'Rascunho salvo. Os moradores ainda não veem.'; PC.ok = false; render(); });
    on('pc-ver', async () => { lerCampos(); const w = window.open('', '_blank'); const b = await gerarPdf(PC.dados); const u = URL.createObjectURL(b); if (w) w.location.href = u; else window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); });
    on('pc-publicar', async () => {
      const id = await salvar(), blob = await gerarPdf(PC.dados);
      const caminho = APP.perfil.condominio_id + '/' + id + '/' + crypto.randomUUID() + '.pdf';
      const up = await APP.sb.storage.from('prestacoes').upload(caminho, blob, { contentType: 'application/pdf', upsert: false }); if (up.error) throw up.error;
      const dias = 365, s = await APP.sb.storage.from('prestacoes').createSignedUrl(caminho, dias * 86400); if (s.error || !s.data) throw s.error || new Error('Não foi possível criar o link do PDF');
      await rpc('publicar_prestacao', { p_id: id, p_pdf_path: caminho, p_pdf_url: s.data.signedUrl, p_expira: new Date(Date.now() + (dias - 1) * 86400000).toISOString() });
      PC.aviso = 'Prestação de contas de ' + nomeMes(PC.mes) + ' publicada. Ela já aparece no app e vai junto com os boletos de ' + nomeMes(proxMes(PC.mes)) + '.'; PC.ok = false; PC.publicadas = null; render();
    });
    on('pc-tirar', async () => { if (!confirm('Tirar a prestação do ar? Os moradores deixam de ver e o link para de abrir até você publicar de novo.')) return; await rpc('despublicar_prestacao', { p_id: PC.reg.id }); PC.aviso = 'Prestação tirada do ar.'; PC.ok = false; PC.publicadas = null; render(); });
    on('pc-wa', async () => { window.open('https://wa.me/?text=' + encodeURIComponent(textoWa(PC.reg.token_publico)), '_blank', 'noopener'); });
    on('pc-copiar', async () => { const t = urlApp() + '?p=' + PC.reg.token_publico; try { await navigator.clipboard.writeText(t); } catch (e) { /* ok */ } $('pc-copiar').textContent = 'Copiado ✓'; });
  }

  /* ---------- publicadas: "Minha cobrança" (moradores) e Cobrança mensal (conselho e síndica) ---------- */
  async function carregarPublicadas() {
    PC.publicadas = 'carregando';
    const r = await APP.sb.from('prestacoes_contas').select('id,competencia,pdf_path,publicada_em,token_publico').eq('status', 'publicada').order('competencia', { ascending: false }).limit(12);
    PC.publicadas = r.error ? [] : (r.data || []);
    if (page === 'cobranca') render();
  }
  window.prestacoesPublicadasHtml = function () {
    if (!APP.on) return '';
    if (PC.publicadas === null) { carregarPublicadas(); return ''; }
    if (PC.publicadas === 'carregando' || !PC.publicadas.length) return '';
    return '<div class="card" style="margin-top:16px"><div class="cardhead"><h2>Prestação de contas</h2></div><div class="list">' + PC.publicadas.map(p => '<div class="listrow"><div class="doticon">▤</div><div style="flex:1"><div class="rowtitle">' + nomeMes(p.competencia.slice(0, 7)) + '</div><div class="rowmeta">Publicada em ' + new Date(p.publicada_em).toLocaleDateString('pt-BR') + '</div></div>' +
      '<div class="rowright"><button class="btn secondary small" data-pc-abrir="' + esc(p.pdf_path) + '">Abrir PDF</button></div></div>').join('') + '</div></div>';
  };
  window.prestacaoDoMes = async comp => { if (!Array.isArray(PC.publicadas)) await carregarPublicadas(); return (PC.publicadas || []).find(p => p.competencia === comp) || null; };

  const renderAnterior = window.render;
  window.render = function () {
    if (APP.on && page !== 'prestacao' && PC.aviso) PC.aviso = '';
    if (APP.on && page === 'prestacao' && PC._ultima !== 'prestacao') PC.ok = false;   // ao abrir a aba, recarrega
    PC._ultima = page;
    renderAnterior();
    if (!APP.on) return;
    if (page === 'prestacao' && role === 'sindico') bind();
    document.querySelectorAll('[data-pc-abrir]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const w = window.open('', '_blank'); const s = await APP.sb.storage.from('prestacoes').createSignedUrl(b.dataset.pcAbrir, 120);
      if (s.error || !s.data) { if (w) w.close(); b.textContent = 'Não foi possível abrir'; return; }
      if (w) w.location.href = s.data.signedUrl; else window.open(s.data.signedUrl, '_blank');
    }); });
  };
  window._prestacaoTeste = { montar, MODELO_PADRAO, proxParcela, totalSec, saldoFundo };
})();
