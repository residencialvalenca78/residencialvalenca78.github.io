/* V1.20 — Previsão do mês no modelo da planilha "Previsão Orçamentária", aprovação do conselho, boletos e links para os moradores.
   Usado pela página "Cobrança mensal" (cobranca-ui.js):
   · window.PrevMes.html(CB) / bind(CB, recarregar): previsão do mês (síndico edita; conselho confere e aprova ou pede ajuste);
   · window.PrevMes.boletosHtml(CB) / bindBoletos(...): depois de liberada, a lista para emitir no banco, linha digitável, PDF do boleto e o link
     de cada unidade (copiar ou mandar pelo WhatsApp). Os cálculos são do banco (calcular_previsao_mes), iguais aos da geração da cobrança. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const H = () => window.CXH, FU = () => window.FinUtil;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reais = c => H().reais(c), fmtData = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—';
  const campo = c => c == null ? '' : FU().centCampo(c);
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const nomeMes = ym => MESES[Number(String(ym).slice(5, 7)) - 1] + '/' + String(ym).slice(0, 4);
  const STATUS = { rascunho: ['Rascunho', 'amber'], enviada: ['Enviada ao conselho', 'amber'], ajuste: ['Conselho pediu ajuste', 'red'], aprovada: ['Aprovada', 'green'] };
  const TIPOS_UN = { parcelada: 'Parcela', compensacao: 'Compensação', desconto: 'Desconto', multa: 'Multa', juros: 'Juros', outro: 'Outro' };
  const m3 = v => v == null ? '' : Number(v).toFixed(3).replace('.', ',');
  const lerM3 = s => { s = String(s || '').trim(); if (!s) return null; s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s; const n = Number(s); return isFinite(n) && n >= 0 ? n : NaN; };
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  const erroEm = (id, m) => { const e = $(id); if (e) e.textContent = m; };
  const executa = (btn, id, fn) => H().ocupado(btn, async () => { try { await fn(); } catch (e) { erroEm(id, H().msg(e)); } });

  /* ---------------- carga (chamada pelo cobranca-ui.js) ---------------- */
  async function carregar(CB) {
    const comp = CB.mes + '-01';
    CB.pm = await rpc('calcular_previsao_mes', { p_competencia: comp });
    const r = await APP.sb.from('previsao_itens').select('id,tipo,categoria,descricao,referencia,vencimento,valor_centavos,secao').eq('competencia', comp).in('secao', ['geral', 'parcelado']).order('vencimento', { ascending: true, nullsFirst: false });
    if (r.error) throw r.error;
    CB.pmItens = r.data || [];
  }

  /* ---------------- previsão do mês ---------------- */
  function html(CB) {
    const p = CB.pm, adm = role === 'sindico';
    if (!p) return '';
    const st = STATUS[p.status] || STATUS.rascunho, liberado = CB.ciclo && CB.ciclo.status === 'liberado';
    const gerais = CB.pmItens.filter(i => i.secao === 'geral'), parc = CB.pmItens.filter(i => i.secao === 'parcelado');
    const un = p.unidades || [], tot = k => un.reduce((s, u) => s + Number(u[k] || 0), 0);
    const editavel = adm && !liberado;
    const vazio = !p.existe || !gerais.length;
    let h = '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>Previsão de ' + esc(nomeMes(CB.mes)) + '</h2><span class="pill ' + st[1] + '">' + esc(st[0]) + '</span></div>' + situacaoHtml(p) +
      (editavel && vazio ? '<div class="notice" style="margin:8px 0">Comece trazendo o mês anterior: as despesas fixas vêm com os mesmos valores (você só altera o que mudou), as parcelas por unidade e as leituras do gás (a anterior deste mês = a atual do mês passado).<br><button class="btn" id="pm-preparar" style="margin-top:8px">Trazer do mês anterior</button><p id="pm-erro-prep" class="agerro" role="alert"></p></div>' : '') +
      (p.ciclo_status === 'gerado' && p.cobranca_desatualizada ? '<div class="notice" style="margin:10px 0 0;border-color:var(--amber,#d97706)"><b>A previsão mudou depois que a cobrança foi gerada.</b> Os valores da cobrança abaixo ainda são os antigos. ' + (adm ? 'Toque em <b>Atualizar cobrança</b> para refazê-la com os valores novos.' : 'O síndico vai atualizar a cobrança.') + '</div>' : '') +
      acoesHtml(p, adm, liberado) + '</div>';

    // 1. despesas gerais
    h += '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>1. Despesas gerais</h2>' + (editavel ? '<button class="linkbtn" id="pm-add-geral">＋ Despesa</button>' : '') + '</div>' +
      '<div class="tablewrap"><table class="fu-num"><thead><tr><th>Descrição</th><th>Competência</th><th>Vencimento</th><th class="amount">Valor</th>' + (editavel ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (gerais.length ? gerais.map(i => '<tr><td>' + esc(i.descricao) + '<div class="rowmeta">' + esc(i.categoria) + '</div></td><td>' + esc(i.referencia || '—') + '</td><td>' + fmtData(i.vencimento) + '</td><td class="amount">' + reais(i.valor_centavos) + '</td>' +
        (editavel ? '<td><button class="linkbtn" data-pm-ed="' + esc(i.id) + '">Editar</button> <button class="linkbtn" data-pm-del="' + esc(i.id) + '">Remover</button></td>' : '') + '</tr>').join('') : '<tr><td colspan="5" class="rowmeta">Nenhuma despesa geral.</td></tr>') +
      '<tr class="fu-tot"><td colspan="3">Total das despesas gerais</td><td class="amount">' + reais(p.despesas_gerais_centavos) + '</td>' + (editavel ? '<td></td>' : '') + '</tr>' +
      '<tr><td colspan="3"><b>Taxa condominial por unidade</b> (total ÷ ' + p.n_unidades + ')</td><td class="amount"><b>' + reais(p.taxa_centavos) + '</b></td>' + (editavel ? '<td></td>' : '') + '</tr></tbody></table></div></div>';

    // 2. dados do mês: fundo, água, gás, vencimento
    const a = p.agua || {}, g = p.gas || {};
    h += '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>2. Fundo, água, gás e vencimento</h2></div>' +
      (editavel ? '<form id="pm-fdados" class="formgrid">' +
        '<label>Fundo de obras por unidade (R$)<input class="field" id="pm-fundo" inputmode="decimal" value="' + campo(p.fundo_centavos) + '"></label>' +
        '<label>Vencimento da cobrança<input class="field" type="date" id="pm-venc" value="' + esc(p.vencimento_cobranca || '') + '"></label>' +
        '<label>Fatura COPASA (R$)<input class="field" id="pm-agua" inputmode="decimal" value="' + campo(a.fatura_centavos) + '"></label>' +
        '<label>Competência da fatura<input class="field" type="month" id="pm-agua-comp" value="' + esc(a.competencia ? String(a.competencia).slice(0, 7) : '') + '"></label>' +
        '<label>Vencimento da fatura<input class="field" type="date" id="pm-agua-venc" value="' + esc(a.vencimento || '') + '"></label>' +
        '<label>Conta do gás (R$)<input class="field" id="pm-gas" inputmode="decimal" value="' + campo(g.conta_centavos) + '"></label>' +
        '<p class="smallnote full">A água é dividida pela fração ideal de cada unidade. O gás: preço do m³ = conta ÷ consumo total (' + m3(g.consumo_m3) + ' m³' + (g.preco_m3 ? ' → R$ ' + String(g.preco_m3).replace('.', ',') + '/m³' : '') + '); cada unidade paga o seu consumo.</p>' +
        '<p id="pm-erro-dados" class="agerro full" role="alert"></p><div class="full"><button class="btn secondary" id="pm-dados-ok">Salvar</button></div></form>'
        : '<p style="margin:0">Fundo de obras: <b>' + reais(p.fundo_centavos) + '</b> por unidade · Vencimento da cobrança: <b>' + fmtData(p.vencimento_cobranca) + '</b></p>' +
          '<p style="margin:6px 0 0">Fatura COPASA: <b>' + (a.fatura_centavos ? reais(a.fatura_centavos) : '—') + '</b>' + (a.competencia ? ' (consumo de ' + esc(nomeMes(String(a.competencia).slice(0, 7))) + ')' : '') + (a.vencimento ? ', vence ' + fmtData(a.vencimento) : '') + '</p>' +
          '<p style="margin:6px 0 0">Gás: <b>' + (g.conta_centavos != null ? reais(g.conta_centavos) : '—') + '</b> · ' + m3(g.consumo_m3) + ' m³' + (g.preco_m3 ? ' · R$ ' + String(g.preco_m3).replace('.', ',') + '/m³' : '') + '</p>') + '</div>';

    // 3. leituras do gás
    h += '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>3. Leituras do gás</h2></div><div class="tablewrap"><table class="fu-num"><thead><tr><th>Apto</th><th>Leitura anterior (m³)</th><th>Leitura atual (m³)</th><th class="amount">Consumo</th><th class="amount">Valor</th></tr></thead><tbody>' +
      un.map(u => '<tr><td><b>' + esc(u.identificacao) + '</b></td>' +
        (editavel ? '<td><input class="field" style="max-width:130px" inputmode="decimal" data-pm-ant="' + esc(u.unidade_id) + '" value="' + m3(u.leitura_anterior) + '"></td><td><input class="field" style="max-width:130px" inputmode="decimal" data-pm-atu="' + esc(u.unidade_id) + '" value="' + m3(u.leitura_atual) + '"></td>'
                  : '<td>' + (u.leitura_anterior == null ? '—' : m3(u.leitura_anterior)) + '</td><td>' + (u.leitura_atual == null ? '—' : m3(u.leitura_atual)) + '</td>') +
        '<td class="amount">' + m3(u.consumo_m3) + '</td><td class="amount">' + reais(u.gas_centavos) + '</td></tr>').join('') +
      '<tr class="fu-tot"><td colspan="3">Total</td><td class="amount">' + m3(g.consumo_m3) + '</td><td class="amount">' + reais(tot('gas_centavos')) + '</td></tr></tbody></table></div>' +
      (editavel ? '<p id="pm-erro-gas" class="agerro" role="alert"></p><button class="btn secondary" id="pm-gas-ok">Salvar leituras</button>' : '') + '</div>';

    // 4. parcelados (fornecedores) e itens por unidade
    const itensUn = [].concat(...un.map(u => (u.itens || []).map(i => Object.assign({ apto: u.identificacao }, i))));
    h += '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>4. Despesas parceladas e cobranças por unidade</h2></div>' +
      '<div class="cardhead" style="margin-top:4px"><b>Fornecedores (despesas parceladas)</b>' + (editavel ? '<button class="linkbtn" id="pm-add-parc">＋ Parcela de fornecedor</button>' : '') + '</div>' +
      (parc.length ? '<div class="tablewrap"><table class="fu-num"><tbody>' + parc.map(i => '<tr><td>' + esc(i.descricao) + '</td><td class="amount">' + reais(i.valor_centavos) + '</td>' + (editavel ? '<td><button class="linkbtn" data-pm-ed="' + esc(i.id) + '">Editar</button> <button class="linkbtn" data-pm-del="' + esc(i.id) + '">Remover</button></td>' : '') + '</tr>').join('') +
        '<tr class="fu-tot"><td>Total</td><td class="amount">' + reais(parc.reduce((s, i) => s + Number(i.valor_centavos), 0)) + '</td>' + (editavel ? '<td></td>' : '') + '</tr></tbody></table></div>' : '<p class="rowmeta">Nenhuma.</p>') +
      '<div class="cardhead" style="margin-top:10px"><b>Cobrado de cada unidade (parcelas, compensações, descontos)</b>' + (editavel ? '<button class="linkbtn" id="pm-add-un">＋ Item por unidade</button>' : '') + '</div>' +
      (itensUn.length ? '<div class="tablewrap"><table class="fu-num"><tbody>' + itensUn.map(i => '<tr><td><b>' + esc(i.apto) + '</b></td><td>' + esc(TIPOS_UN[i.tipo] || i.tipo) + ': ' + esc(i.descricao) + '</td><td class="amount' + (Number(i.valor_centavos) < 0 ? ' positive' : '') + '">' + reais(i.valor_centavos) + '</td>' + (editavel ? '<td><button class="linkbtn" data-pm-delun="' + esc(i.id) + '">Remover</button></td>' : '') + '</tr>').join('') + '</tbody></table></div>' : '<p class="rowmeta">Nenhum item.</p>') +
      '<p id="pm-erro-itens" class="agerro" role="alert"></p></div>';

    // 5. resumo por unidade
    h += '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>5. Total por unidade</h2></div>' + tabelaUnidades(p) + '</div>';
    return h;
  }

  function tabelaUnidades(p, impressao) {
    const un = p.unidades || [], tot = k => un.reduce((s, u) => s + Number(u[k] || 0), 0);
    const temComp = un.some(u => Number(u.compensacao_centavos));
    const st = impressao ? ' style="border:1px solid #999;padding:4px 6px;text-align:right"' : ' class="amount"', s0 = impressao ? ' style="border:1px solid #999;padding:4px 6px"' : '';
    const tab = impressao ? '<table style="border-collapse:collapse;width:100%;font-size:11px">' : '<div class="tablewrap"><table class="fu-num">';
    return tab + '<thead><tr><th' + s0 + '>Apto</th><th' + st + '>Taxa</th><th' + st + '>Fundo de obras</th><th' + st + '>Água</th><th' + st + '>Gás</th><th' + st + '>Parcelas</th>' + (temComp ? '<th' + st + '>Compens.</th>' : '') + '<th' + st + '>Total</th></tr></thead><tbody>' +
      un.map(u => '<tr><td' + s0 + '><b>' + esc(u.identificacao) + '</b></td><td' + st + '>' + reais(u.taxa_centavos) + '</td><td' + st + '>' + reais(u.fundo_centavos) + '</td><td' + st + '>' + reais(u.agua_centavos) + '</td><td' + st + '>' + reais(u.gas_centavos) + '</td><td' + st + '>' + reais(u.parceladas_centavos) + '</td>' +
        (temComp ? '<td' + st + '>' + reais(u.compensacao_centavos) + '</td>' : '') + '<td' + st + '><b>' + reais(u.total_centavos) + '</b></td></tr>').join('') +
      '<tr' + (impressao ? '' : ' class="fu-tot"') + '><td' + s0 + '><b>Total</b></td><td' + st + '>' + reais(tot('taxa_centavos')) + '</td><td' + st + '>' + reais(tot('fundo_centavos')) + '</td><td' + st + '>' + reais(tot('agua_centavos')) + '</td><td' + st + '>' + reais(tot('gas_centavos')) + '</td><td' + st + '>' + reais(tot('parceladas_centavos')) + '</td>' +
      (temComp ? '<td' + st + '>' + reais(tot('compensacao_centavos')) + '</td>' : '') + '<td' + st + '><b>' + reais(tot('total_centavos')) + '</b></td></tr></tbody></table>' + (impressao ? '' : '</div>');
  }

  function situacaoHtml(p) {
    let t = '';
    if (p.status === 'aprovada') t = 'Aprovada em ' + fmtData(p.aprovada_em) + (p.aprovacao_forma === 'app' ? ' pelo app (' + esc(p.aprovada_por || '') + ')' : ' · registrada por ' + esc(p.aprovada_por || 'síndico')) + (p.aprovacao_obs ? ': “' + esc(p.aprovacao_obs) + '”' : '') + '.';
    else if (p.status === 'enviada') t = 'Enviada ao conselho em ' + fmtData(p.enviada_em) + '. Aguardando aprovação.';
    else if (p.status === 'ajuste') t = 'O conselho pediu ajuste. Corrija e envie de novo.';
    else t = role === 'sindico' ? 'Confira os valores e envie ao conselho.' : 'O síndico ainda está preparando esta previsão.';
    const man = (p.aprovacoes || []).map(a => '<li>' + fmtData(a.em) + ' · <b>' + esc(a.nome) + '</b>: ' + (a.decisao === 'aprovada' ? 'aprovou' : 'pediu ajuste') + (a.comentario ? ' — “' + esc(a.comentario) + '”' : '') + '</li>').join('');
    return '<p style="margin:0">' + t + '</p>' + (man ? '<ul class="smallnote" style="margin:6px 0 0;padding-left:18px">' + man + '</ul>' : '') +
      '<p style="margin:8px 0 0"><b>Total a cobrar: ' + reais((p.unidades || []).reduce((s, u) => s + Number(u.total_centavos), 0)) + '</b> · taxa ' + reais(p.taxa_centavos) + ' + fundo ' + reais(p.fundo_centavos) + ' por unidade, mais água, gás e parcelas.</p>';
  }

  function acoesHtml(p, adm, liberado) {
    const b = [];
    b.push('<button class="btn secondary" id="pm-pdf">Baixar PDF</button>');
    if (adm && !liberado) {
      b.push('<button class="btn secondary" id="pm-wa">Enviar ao conselho (PDF + WhatsApp)</button>');
      if (p.status === 'rascunho' || p.status === 'ajuste') b.push('<button class="btn secondary" id="pm-enviar">Enviar ao conselho pelo app</button>');
      if (p.status !== 'aprovada') b.push('<button class="btn secondary" id="pm-aprov-fora">Conselho aprovou (WhatsApp)</button>');
      if (p.ciclo_status === 'gerado' && p.cobranca_desatualizada) b.unshift('<button class="btn" id="pm-atualizar">Atualizar cobrança</button>');
      else if (p.status === 'aprovada' && (!p.ciclo_status || p.ciclo_status === 'gerado')) b.push('<button class="btn" id="pm-gerar">' + (p.ciclo_status ? 'Gerar a cobrança de novo' : 'Gerar a cobrança') + '</button>');
    }
    if (role === 'conselho' && (p.status === 'enviada' || p.status === 'ajuste')) {
      b.push('<button class="btn" id="pm-aprovar">Aprovar</button><button class="btn secondary" id="pm-ajuste">Pedir ajuste</button>');
    }
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' + b.join('') + '</div><p id="pm-erro-acao" class="agerro" role="alert"></p>';
  }

  // Mensagem para o conselho, formatada para o WhatsApp (*negrito* e bloco ``` alinhado)
  function textoConselho(p, comPdf) {
    const un = p.unidades || [], tot = un.reduce((s, u) => s + Number(u.total_centavos), 0), a = p.agua || {}, g = p.gas || {};
    const r = c => reais(c).replace(/ /g, ' ');
    const largura = Math.max(...un.map(u => r(u.total_centavos).length), r(tot).length);
    const linha = (rot, val) => (rot + ' ').padEnd(11, '.') + ' ' + val.padStart(largura);
    return '*EDIFÍCIO VALENÇA*\n*Previsão orçamentária — ' + nomeMes(p.competencia) + '*\n\n' +
      '📋 *Despesas gerais:* ' + r(p.despesas_gerais_centavos) + '\n' +
      '      Taxa por unidade: *' + r(p.taxa_centavos) + '* (÷ ' + p.n_unidades + ')\n' +
      '🏗️ *Fundo de obras:* ' + r(p.fundo_centavos) + ' por unidade\n' +
      '💧 *Água (COPASA):* ' + (a.fatura_centavos ? r(a.fatura_centavos) : '—') + (a.competencia ? ' — consumo de ' + nomeMes(String(a.competencia).slice(0, 7)).toLowerCase() : '') + '\n' +
      '🔥 *Gás:* ' + (g.conta_centavos != null ? r(g.conta_centavos) : '—') + ' — ' + m3(g.consumo_m3) + ' m³\n' +
      '📅 *Vencimento:* ' + fmtData(p.vencimento_cobranca) + '\n\n' +
      '*Valor por unidade*\n```\n' + un.map(u => linha('Apto ' + u.identificacao, r(u.total_centavos))).join('\n') + '\n' + '-'.repeat(12 + largura) + '\n' + linha('Total', r(tot)) + '\n```\n\n' +
      (comPdf ? 'Detalhes no PDF em anexo.\n' : '') + 'Para aprovar pelo app: ' + urlApp();
  }

  /* ---------------- PDF da previsão (jsPDF, carregado só quando usado) ---------------- */
  let pdfLib = null;
  function carregarPdfLib() {
    if (window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) return Promise.resolve();
    if (pdfLib) return pdfLib;
    const s = src => new Promise((ok, falha) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => falha(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet e tente de novo.')); document.head.appendChild(e); });
    pdfLib = s('./vendor/jspdf.umd.min.js').then(() => s('./vendor/jspdf.plugin.autotable.min.js')).catch(e => { pdfLib = null; throw e; });
    return pdfLib;
  }
  async function gerarPdf(CB) {
    await carregarPdfLib();
    if (window.PdfFonte) window.PdfFonte();
    const p = CB.pm, a = p.agua || {}, g = p.gas || {}, un = p.unidades || [];
    const gerais = CB.pmItens.filter(i => i.secao === 'geral'), parc = CB.pmItens.filter(i => i.secao === 'parcelado');
    const r = c => reais(c).replace(/ /g, ' ');
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    if (window.PdfFonte) window.PdfFonte(doc);
    const W = doc.internal.pageSize.getWidth(), M = 14, COR = [31, 95, 91], CLARO = [234, 243, 242];
    // cabeçalho
    doc.setFillColor(...COR); doc.rect(0, 0, W, 30, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('Edifício Valença', M, 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5); doc.text('Previsão orçamentária — ' + nomeMes(CB.mes), M, 21);
    const st = (STATUS[p.status] || STATUS.rascunho)[0];
    doc.setFontSize(9); doc.text('Situação: ' + st + (p.aprovacao_obs ? ' — ' + p.aprovacao_obs : ''), W - M, 21, { align: 'right' });
    // quadros de resumo
    const tot = un.reduce((s, u) => s + Number(u.total_centavos), 0);
    const cards = [['Taxa por unidade', r(p.taxa_centavos)], ['Fundo de obras', r(p.fundo_centavos)], ['Vencimento', fmtData(p.vencimento_cobranca)], ['Total a cobrar', r(tot)]];
    const cw = (W - 2 * M - 3 * 4) / 4; let y = 37;
    cards.forEach((c, k) => { const x = M + k * (cw + 4); doc.setFillColor(...CLARO); doc.roundedRect(x, y, cw, 17, 2, 2, 'F');
      doc.setTextColor(90); doc.setFontSize(8); doc.text(c[0].toUpperCase(), x + 3, y + 6);
      doc.setTextColor(...COR); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.text(c[1], x + 3, y + 13.5); doc.setFont('helvetica', 'normal'); });
    y += 24;
    const tit = (t, yy) => { doc.setTextColor(...COR); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.text(t, M, yy); doc.setFont('helvetica', 'normal'); return yy + 2.5; };
    const base = { theme: 'grid', margin: { left: M, right: M }, styles: { fontSize: 9, cellPadding: 1.8, lineColor: [215, 222, 221], lineWidth: 0.2, textColor: 40 },
      headStyles: { fillColor: COR, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [247, 250, 250] }, footStyles: { fillColor: CLARO, textColor: [20, 60, 58], fontStyle: 'bold' } };
    const fim = () => doc.lastAutoTable.finalY + 8;
    // cabeçalho e totais seguem o alinhamento da coluna (valores à direita)
    const tabela = o => { const cs = o.columnStyles || {}, extra = o.didParseCell;
      doc.autoTable(Object.assign({}, base, o, { didParseCell: d => { const c = cs[d.column.index]; if (d.section !== 'body' && c && c.halign) d.cell.styles.halign = c.halign; if (extra) extra(d); } })); };
    // 1. despesas gerais
    y = tit('1. Despesas gerais', y);
    tabela({ startY: y, head: [['Descrição', 'Competência', 'Vencimento', 'Valor']],
      body: gerais.map(i => [i.descricao, i.referencia || '', fmtData(i.vencimento), r(i.valor_centavos)]),
      foot: [['Total das despesas gerais', '', '', r(p.despesas_gerais_centavos)], ['Taxa condominial por unidade (÷ ' + p.n_unidades + ')', '', '', r(p.taxa_centavos)]],
      columnStyles: { 3: { halign: 'right', cellWidth: 30 }, 1: { cellWidth: 28 }, 2: { cellWidth: 26 } } });
    y = fim();
    // 2. água e gás
    y = tit('2. Água e gás', y);
    tabela({ startY: y, head: [['Item', 'Detalhe', 'Valor']],
      body: [['Água (COPASA)', (a.competencia ? 'Consumo de ' + nomeMes(String(a.competencia).slice(0, 7)).toLowerCase() : '') + (a.vencimento ? ' · vence ' + fmtData(a.vencimento) : ''), a.fatura_centavos ? r(a.fatura_centavos) : '—'],
             ['Gás', m3(g.consumo_m3) + ' m3' + (g.preco_m3 ? ' · R$ ' + String(g.preco_m3).replace('.', ',') + '/m3' : '') + ' · cada unidade paga o seu consumo', g.conta_centavos != null ? r(g.conta_centavos) : '—']],
      columnStyles: { 0: { cellWidth: 32 }, 2: { halign: 'right', cellWidth: 30 } } });
    y = fim();
    tabela({ startY: y, head: [['Apto', 'Leitura anterior', 'Leitura atual', 'Consumo (m3)', 'Gás']],
      body: un.map(u => [u.identificacao, m3(u.leitura_anterior), m3(u.leitura_atual), m3(u.consumo_m3), r(u.gas_centavos)]),
      foot: [['Total', '', '', m3(g.consumo_m3), r(un.reduce((s, u) => s + Number(u.gas_centavos), 0))]],
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', cellWidth: 30 } } });
    y = fim();
    // 3. parceladas
    if (parc.length) {
      y = tit('3. Despesas parceladas (fornecedores)', y);
      tabela({ startY: y, head: [['Fornecedor', 'Valor do mês']], body: parc.map(i => [i.descricao, r(i.valor_centavos)]),
        foot: [['Total', r(parc.reduce((s, i) => s + Number(i.valor_centavos), 0))]], columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });
      y = fim();
    }
    // 4. total por unidade
    const temComp = un.some(u => Number(u.compensacao_centavos));
    const soma = k => r(un.reduce((s, u) => s + Number(u[k] || 0), 0));
    y = tit((parc.length ? '4' : '3') + '. Valor por unidade', y);
    tabela({ startY: y, head: [['Apto', 'Taxa', 'Fundo', 'Água', 'Gás', 'Parcelas'].concat(temComp ? ['Compens.'] : []).concat(['Total'])],
      body: un.map(u => [u.identificacao, r(u.taxa_centavos), r(u.fundo_centavos), r(u.agua_centavos), r(u.gas_centavos), r(u.parceladas_centavos)].concat(temComp ? [r(u.compensacao_centavos)] : []).concat([r(u.total_centavos)])),
      foot: [['Total', soma('taxa_centavos'), soma('fundo_centavos'), soma('agua_centavos'), soma('gas_centavos'), soma('parceladas_centavos')].concat(temComp ? [soma('compensacao_centavos')] : []).concat([r(tot)])],
      styles: Object.assign({}, base.styles, { halign: 'right' }), columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
      didParseCell: d => { if (d.section === 'body' && d.column.index === d.table.columns.length - 1) d.cell.styles.fontStyle = 'bold'; } });
    // rodapé
    const n = doc.getNumberOfPages(), hoje = new Date().toLocaleDateString('pt-BR');
    for (let k = 1; k <= n; k++) { doc.setPage(k); doc.setFontSize(8); doc.setTextColor(130);
      doc.text('Gerado em ' + hoje + ' pelo app do condomínio', M, doc.internal.pageSize.getHeight() - 8);
      doc.text('Página ' + k + ' de ' + n, W - M, doc.internal.pageSize.getHeight() - 8, { align: 'right' }); }
    return doc.output('blob');
  }
  const nomePdf = CB => 'Previsao_' + nomeMes(CB.mes).replace('/', '_').normalize('NFD').replace(/[̀-ͯ]/g, '') + '_Edificio_Valenca.pdf';
  function baixar(blob, nome) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  // o celular compartilha o PDF com o texto (o usuário escolhe o WhatsApp); sem isso, baixa o PDF e abre o WhatsApp com o texto
  const podeCompartilharArquivo = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } };
  async function enviarConselho(CB, jan) {
    const blob = await gerarPdf(CB), nome = nomePdf(CB), texto = textoConselho(CB.pm, true);
    let arq = null; try { arq = new File([blob], nome, { type: 'application/pdf' }); } catch (e) { /* navegador antigo */ }
    if (arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
      try { await navigator.share({ files: [arq], text: texto, title: 'Previsão ' + nomeMes(CB.mes) }); return 'compartilhado'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
    }
    baixar(blob, nome);
    if (jan && !jan.closed) jan.location.href = wa(texto); else window.open(wa(texto), '_blank');
    return 'baixado';
  }

  /* ---------------- formulários ---------------- */
  function formItem(CB, recarregar, item, secao) {
    const i = item || {}, sec = i.secao || secao, geral = sec === 'geral';
    const opts = window.CATFIN && CATFIN.opcoes ? CATFIN.opcoes('despesa', i.categoria || (geral ? '' : 'Obras'), true) : '';
    H().modal('<div class="cardhead"><h2>' + (item ? 'Editar' : 'Nova') + (geral ? ' despesa geral' : ' parcela de fornecedor') + '</h2><button class="linkbtn" id="pm-x">Fechar ×</button></div><form id="pm-fi" class="formgrid">' +
      '<label class="full">Descrição<input class="field" id="pm-i-d" maxlength="120" value="' + esc(i.descricao || '') + '" placeholder="' + (geral ? 'Ex.: Conservadora - Ideal Service' : 'Ex.: Fornecedor — serviço (parcela 2/6)') + '" required></label>' +
      '<label>Categoria' + (opts ? '<select class="field" id="pm-i-c">' + opts + '</select>' : '<input class="field" id="pm-i-c" value="' + esc(i.categoria || '') + '">') + '</label>' +
      '<label>Valor (R$)<input class="field" id="pm-i-v" inputmode="decimal" value="' + (i.valor_centavos ? campo(i.valor_centavos) : '') + '" required></label>' +
      (geral ? '<label>Competência<select class="field" id="pm-i-r"><option value="">—</option>' + MESES.map(m => '<option' + (m === i.referencia ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></label>' +
        '<label>Vencimento<input class="field" type="date" id="pm-i-venc" value="' + esc(i.vencimento || '') + '"></label>' : '') +
      '<p id="pm-erro-item" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="pm-i-ok">Salvar</button></div></form>');
    $('pm-x').onclick = H().fechar;
    $('pm-fi').onsubmit = ev => { ev.preventDefault(); executa($('pm-i-ok'), 'pm-erro-item', async () => {
      const v = window.parseCentavos($('pm-i-v').value); if (!v || v <= 0) throw new Error('Informe um valor maior que zero, por exemplo 1.094,52.');
      if (!$('pm-i-c').value) throw new Error('Escolha a categoria.');
      await rpc('salvar_item_previsao', { p_id: i.id || null, p_competencia: CB.mes + '-01', p_tipo: 'despesa', p_categoria: $('pm-i-c').value, p_descricao: $('pm-i-d').value.trim(),
        p_referencia: geral ? ($('pm-i-r').value || null) : null, p_vencimento: geral ? ($('pm-i-venc').value || null) : null, p_valor_centavos: v, p_secao: sec });
      H().fechar(); recarregar(); }); };
  }
  function formItemUnidade(CB, recarregar) {
    H().modal('<div class="cardhead"><h2>Item por unidade</h2><button class="linkbtn" id="pm-x">Fechar ×</button></div><form id="pm-fu" class="formgrid">' +
      '<label>Unidade<select class="field" id="pm-u-u">' + (CB.pm.unidades || []).map(u => '<option value="' + esc(u.unidade_id) + '">' + esc(u.identificacao) + '</option>').join('') + '</select></label>' +
      '<label>Tipo<select class="field" id="pm-u-t">' + Object.keys(TIPOS_UN).map(k => '<option value="' + k + '">' + TIPOS_UN[k] + '</option>').join('') + '</select></label>' +
      '<label class="full">Descrição<input class="field" id="pm-u-d" maxlength="120" placeholder="Ex.: Parcelas da obra interna" required></label><label>Valor (R$)<input class="field" id="pm-u-v" inputmode="decimal" required></label>' +
      '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="pm-u-neg"> É desconto ou crédito (reduz a cobrança)</label><p id="pm-erro-un" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="pm-u-ok">Adicionar</button></div></form>');
    $('pm-x').onclick = H().fechar;
    $('pm-fu').onsubmit = ev => { ev.preventDefault(); executa($('pm-u-ok'), 'pm-erro-un', async () => {
      const v = window.parseCentavos($('pm-u-v').value); if (!v || v <= 0) throw new Error('Informe um valor maior que zero.');
      await rpc('salvar_item_unidade', { p_id: null, p_competencia: CB.mes + '-01', p_unidade_id: $('pm-u-u').value, p_tipo: $('pm-u-t').value, p_descricao: $('pm-u-d').value.trim(), p_valor_centavos: $('pm-u-neg').checked ? -v : v });
      H().fechar(); recarregar(); }); };
  }
  function formTexto(titulo, rotulo, dica, botao, minimo, fn) {
    H().modal('<div class="cardhead"><h2>' + esc(titulo) + '</h2><button class="linkbtn" id="pm-x">Fechar ×</button></div><form id="pm-ft" class="formgrid"><label class="full">' + esc(rotulo) + '<input class="field" id="pm-t" maxlength="300" placeholder="' + esc(dica) + '"' + (minimo ? ' required' : '') + '></label>' +
      '<p id="pm-erro-t" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="pm-t-ok">' + esc(botao) + '</button></div></form>');
    $('pm-x').onclick = H().fechar;
    $('pm-ft').onsubmit = ev => { ev.preventDefault(); executa($('pm-t-ok'), 'pm-erro-t', async () => { const t = $('pm-t').value.trim(); if (minimo && t.length < minimo) throw new Error('Escreva pelo menos ' + minimo + ' caracteres.'); await fn(t); H().fechar(); }); };
  }

  function bind(CB, recarregar) {
    if (!CB.pm) return;
    const comp = CB.mes + '-01', on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
    on('pm-preparar', () => executa($('pm-preparar'), 'pm-erro-prep', async () => { await rpc('preparar_previsao_mes', { p_competencia: comp }); recarregar(); }));
    on('pm-pdf', () => executa($('pm-pdf'), 'pm-erro-acao', async () => baixar(await gerarPdf(CB), nomePdf(CB))));
    on('pm-wa', () => {
      // a janela do WhatsApp é aberta já no toque (depois o navegador bloquearia), quando não dá para compartilhar o arquivo
      const jan = podeCompartilharArquivo() ? null : window.open('about:blank', '_blank');
      executa($('pm-wa'), 'pm-erro-acao', async () => {
      const r = await enviarConselho(CB, jan).catch(e => { if (jan && !jan.closed) jan.close(); throw e; });
      const e = $('pm-erro-acao'); if (e && r === 'baixado') { e.style.color = 'var(--muted,#555)'; e.textContent = 'PDF baixado e WhatsApp aberto com a mensagem: anexe o PDF na conversa do conselho.'; }
      });
    });
    on('pm-add-geral', () => formItem(CB, recarregar, null, 'geral'));
    on('pm-add-parc', () => formItem(CB, recarregar, null, 'parcelado'));
    on('pm-add-un', () => formItemUnidade(CB, recarregar));
    document.querySelectorAll('[data-pm-ed]').forEach(b => { b.onclick = () => formItem(CB, recarregar, CB.pmItens.find(i => i.id === b.dataset.pmEd)); });
    document.querySelectorAll('[data-pm-del]').forEach(b => { b.onclick = () => executa(b, 'pm-erro-itens', async () => { if (!confirm('Remover esta despesa da previsão?')) return; await rpc('excluir_item_previsao', { p_id: b.dataset.pmDel }); recarregar(); }); });
    document.querySelectorAll('[data-pm-delun]').forEach(b => { b.onclick = () => executa(b, 'pm-erro-itens', async () => { await rpc('excluir_item_unidade', { p_id: b.dataset.pmDelun }); recarregar(); }); });
    const fd = $('pm-fdados'); if (fd) fd.onsubmit = ev => { ev.preventDefault(); executa($('pm-dados-ok'), 'pm-erro-dados', async () => {
      const num = (id, nome, obrig) => { const s = $(id).value.trim(); if (!s) { if (obrig) throw new Error('Informe ' + nome + '.'); return null; } const v = window.parseCentavos(s); if (v === null || v < 0) throw new Error(nome[0].toUpperCase() + nome.slice(1) + ' inválido.'); return v; };
      const ac = $('pm-agua-comp').value;
      await rpc('salvar_previsao_mes', { p_competencia: comp, p_fundo_por_unidade_centavos: num('pm-fundo', 'o fundo de obras', false) || 0, p_agua_fatura_centavos: num('pm-agua', 'a fatura da COPASA', false) || null,
        p_agua_competencia: ac ? ac + '-01' : null, p_agua_vencimento: $('pm-agua-venc').value || null, p_gas_conta_centavos: num('pm-gas', 'a conta do gás', false), p_vencimento_cobranca: $('pm-venc').value || null });
      recarregar(); }); };
    on('pm-gas-ok', () => executa($('pm-gas-ok'), 'pm-erro-gas', async () => {
      const lst = (CB.pm.unidades || []).map(u => {
        const a = lerM3(document.querySelector('[data-pm-ant="' + u.unidade_id + '"]').value), t = lerM3(document.querySelector('[data-pm-atu="' + u.unidade_id + '"]').value);
        if (Number.isNaN(a) || Number.isNaN(t)) throw new Error('Leitura inválida no apto ' + u.identificacao + '. Use, por exemplo, 639,288.');
        if ((a === null) !== (t === null)) throw new Error('Preencha a leitura anterior e a atual do apto ' + u.identificacao + '.');
        if (a !== null && t < a) throw new Error('No apto ' + u.identificacao + ' a leitura atual está menor que a anterior.');
        return { unidade_id: u.unidade_id, anterior: a, atual: t };
      });
      await rpc('salvar_leituras_gas', { p_competencia: comp, p_leituras: lst }); recarregar(); }));
    on('pm-enviar', () => executa($('pm-enviar'), 'pm-erro-acao', async () => { await rpc('enviar_previsao_conselho', { p_competencia: comp }); recarregar(); }));
    on('pm-aprov-fora', () => formTexto('Aprovação do conselho', 'Como o conselho aprovou?', 'Ex.: Aprovado no grupo do WhatsApp em 05/12', 'Registrar aprovação', 5,
      async t => { await rpc('registrar_aprovacao_previsao', { p_competencia: comp, p_obs: t }); recarregar(); }));
    on('pm-gerar', () => executa($('pm-gerar'), 'pm-erro-acao', async () => { await rpc('gerar_cobranca_da_previsao', { p_competencia: comp }); recarregar(); }));
    on('pm-atualizar', () => executa($('pm-atualizar'), 'pm-erro-acao', async () => { await rpc('gerar_cobranca_da_previsao', { p_competencia: comp }); recarregar(); }));
    on('pm-aprovar', () => formTexto('Aprovar a previsão', 'Comentário (opcional)', 'Ex.: De acordo', 'Aprovar', 0,
      async t => { await rpc('manifestar_previsao', { p_competencia: comp, p_aprova: true, p_comentario: t || null }); recarregar(); }));
    on('pm-ajuste', () => formTexto('Pedir ajuste', 'O que precisa ser ajustado?', 'Ex.: Conferir a leitura do gás do 301', 'Enviar pedido', 5,
      async t => { await rpc('manifestar_previsao', { p_competencia: comp, p_aprova: false, p_comentario: t }); recarregar(); }));
  }

  /* ---------------- boletos e links (depois de liberada) ---------------- */
  function boletosHtml(CB) {
    if (role !== 'sindico' || !CB.ciclo || CB.ciclo.status !== 'liberado') return '';
    return '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>Boletos e envio aos moradores</h2></div>' +
      '<p style="margin:0 0 10px">Cobrança liberada. Emita os boletos no site da CAIXA, registre cada um e envie aos moradores na aba <b>Boletos</b>.</p>' +
      '<button class="btn" data-go="boletos">Abrir Boletos</button></div>';
  }
  function bindBoletos() { /* os boletos ficam na aba Boletos (boletos-ui.js) */ }

  /* boleto no app (morador e equipe) */
  async function abrirBoleto(caminho, msgEl) {
    const jan = window.open('about:blank', '_blank');
    const r = await APP.sb.storage.from('boletos').createSignedUrl(caminho, 120);
    if (r.error || !r.data) { if (jan && jan.close) jan.close(); if (msgEl) msgEl.textContent = 'Não foi possível abrir o boleto.'; return; }
    if (jan) { try { jan.opener = null; } catch (e) { /* ignora */ } jan.location.href = r.data.signedUrl; }
    else if (msgEl) msgEl.innerHTML = '<a href="' + esc(r.data.signedUrl) + '" target="_blank" rel="noopener">Abrir o boleto</a>';
  }

  window.PrevMes = { carregar, html, bind, boletosHtml, bindBoletos, abrirBoleto, textoConselho, gerarPdf, nomeMes };
})();
