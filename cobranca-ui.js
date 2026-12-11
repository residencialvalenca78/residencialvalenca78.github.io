/* V1.15 — Cobrança por unidade ligada ao Supabase (página "Cobrança mensal").
   V1.20: a preparação do mês é a previsão no modelo da planilha (previsao-mensal.js): aprovada pelo conselho, gera a cobrança;
   depois de liberada, boletos (linha digitável e PDF) e link por unidade para os moradores.
   Síndico: previsão do mês, gerar o rascunho, conferir, liberar, registrar pagamentos, ver quem deve.
   Conselho: consulta. Morador: vê só a cobrança da própria unidade, depois de liberada. Valores ocultos por padrão (morador e conselho). */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc, reais = c => H.reais(c), fmtData = H.fmtData, hoje = () => H.hojeBR();
  const TIPOS_PREV = { gas: 'Gás', parcelada: 'Parcela', compensacao: 'Compensação', desconto: 'Desconto', multa: 'Multa', juros: 'Juros', outro: 'Outro' };
  const TIPOS = Object.assign({ cota_condominial: 'Taxa condominial', fundo_obras: 'Fundo de obras', agua: 'Água', rateio: 'Rateio' }, TIPOS_PREV);
  const FORMAS = { boleto: 'Boleto', pix: 'PIX', transferencia: 'Transferência', dinheiro: 'Dinheiro', outro: 'Outro' };
  const CB = APP.cb = { visivel: null, uid: null, ociosoMs: 120000, timer: null, mes: hoje().slice(0, 7), ok: false, carregando: false, erro: '', seq: 0, aviso: '', unidades: [], ciclo: null, pm: null, pmItens: [], links: null, cobrancas: [], itens: [], pagamentos: [], validacao: [], abertos: [] };
  const equipe = () => role === 'sindico' || role === 'conselho';
  const vis = () => CB.visivel === null ? role === 'sindico' : CB.visivel;
  const campo = c => String(Math.floor(Number(c) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(Math.abs(Number(c)) % 100).padStart(2, '0');
  const competencia = () => CB.mes + '-01';

  /* ---------------- privacidade (igual ao Financeiro) ---------------- */
  function limpa() { CB.seq++; Object.assign(CB, { ok: false, carregando: false, erro: '', unidades: [], ciclo: null, pm: null, pmItens: [], links: null, cobrancas: [], itens: [], pagamentos: [], validacao: [], abertos: [], aviso: '' }); }
  function para() { if (CB.timer) { clearTimeout(CB.timer); CB.timer = null; } }
  function ocultar(redesenha) { CB.visivel = false; para(); limpa(); H.fechar(); if (redesenha && APP.on && page === 'cobranca') render(); }
  function mostrar() { CB.visivel = true; CB.ok = false; arma(); render(); }
  function arma() { para(); if (role !== 'sindico' && CB.visivel) CB.timer = setTimeout(() => ocultar(true), CB.ociosoMs); }
  function sessao() { const uid = APP.perfil && APP.perfil.user_id; if (CB.uid !== uid) { CB.uid = uid; CB.visivel = null; para(); limpa(); } }
  ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { if (CB.visivel && role !== 'sindico') arma(); }, true));
  document.addEventListener('visibilitychange', () => { if (document.hidden && APP.on && role !== 'sindico' && CB.visivel) ocultar(true); });
  window.addEventListener('pagehide', () => { if (role !== 'sindico') ocultar(false); });

  /* ---------------- carga ---------------- */
  const q = async c => { const r = await c; if (r.error) throw r.error; return r.data || []; };
  async function carregar() {
    if (!vis()) return;
    const seq = ++CB.seq; CB.carregando = true; CB.erro = '';
    try {
      const unidades = await q(APP.sb.from('unidades').select('id,identificacao,fracao_ideal,ativa').order('identificacao', { ascending: true }));
      let ciclo = null, validacao = [], abertos = [], cobrancas; const pmTmp = { mes: CB.mes, pm: null, pmItens: [] };
      if (equipe()) {
        ciclo = (await q(APP.sb.from('ciclos_cobranca').select('id,competencia,vencimento,status,total_centavos,liberado_em').eq('competencia', competencia())))[0] || null;
        if (window.PrevMes && (!ciclo || ciclo.status !== 'liberado')) await PrevMes.carregar(pmTmp);
        cobrancas = await q(APP.sb.from('cobrancas').select('id,unidade_id,competencia,vencimento,valor_total_centavos,status,pago_em,valor_pago_centavos,linha_digitavel,boleto_storage_path').eq('competencia', competencia()));
        if (role === 'sindico' && ciclo && ciclo.status === 'gerado') { const v = await APP.sb.rpc('validar_cobranca_mensal', { p_competencia: competencia() }); if (v.error) throw v.error; validacao = v.data || []; }
        const ab = await APP.sb.rpc('cobrancas_em_aberto'); if (ab.error) throw ab.error; abertos = ab.data || [];
      } else {
        cobrancas = await q(APP.sb.from('cobrancas').select('id,unidade_id,competencia,vencimento,valor_total_centavos,status,pago_em,valor_pago_centavos,linha_digitavel,boleto_storage_path').order('competencia', { ascending: false }));
      }
      const ids = cobrancas.map(c => c.id); let itens = [], pagamentos = [];
      for (let i = 0; i < ids.length; i += 50) {
        itens = itens.concat(await q(APP.sb.from('itens_cobranca').select('cobranca_id,tipo,descricao,valor_centavos').in('cobranca_id', ids.slice(i, i + 50))));
        pagamentos = pagamentos.concat((await q(APP.sb.from('cobranca_pagamentos').select('id,cobranca_id,data_pagamento,valor_centavos,forma,observacao,removido_em,extrato_linha_id').in('cobranca_id', ids.slice(i, i + 50)))).filter(p => !p.removido_em));
      }
      if (seq !== CB.seq) return;
      Object.assign(CB, { unidades, ciclo, pm: pmTmp.pm, pmItens: pmTmp.pmItens, links: null, cobrancas, itens, pagamentos, validacao, abertos, ok: true, carregando: false });
    } catch (e) { if (seq !== CB.seq) return; Object.assign(CB, { erro: H.msg(e), ok: true, carregando: false }); }
    if (page === 'cobranca') render();
  }
  const recarregar = () => { CB.ok = false; render(); };
  const nomeUn = id => (CB.unidades.find(u => u.id === id) || {}).identificacao || '—';
  const pagoDe = id => CB.pagamentos.filter(p => p.cobranca_id === id).reduce((s, p) => s + Number(p.valor_centavos), 0);
  function situacao(c) {
    const saldo = Number(c.valor_total_centavos) - pagoDe(c.id);
    if (c.status === 'paga' || saldo <= 0) return { t: 'Paga', cls: 'green', saldo: 0 };
    if (c.vencimento && String(c.vencimento).slice(0, 10) < hoje()) { const d = Math.round((new Date(hoje() + 'T00:00:00Z') - new Date(String(c.vencimento).slice(0, 10) + 'T00:00:00Z')) / 864e5); return { t: 'Atrasada (' + d + (d === 1 ? ' dia' : ' dias') + ')', cls: 'red', saldo }; }
    return { t: 'Em aberto', cls: 'amber', saldo };
  }
  const composicao = id => CB.itens.filter(i => i.cobranca_id === id).map(i => esc(i.descricao && !TIPOS[i.tipo] ? i.descricao : (TIPOS[i.tipo] || i.tipo)) + ' ' + reais(i.valor_centavos)).join(' · ');

  /* ---------------- telas ---------------- */
  function ocultoPage(titulo) {
    return head(titulo, 'Os valores estão ocultos por privacidade.') + '<div class="card"><div class="empty"><div style="font-size:30px">🔒</div>Os valores da cobrança estão ocultos.<br><br><button class="btn" id="cb-mostrar">Mostrar valores</button>' +
      (role === 'sindico' ? '' : '<p class="smallnote">Voltam a ficar ocultos ao sair desta tela, ao minimizar o aplicativo ou após 2 minutos sem uso.</p>') + '</div></div>';
  }
  const barra = () => '<div class="card" style="margin-bottom:18px"><div class="toolbar">' + (role === 'morador' ? '' : '<label style="font-size:13px;color:var(--muted)">Competência<input class="field" id="cb-mes" type="month" value="' + esc(CB.mes) + '"></label>') + '<button class="linkbtn" id="cb-ocultar">🔒 Ocultar valores</button></div></div>';
  const avisoHtml = () => CB.aviso ? '<div class="card" style="margin-bottom:18px"><p class="agerro" style="min-height:0;margin:0 0 8px" role="alert">⚠ ' + esc(CB.aviso) + '</p><button class="linkbtn" id="cb-aviso-x">Dispensar</button></div>' : '';

  function cobrancaDbPage() {
    sessao();
    const titulo = role === 'morador' ? 'Minha cobrança' : 'Cobrança mensal';
    if (!vis()) return ocultoPage(titulo) + (window.prestacoesPublicadasHtml ? prestacoesPublicadasHtml() : '');   // V1.30: a prestação de contas aparece mesmo com os valores da cobrança ocultos
    if (!CB.ok && !CB.carregando) carregar();
    const sub = role === 'sindico' ? 'Previsão do mês, aprovação do conselho, cobrança, boletos e pagamentos.' : role === 'conselho' ? 'Previsão do mês para aprovar, cobrança por unidade e quem está em aberto.' : 'Cobrança da sua unidade.';
    if (!CB.ok) return head(titulo, sub) + barra() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (CB.erro) return head(titulo, sub) + barra() + '<div class="card"><div class="empty">' + esc(CB.erro) + '<br><button class="linkbtn" id="cb-retry">Tentar de novo</button></div></div>';
    return head(titulo, sub) + avisoHtml() + barra() + (role === 'morador' ? moradorHtml() : equipeHtml()) + (window.prestacoesPublicadasHtml ? prestacoesPublicadasHtml() : '');
  }
  window.cobrancaDbPage = cobrancaDbPage;

  function moradorHtml() {
    if (!CB.cobrancas.length) return '<div class="card"><div class="empty">Ainda não há cobrança liberada para a sua unidade.</div></div>';
    return CB.cobrancas.map(c => {
      const s = situacao(c), pags = CB.pagamentos.filter(p => p.cobranca_id === c.id);
      return '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>Unidade ' + esc(nomeUn(c.unidade_id)) + ' · ' + esc(String(c.competencia).slice(5, 7) + '/' + String(c.competencia).slice(0, 4)) + '</h2><span class="pill ' + s.cls + '">' + esc(s.t) + '</span></div>' +
        '<p style="margin:0 0 8px"><b>' + reais(c.valor_total_centavos) + '</b> · vencimento ' + fmtData(String(c.vencimento).slice(0, 10)) + (s.saldo > 0 && s.saldo < Number(c.valor_total_centavos) ? ' · saldo ' + reais(s.saldo) : '') + '</p>' +
        '<div class="tablewrap"><table><tbody>' + CB.itens.filter(i => i.cobranca_id === c.id).map(i => '<tr><td>' + esc(TIPOS[i.tipo] === i.descricao || !i.descricao ? (TIPOS[i.tipo] || i.tipo) : i.descricao) + '</td><td class="amount ' + (Number(i.valor_centavos) < 0 ? 'positive' : '') + '">' + reais(i.valor_centavos) + '</td></tr>').join('') + '</tbody></table></div>' +
        (s.saldo > 0 && (c.linha_digitavel || c.boleto_storage_path) ? '<div style="margin-top:10px">' + (c.linha_digitavel ? '<p class="smallnote" style="margin:0 0 6px">Linha digitável:</p><p style="margin:0 0 8px;font-family:monospace;word-break:break-all">' + esc(c.linha_digitavel) + '</p><button class="linkbtn" data-cb-copiar="' + esc(c.linha_digitavel) + '">Copiar linha digitável</button> ' : '') +
          (c.boleto_storage_path ? '<button class="btn secondary" data-cb-boleto="' + esc(c.boleto_storage_path) + '">Abrir o boleto</button>' : '') + '<p class="agerro" id="cb-bol-' + esc(c.id) + '" style="min-height:0"></p></div>' : '') +
        (pags.length ? '<p class="smallnote">Pagamentos: ' + pags.map(p => fmtData(String(p.data_pagamento).slice(0, 10)) + ' ' + reais(p.valor_centavos) + ' (' + esc(FORMAS[p.forma] || p.forma) + ')').join('; ') + '</p>' : '') + '</div>';
    }).join('');
  }

  function equipeHtml() {
    const c = CB.ciclo, adm = role === 'sindico';
    let corpo = '';
    const pm = window.PrevMes && (!c || c.status !== 'liberado') ? PrevMes.html(CB) : '';
    if (!c) {
      corpo = pm || '<div class="card"><div class="empty">A cobrança desta competência ainda não foi gerada.</div></div>';
    } else {
      const total = CB.cobrancas.reduce((s, x) => s + Number(x.valor_total_centavos), 0), pago = CB.cobrancas.reduce((s, x) => s + Math.min(pagoDe(x.id), Number(x.valor_total_centavos)), 0);
      corpo = '<div class="grid stats">' + cardStat('Situação', c.status === 'liberado' ? 'Liberada' : 'Rascunho', 'Vencimento ' + fmtData(String(c.vencimento).slice(0, 10))) + cardStat('Total cobrado', reais(total), CB.cobrancas.length + ' unidades') +
        (c.status === 'liberado' ? cardStat('Recebido', reais(pago), 'Baixas registradas', 'positive') + cardStat('Em aberto', reais(total - pago), 'A receber', total - pago > 0 ? 'negative' : '') : '') + '</div>' + (c.status === 'liberado' ? (window.PrevMes ? PrevMes.boletosHtml(CB) : '') : pm) + conferencia() + tabelaCobrancas(c, adm);
    }
    return corpo + quemDeve();
  }

  function conferencia() {
    if (!CB.validacao.length) return CB.ciclo && CB.ciclo.status === 'gerado' && role === 'sindico' ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ Conferência sem avisos. Confira os valores abaixo e libere.</p></div>' : '';
    return '<div class="card" style="margin-bottom:12px"><div class="cardhead"><h2>Conferência</h2></div>' + CB.validacao.map(v => '<p class="' + (v.nivel === 'erro' ? 'agerro' : 'smallnote') + '" style="min-height:0;margin:0 0 6px">' + (v.nivel === 'erro' ? '✖ ' : '⚠ ') + esc(v.mensagem) + '</p>').join('') + '</div>';
  }

  function tabelaCobrancas(c, adm) {
    const lib = c.status === 'liberado', lista = CB.cobrancas.slice().sort((a, b) => nomeUn(a.unidade_id).localeCompare(nomeUn(b.unidade_id), 'pt-BR', { numeric: true }));
    const temErro = CB.validacao.some(v => v.nivel === 'erro');
    const pmDesat = !!(CB.pm && CB.pm.cobranca_desatualizada), pmBloq = !!(CB.pm && CB.pm.existe && (pmDesat || CB.pm.status !== 'aprovada'));
    return '<div class="card" style="margin-bottom:12px"><div class="tablewrap"><table><thead><tr><th>Unidade</th><th>Composição</th><th class="amount">Total</th>' + (lib ? '<th class="amount">Pago</th><th>Situação</th>' : '') + (adm && lib ? '<th>Ação</th>' : '') + '</tr></thead><tbody>' +
      lista.map(x => { const s = situacao(x), pg = pagoDe(x.id), npg = CB.pagamentos.filter(p => p.cobranca_id === x.id).length;
        return '<tr><td><b>' + esc(nomeUn(x.unidade_id)) + '</b></td><td class="rowmeta">' + composicao(x.id) + '</td><td class="amount">' + reais(x.valor_total_centavos) + '</td>' +
          (lib ? '<td class="amount positive">' + reais(pg) + '</td><td><span class="pill ' + s.cls + '">' + esc(s.t) + '</span></td>' : '') +
          (adm && lib ? '<td>' + (s.saldo > 0 ? '<button class="linkbtn" data-cb-pagar="' + esc(x.id) + '">Registrar pagamento</button> ' : '') + (npg ? '<button class="linkbtn" data-cb-pags="' + esc(x.id) + '">Pagamentos (' + npg + ')</button>' : '') + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' +
      (adm ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' + (c.status === 'gerado' ? (pmDesat ? '<button class="btn" id="cb-atualizar">Atualizar cobrança</button>' : '') + '<button class="btn' + (pmDesat ? ' secondary' : '') + '" id="cb-liberar"' + (temErro || pmBloq ? ' disabled' : '') + '>Liberar cobrança</button>' : '<button class="btn secondary" id="cb-reabrir">Reabrir para correção</button>') + '</div>' +
        (c.status === 'gerado' && pmBloq ? '<p class="smallnote" style="margin:6px 0 0">' + (pmDesat ? 'Para liberar, atualize a cobrança com a previsão de agora.' : 'Para liberar, a previsão do mês precisa estar aprovada pelo conselho.') + '</p>' : '') + '<p id="cb-erro-acao" class="agerro" role="alert"></p>' : '') + '</div>';
  }

  function quemDeve() {
    const a = CB.abertos; if (!a.length && !(CB.ciclo)) return '';
    return '<div class="card"><div class="cardhead"><h2>Quem está em aberto</h2></div>' + (a.length ? '<div class="tablewrap"><table><thead><tr><th>Unidade</th><th>Competência</th><th>Vencimento</th><th class="amount">Saldo</th><th>Atraso</th></tr></thead><tbody>' +
      a.map(x => '<tr><td><b>' + esc(x.unidade) + '</b></td><td>' + esc(String(x.competencia).slice(5, 7) + '/' + String(x.competencia).slice(0, 4)) + '</td><td>' + fmtData(String(x.vencimento).slice(0, 10)) + '</td><td class="amount negative">' + reais(x.saldo_centavos) + '</td><td>' + (Number(x.dias_atraso) > 0 ? '<span class="pill red">' + Number(x.dias_atraso) + ' dia(s)</span>' : '<span class="pill amber">no prazo</span>') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Nenhuma cobrança em aberto. 🎉</div>') + '</div>';
  }

  /* ---------------- ações ---------------- */
  const erroEm = (id, m) => { const e = $(id); if (e) e.textContent = m; };
  const executa = (btn, id, fn) => H.ocupado(btn, async () => { try { await fn(); } catch (e) { erroEm(id, H.msg(e)); } });
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }

  function bindAcoes() {
    const atu = $('cb-atualizar'); if (atu) atu.onclick = () => executa(atu, 'cb-erro-acao', async () => { await rpc('gerar_cobranca_da_previsao', { p_competencia: competencia() }); recarregar(); });
    const lib = $('cb-liberar'); if (lib) lib.onclick = () => executa(lib, 'cb-erro-acao', async () => { await rpc('liberar_cobranca_mensal', { p_competencia: competencia() }); recarregar(); });
    const reab = $('cb-reabrir'); if (reab) reab.onclick = () => executa(reab, 'cb-erro-acao', async () => { await rpc('reabrir_cobranca_mensal', { p_competencia: competencia() }); recarregar(); });
    document.querySelectorAll('[data-cb-copiar]').forEach(b => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.cbCopiar); b.textContent = 'Copiada ✓'; } catch (e) { prompt('Copie a linha digitável:', b.dataset.cbCopiar); } }; });
    document.querySelectorAll('[data-cb-boleto]').forEach(b => { b.onclick = () => { const c = CB.cobrancas.find(x => x.boleto_storage_path === b.dataset.cbBoleto); window.PrevMes.abrirBoleto(b.dataset.cbBoleto, c && $('cb-bol-' + c.id)); }; });
    document.querySelectorAll('[data-cb-pagar]').forEach(b => { b.onclick = () => formPagamento(b.dataset.cbPagar); });
    document.querySelectorAll('[data-cb-pags]').forEach(b => { b.onclick = () => modalPagamentos(b.dataset.cbPags); });
  }
  async function formPagamento(id) {
    const c = CB.cobrancas.find(x => x.id === id); if (!c) return; const s = situacao(c);
    let creditos = [];
    try {
      const ini = new Date(hoje() + 'T00:00:00Z'); ini.setUTCDate(ini.getUTCDate() - 120);
      const lin = await q(APP.sb.from('extrato_linhas').select('id,data_mov,valor_centavos,memo,status').gte('data_mov', ini.toISOString().slice(0, 10)));
      const ocup = await q(APP.sb.from('cobranca_pagamentos').select('extrato_linha_id,valor_centavos,removido_em').in('extrato_linha_id', lin.map(l => l.id).slice(0, 200)));
      creditos = lin.filter(l => Number(l.valor_centavos) > 0 && l.status !== 'ignorada').map(l => ({ l, livre: Number(l.valor_centavos) - ocup.filter(o => o.extrato_linha_id === l.id && !o.removido_em).reduce((a, o) => a + Number(o.valor_centavos), 0) })).filter(x => x.livre > 0);
    } catch (e) { creditos = []; }
    H.modal('<div class="cardhead"><h2>Registrar pagamento</h2><button class="linkbtn" id="cb-x">Fechar ×</button></div><p class="smallnote" style="margin-top:0">Unidade <b>' + esc(nomeUn(c.unidade_id)) + '</b> · total ' + reais(c.valor_total_centavos) + ' · saldo ' + reais(s.saldo) + '. O pagamento não cria lançamento: a receita já entra no livro-caixa pelo extrato.</p>' +
      '<form id="cb-fp" class="formgrid"><label>Data do pagamento<input class="field" type="date" id="cb-pd" value="' + hoje() + '" max="' + hoje() + '" required></label><label>Valor (R$)<input class="field" id="cb-pv" inputmode="decimal" value="' + campo(s.saldo) + '" required></label>' +
      '<label>Forma<select class="field" id="cb-pf">' + Object.keys(FORMAS).map(k => '<option value="' + k + '">' + FORMAS[k] + '</option>').join('') + '</select></label>' +
      '<label>Crédito do extrato (opcional)<select class="field" id="cb-pl"><option value="">Nenhum</option>' + creditos.map(x => '<option value="' + esc(x.l.id) + '" data-livre="' + x.livre + '">' + fmtData(String(x.l.data_mov).slice(0, 10)) + ' · ' + esc(x.l.memo) + ' · livre ' + reais(x.livre) + '</option>').join('') + '</select></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cb-po" maxlength="300"></label><p id="cb-erro-pag" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cb-p-ok">Registrar pagamento</button></div></form>');
    $('cb-x').onclick = H.fechar;
    $('cb-pl').onchange = () => { const o = $('cb-pl').selectedOptions[0]; if (o && o.dataset.livre) $('cb-pv').value = campo(Math.min(s.saldo, Number(o.dataset.livre))); };
    $('cb-fp').onsubmit = ev => { ev.preventDefault(); executa($('cb-p-ok'), 'cb-erro-pag', async () => {
      const v = window.parseCentavos($('cb-pv').value); if (!v || v <= 0) throw new Error('Informe um valor maior que zero.');
      await rpc('registrar_pagamento_cobranca', { p_cobranca_id: id, p_data: $('cb-pd').value, p_valor_centavos: v, p_forma: $('cb-pf').value, p_extrato_linha_id: $('cb-pl').value || null, p_observacao: $('cb-po').value.trim() || null });
      H.fechar(); recarregar(); }); };
  }
  function modalPagamentos(id) {
    const c = CB.cobrancas.find(x => x.id === id); if (!c) return; const lista = CB.pagamentos.filter(p => p.cobranca_id === id).sort((a, b) => String(a.data_pagamento).localeCompare(String(b.data_pagamento)));
    H.modal('<div class="cardhead"><h2>Pagamentos</h2><button class="linkbtn" id="cb-x">Fechar ×</button></div><p class="smallnote" style="margin-top:0">Unidade <b>' + esc(nomeUn(c.unidade_id)) + '</b> · total ' + reais(c.valor_total_centavos) + '</p>' +
      '<div class="tablewrap"><table><tbody>' + lista.map(p => '<tr><td>' + fmtData(String(p.data_pagamento).slice(0, 10)) + '</td><td>' + esc(FORMAS[p.forma] || p.forma) + (p.observacao ? '<div class="rowmeta">' + esc(p.observacao) + '</div>' : '') + '</td><td class="amount positive">' + reais(p.valor_centavos) + '</td><td>' + (role === 'sindico' ? '<button class="linkbtn" data-cb-rem="' + esc(p.id) + '">Remover</button>' : '') + '</td></tr>').join('') + '</tbody></table></div><div id="cb-rem-area"></div>');
    $('cb-x').onclick = H.fechar;
    document.querySelectorAll('[data-cb-rem]').forEach(b => { b.onclick = () => {
      $('cb-rem-area').innerHTML = '<form id="cb-fr" class="formgrid" style="margin-top:10px"><label class="full">Motivo da remoção (5 a 200 caracteres)<input class="field" id="cb-rm" maxlength="200" required></label><p id="cb-erro-rem" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cb-r-ok">Remover pagamento</button></div></form>';
      $('cb-fr').onsubmit = ev => { ev.preventDefault(); executa($('cb-r-ok'), 'cb-erro-rem', async () => { const m = $('cb-rm').value.trim(); if (m.length < 5) throw new Error('Informe o motivo com pelo menos 5 caracteres.'); await rpc('remover_pagamento_cobranca', { p_pagamento_id: b.dataset.cbRem, p_motivo: m }); H.fechar(); recarregar(); }); };
    }; });
  }

  function bind() {
    const mo = $('cb-mostrar'); if (mo) mo.onclick = mostrar;
    const oc = $('cb-ocultar'); if (oc) oc.onclick = () => ocultar(true);
    const rt = $('cb-retry'); if (rt) rt.onclick = recarregar;
    const ax = $('cb-aviso-x'); if (ax) ax.onclick = () => { CB.aviso = ''; render(); };
    const mes = $('cb-mes'); if (mes) mes.onchange = () => { if (!/^\d{4}-\d{2}$/.test(mes.value)) return; CB.mes = mes.value; recarregar(); };
    bindAcoes();
    if (window.PrevMes && role !== 'morador') { PrevMes.bind(CB, recarregar); PrevMes.bindBoletos(CB, recarregar, render); }
  }
  /* V1.31.1 — cobrança em destaque no Início ("Minha cobrança" para o morador, "Cobrança mensal" para síndico e conselho). V1.31.2: também para o síndico. */
  window.cobrancaDestaqueInicio = function () {
    if (!APP.on) return '';
    return '<button class="cb-destaque" data-go="cobranca" aria-label="Abrir a cobrança do mês"><span class="cb-destaque-ic" aria-hidden="true">💳</span>' +
      '<span class="cb-destaque-tx"><b>' + (role === 'morador' ? 'Minha cobrança' : 'Cobrança mensal') + '</b><small>Valor do mês, boleto e prestação de contas</small></span><span class="cb-destaque-seta" aria-hidden="true">→</span></button>';
  };
  const cssDestaque = document.createElement('style');
  cssDestaque.textContent = '.cb-destaque{display:flex;align-items:center;gap:14px;width:100%;margin:0 0 16px;padding:16px 18px;border:0;border-radius:16px;background:var(--brand);color:#fff;text-align:left;cursor:pointer;box-shadow:var(--shadow);font:inherit}' +
    '.cb-destaque:hover,.cb-destaque:focus-visible{filter:brightness(1.08);outline:3px solid rgba(23,82,95,.25);outline-offset:2px}.cb-destaque-ic{font-size:28px;line-height:1}' +
    '.cb-destaque-tx{flex:1;display:flex;flex-direction:column;gap:3px}.cb-destaque-tx b{font-size:18px}.cb-destaque-tx small{font-size:13px;opacity:.9}.cb-destaque-seta{font-size:22px;font-weight:700}';
  document.head.appendChild(cssDestaque);
  const renderAnterior = window.render;
  window.render = function () {
    if (APP.on && page !== 'cobranca' && CB.visivel && role !== 'sindico') { CB.visivel = false; para(); limpa(); }
    renderAnterior();
    if (APP.on && page === 'cobranca') bind();
  };
})();
