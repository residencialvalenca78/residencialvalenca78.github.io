/* V1.19 — Contas a receber (aba do Financeiro).
   1) Cotas condominiais: as cobranças liberadas na Cobrança mensal, com o que já foi pago e o saldo de cada unidade;
      o pagamento é registrado como na Cobrança mensal (registrar_pagamento_cobranca).
   2) Receitas avulsas (aluguel do salão, ressarcimentos…): cadastro próprio; a baixa liga a uma RECEITA do livro-caixa
      (a que veio do extrato) ou registra a receita na hora — o mesmo lançamento nunca quita duas contas.
   Síndico altera; conselho consulta (com cadeado); morador não vê. Regras no banco: migração 20261207_014. */
(function () {
  'use strict';
  const FU = window.FinUtil, $ = id => document.getElementById(id), H = () => window.CXH;
  const { esc, reais, fmtData } = FU;
  const ST = window.CREC = { visivel: null, uid: null, ok: false, carregando: false, erro: '', seq: 0, cotas: [], avulsas: [], lanc: {}, unidades: [], filtro: 'aberto', busca: '', aviso: '', ano: FU.exercicio() };
  ST.limpa = () => { ST.seq++; Object.assign(ST, { ok: false, carregando: false, erro: '', cotas: [], avulsas: [], lanc: {}, aviso: '' }); };
  FU.priv(ST, 'contasreceber');
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  async function carregar() {
    const seq = ++ST.seq; ST.carregando = true;
    try {
      const ini = ST.ano + '-07-01', fim = (ST.ano + 1) + '-06-01';
      const c = await APP.sb.rpc('cotas_a_receber', { p_ini: ini, p_fim: fim }); if (c.error) throw c.error;
      const a = await APP.sb.from('contas_receber').select('id,pagador,unidade_id,descricao,categoria,valor_centavos,vencimento,numero_documento,observacao,grupo_id,parcela,total_parcelas,status,lancamento_id,recebido_em,motivo_cancelamento').order('vencimento', { ascending: true });
      if (a.error) throw a.error;
      const u = await APP.sb.from('unidades').select('id,identificacao').order('identificacao', { ascending: true }); if (u.error) throw u.error;
      const ids = [...new Set((a.data || []).filter(x => x.lancamento_id).map(x => x.lancamento_id))], lanc = {};
      for (let i = 0; i < ids.length; i += 50) { const l = await APP.sb.from('lancamentos').select('id,data_lancamento,descricao,valor_centavos,estornado_em').in('id', ids.slice(i, i + 50)); if (l.error) throw l.error; (l.data || []).forEach(x => { lanc[x.id] = x; }); }
      if (seq !== ST.seq) return;
      Object.assign(ST, { cotas: c.data || [], avulsas: a.data || [], unidades: u.data || [], lanc, ok: true, carregando: false, erro: '' });
    } catch (e) { if (seq !== ST.seq) return; Object.assign(ST, { erro: H().msg(e), ok: true, carregando: false }); }
    if (page === 'contasreceber') render();
  }
  const recarregar = () => { ST.ok = false; render(); };
  const livroMudou = () => { if (APP.cx) APP.cx.ok = false; if (window.DASHFIN) window.DASHFIN.ok = false; if (APP.cb) APP.cb.ok = false; };
  const unid = id => (ST.unidades.find(u => u.id === id) || {}).identificacao;

  /* uma lista só: cotas + avulsas, no mesmo formato */
  function itens() {
    const h = FU.hoje();
    const cotas = ST.cotas.map(c => ({ k: 'cota', id: c.cobranca_id, venc: c.vencimento, titulo: 'Cota condominial ' + FU.rotMes(c.competencia), quem: 'Unidade ' + c.unidade,
      valor: Number(c.valor_centavos), saldo: Number(c.saldo_centavos), pago: Number(c.pago_centavos), status: c.status === 'recebida' ? 'recebida' : 'a_receber', parcial: c.status === 'parcial', ult: c.ultimo_pagamento, cat: 'Taxa condominial' }));
    const av = ST.avulsas.map(r => ({ k: 'avulsa', id: r.id, venc: r.vencimento, titulo: r.descricao + (r.parcela ? ' (' + r.parcela + '/' + r.total_parcelas + ')' : ''), quem: r.pagador + (r.unidade_id ? ' · Unidade ' + (unid(r.unidade_id) || '') : ''),
      valor: Number(r.valor_centavos), saldo: r.status === 'a_receber' ? Number(r.valor_centavos) : 0, status: r.status, cat: r.categoria, doc: r.numero_documento, obs: r.observacao, rec: r.recebido_em, lanc: r.lancamento_id && ST.lanc[r.lancamento_id], motivo: r.motivo_cancelamento }));
    const q = ST.busca.trim().toLowerCase();
    return cotas.concat(av).filter(x => (ST.filtro === 'todas' || (ST.filtro === 'aberto' ? x.status === 'a_receber' : x.status === ST.filtro)) &&
      (!q || (x.titulo + ' ' + x.quem + ' ' + x.cat + ' ' + (x.doc || '')).toLowerCase().includes(q))).sort((a, b) => a.venc.localeCompare(b.venc) || a.quem.localeCompare(b.quem));
  }
  function situacao(x) {
    if (x.status === 'recebida') return ['Recebida', 'green'];
    if (x.status === 'cancelada') return ['Cancelada', ''];
    const h = FU.hoje();
    if (x.venc < h) return [x.parcial ? 'Vencida (parcial)' : 'Vencida', 'red'];
    return [x.parcial ? 'Parcial' : 'A receber', x.parcial ? 'amber' : ''];
  }
  function estatisticas() {
    const h = FU.hoje(), ab = ST.cotas.filter(c => Number(c.saldo_centavos) > 0).map(c => ({ v: Number(c.saldo_centavos), d: c.vencimento }))
      .concat(ST.avulsas.filter(r => r.status === 'a_receber').map(r => ({ v: Number(r.valor_centavos), d: r.vencimento })));
    const s = l => l.reduce((t, x) => t + x.v, 0), venc = ab.filter(x => x.d < h), mes = h.slice(0, 7);
    const recMes = ST.cotas.reduce((t, c) => t + (String(c.ultimo_pagamento || '').slice(0, 7) === mes ? Number(c.pago_centavos) : 0), 0) +
      ST.avulsas.filter(r => r.status === 'recebida' && String(r.recebido_em).slice(0, 7) === mes).reduce((t, r) => t + Number(r.valor_centavos), 0);
    const unidVenc = new Set(ST.cotas.filter(c => Number(c.saldo_centavos) > 0 && c.vencimento < h).map(c => c.unidade));
    return '<div class="grid stats">' + cardStat('Total a receber', reais(s(ab)), ab.length + ' em aberto no exercício', 'positive') +
      cardStat('Vencido', reais(s(venc)), venc.length ? venc.length + ' em atraso' + (unidVenc.size ? ' · ' + unidVenc.size + ' unidade(s)' : '') : 'Nada em atraso', venc.length ? 'negative' : '') +
      cardStat('Recebido neste mês', reais(recMes), 'Cotas e receitas avulsas') +
      cardStat('Cotas do exercício', String(ST.cotas.length), ST.cotas.filter(c => c.status === 'recebida').length + ' quitadas') + '</div>';
  }
  function linhaAcao(x, a) {
    if (!a) return '';
    if (x.k === 'cota') return x.saldo > 0 ? '<button class="linkbtn" data-cr-cota="' + esc(x.id) + '">Registrar pagamento</button>' : '';
    if (x.status === 'a_receber') return '<button class="linkbtn" data-cr-baixa="' + esc(x.id) + '">Dar baixa</button> <button class="linkbtn" data-cr-edit="' + esc(x.id) + '">Editar</button> <button class="linkbtn" data-cr-canc="' + esc(x.id) + '">Cancelar</button>';
    if (x.status === 'recebida') return '<button class="linkbtn" data-cr-desf="' + esc(x.id) + '">Desfazer baixa</button>';
    return '';
  }
  function meta(x) {
    return '<div class="rowmeta">' + esc(x.quem) + ' · ' + esc(x.cat) + (x.doc ? ' · Doc. ' + esc(x.doc) : '') + (x.k === 'cota' ? ' · cota' : ' · avulsa') + '</div>' +
      (x.k === 'cota' && x.pago ? '<div class="rowmeta">Pago ' + reais(x.pago) + ' de ' + reais(x.valor) + (x.ult ? ' · último em ' + fmtData(x.ult) : '') + '</div>' : '') +
      (x.obs ? '<div class="rowmeta">' + esc(x.obs) + '</div>' : '') +
      (x.k === 'avulsa' && x.status === 'recebida' ? '<div class="rowmeta">✔ Recebida em ' + fmtData(x.rec) + (x.lanc ? ' · livro-caixa: ' + esc(x.lanc.descricao) : '') + '</div>' : '') +
      (x.lanc && x.lanc.estornado_em ? '<div class="rowmeta" style="color:var(--red)">⚠ A receita desta baixa foi estornada. Desfaça a baixa.</div>' : '') +
      (x.status === 'cancelada' ? '<div class="rowmeta">Cancelada: ' + esc(x.motivo) + '</div>' : '');
  }
  function tabela() {
    const l = itens(), a = FU.adm();
    if (!l.length) return '<div class="empty">' + (ST.cotas.length + ST.avulsas.length ? 'Nada encontrado para os filtros escolhidos.' : 'Nenhuma conta a receber neste exercício. As cotas aparecem quando a cobrança do mês é liberada; receitas avulsas você cadastra em “Nova conta a receber”.') + '</div>';
    if ((window.innerWidth || 1000) < 650) return '<div class="list">' + l.map(x => { const st = situacao(x);
      return '<div class="listrow"' + (x.status === 'cancelada' ? ' style="opacity:.6"' : '') + '><div style="flex:1;min-width:0"><div class="cp-topo"><b>' + fmtData(x.venc) + '</b><span class="pill ' + st[1] + '">' + st[0] + '</span><b class="cp-val positive">' + reais(x.k === 'cota' && x.status !== 'recebida' ? x.saldo : x.valor) + '</b></div>' +
        '<div class="rowtitle" style="margin-top:4px">' + esc(x.titulo) + '</div>' + meta(x) + (a ? '<div class="cp-acoes">' + linhaAcao(x, a) + '</div>' : '') + '</div></div>'; }).join('') + '</div>';
    return '<div class="tablewrap"><table><thead><tr><th>Vencimento</th><th>Descrição</th><th class="amount">Valor</th><th class="amount">Em aberto</th><th>Situação</th>' + (a ? '<th>Ação</th>' : '') + '</tr></thead><tbody>' +
      l.map(x => { const st = situacao(x);
        return '<tr' + (x.status === 'cancelada' ? ' style="opacity:.6"' : '') + '><td>' + fmtData(x.venc) + '</td><td><strong>' + esc(x.titulo) + '</strong>' + meta(x) + '</td><td class="amount">' + reais(x.valor) + '</td>' +
          '<td class="amount' + (x.saldo ? ' positive' : '') + '">' + (x.saldo ? reais(x.saldo) : '—') + '</td><td><span class="pill ' + st[1] + '" style="white-space:nowrap">' + st[0] + '</span></td>' + (a ? '<td>' + linhaAcao(x, a) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function pagina() {
    const a = FU.adm(), sub = a ? 'Cotas das unidades e receitas avulsas. O saldo do livro-caixa só muda com a receita lançada (extrato ou baixa).' : 'Cotas e receitas a receber (somente leitura).';
    const novo = a ? '<button class="btn" id="cr-novo">＋ Nova conta a receber</button>' : '';
    if (!FU.equipe()) return head('Financeiro', 'Contas a receber') + FU.abas() + '<div class="notice">Acesso restrito ao síndico e ao conselho.</div>';
    if (!ST.vis()) return head('Financeiro', sub) + FU.abas() + FU.oculto('', 'Os valores das contas a receber', 'cr-mostrar');
    if (!ST.ok && !ST.carregando) carregar();
    if (!ST.ok) return head('Financeiro', sub, novo) + FU.abas() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (ST.erro) return head('Financeiro', sub, novo) + FU.abas() + '<div class="card"><div class="empty">' + esc(ST.erro) + '<br><button class="linkbtn" id="cr-retry">Tentar de novo</button></div></div>';
    return head('Financeiro', sub, novo) + FU.abas() + FU.aviso(ST, 'cr-aviso-x') + estatisticas() +
      '<div class="card"><div class="toolbar"><select class="field" id="cr-ano">' + FU.opcoesExercicio(ST.ano) + '</select><input class="field grow" id="cr-busca" placeholder="Pesquisar unidade, pagador ou descrição" value="' + esc(ST.busca) + '">' +
      '<select class="field" id="cr-filtro">' + [['aberto', 'Em aberto'], ['recebida', 'Recebidas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(o => '<option value="' + o[0] + '"' + (ST.filtro === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>' +
      '<button class="linkbtn" id="cr-ocultar" style="margin-left:auto">🔒 Ocultar valores</button></div><div id="cr-tabela">' + tabela() + '</div>' +
      '<p class="smallnote">As cotas vêm da Cobrança mensal (depois de liberada). O pagamento de uma cota também aparece lá. Receitas avulsas recebidas ligam-se a uma receita do livro-caixa, sem contar duas vezes.</p></div>';
  }

  /* ---------------- ações ---------------- */
  function formCota(id) {
    const c = ST.cotas.find(x => x.cobranca_id === id); if (!c) return;
    const h = FU.hoje();
    H().modal('<div class="cardhead"><h2>Registrar pagamento</h2><button class="linkbtn" id="cr-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0"><b>Unidade ' + esc(c.unidade) + '</b> · cota ' + FU.rotMes(c.competencia) + ' · ' + reais(c.valor_centavos) + (Number(c.pago_centavos) ? ' · já pago ' + reais(c.pago_centavos) : '') + '</p>' +
      '<form id="cr-f" class="formgrid"><label>Data do pagamento<input class="field" type="date" id="cr-d" value="' + h + '" max="' + h + '" required></label>' +
      '<label>Valor (R$)<input class="field" id="cr-v" inputmode="decimal" value="' + FU.centCampo(c.saldo_centavos) + '" required></label>' +
      '<label class="full">Forma<select class="field" id="cr-fp"><option value="boleto">Boleto</option><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option><option value="outro">Outro</option></select></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cr-o" maxlength="300"></label>' +
      '<p class="smallnote full">O pagamento não cria lançamento: a receita entra no livro-caixa pelo extrato. Para ligar a um crédito do extrato importado, use a Cobrança mensal.</p>' +
      '<p id="cr-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cr-ok">Registrar</button></div></form>');
    $('cr-x').onclick = H().fechar;
    $('cr-f').onsubmit = ev => { ev.preventDefault(); const v = window.parseCentavos($('cr-v').value), d = $('cr-d').value;
      if (!v || v <= 0) return ($('cr-erro').textContent = 'Informe o valor pago.');
      if (!d || d > h) return ($('cr-erro').textContent = 'A data não pode ser futura.');
      H().ocupado($('cr-ok'), async () => {
        const r = await APP.sb.rpc('registrar_pagamento_cobranca', { p_cobranca_id: id, p_data: d, p_valor_centavos: v, p_forma: $('cr-fp').value, p_extrato_linha_id: null, p_observacao: $('cr-o').value.trim() || null });
        if (r.error) return ($('cr-erro').textContent = H().msg(r.error));
        ST.aviso = 'Pagamento registrado para a unidade ' + c.unidade + '.'; if (APP.cb) APP.cb.ok = false; H().fechar(); recarregar();
      }); };
  }
  const catOpc = sel => window.CATFIN && CATFIN.opcoes ? CATFIN.opcoes('receita', sel) : H().CATEGORIAS.map(c => '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
  const unidOpc = sel => '<option value="">(nenhuma)</option>' + ST.unidades.map(u => '<option value="' + esc(u.id) + '"' + (u.id === sel ? ' selected' : '') + '>' + esc(u.identificacao) + '</option>').join('');
  function formNova() {
    H().modal('<div class="cardhead"><h2>Nova conta a receber</h2><button class="linkbtn" id="cr-x">Fechar ×</button></div>' +
      '<form id="cr-f" class="formgrid"><label class="full">Pagador<input class="field" id="cr-p" maxlength="120" required placeholder="Ex.: Morador do 101, Empresa X"></label>' +
      '<label>Unidade (opcional)<select class="field" id="cr-u">' + unidOpc(null) + '</select></label><label>Categoria<select class="field" id="cr-c">' + catOpc('Outras receitas') + '</select></label>' +
      '<label class="full">Descrição<input class="field" id="cr-ds" maxlength="120" required placeholder="Ex.: Aluguel do salão de festas"></label>' +
      '<label>Parcelas<input class="field" id="cr-q" type="number" min="1" max="120" value="1"></label><label>1º vencimento<input class="field" type="date" id="cr-d" value="' + FU.hoje() + '" required></label>' +
      '<label>Valor de cada parcela (R$)<input class="field" id="cr-v" inputmode="decimal" required></label><label>Número do documento (opcional)<input class="field" id="cr-n" maxlength="60"></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cr-o" maxlength="300"></label>' +
      '<p id="cr-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cr-ok">Cadastrar</button></div></form>');
    $('cr-x').onclick = H().fechar;
    $('cr-f').onsubmit = ev => { ev.preventDefault(); const erro = m => { $('cr-erro').textContent = m; };
      const n = parseInt($('cr-q').value, 10), v = window.parseCentavos($('cr-v').value), d = $('cr-d').value;
      if (!$('cr-p').value.trim() || !$('cr-ds').value.trim()) return erro('Informe o pagador e a descrição.');
      if (!(n >= 1 && n <= 120)) return erro('Informe de 1 a 120 parcelas.');
      if (!v || v <= 0) return erro('Informe um valor válido maior que zero.');
      const [a0, m0, d0] = d.split('-').map(Number);
      const parcelas = Array.from({ length: n }, (_, i) => { const t = m0 - 1 + i, ano = a0 + Math.floor(t / 12), mes = t % 12, ult = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
        return { vencimento: ano + '-' + String(mes + 1).padStart(2, '0') + '-' + String(Math.min(d0, ult)).padStart(2, '0'), valor_centavos: v }; });
      H().ocupado($('cr-ok'), async () => {
        const r = await APP.sb.rpc('cadastrar_contas_receber', { p_pagador: $('cr-p').value.trim(), p_unidade_id: $('cr-u').value || null, p_descricao: $('cr-ds').value.trim(), p_categoria: $('cr-c').value,
          p_numero_documento: $('cr-n').value.trim() || null, p_observacao: $('cr-o').value.trim() || null, p_parcelas: parcelas });
        if (r.error) return erro(H().msg(r.error));
        ST.aviso = n === 1 ? 'Conta a receber cadastrada.' : n + ' parcelas cadastradas.'; H().fechar(); recarregar();
      }); };
  }
  function formEditar(id) {
    const c = ST.avulsas.find(x => x.id === id); if (!c) return;
    H().modal('<div class="cardhead"><h2>Editar conta a receber</h2><button class="linkbtn" id="cr-x">Fechar ×</button></div>' +
      '<form id="cr-f" class="formgrid"><label class="full">Pagador<input class="field" id="cr-p" maxlength="120" required value="' + esc(c.pagador) + '"></label>' +
      '<label>Unidade (opcional)<select class="field" id="cr-u">' + unidOpc(c.unidade_id) + '</select></label><label>Categoria<select class="field" id="cr-c">' + catOpc(c.categoria) + '</select></label>' +
      '<label class="full">Descrição<input class="field" id="cr-ds" maxlength="120" required value="' + esc(c.descricao) + '"></label>' +
      '<label>Vencimento<input class="field" type="date" id="cr-d" required value="' + esc(c.vencimento) + '"></label><label>Valor (R$)<input class="field" id="cr-v" inputmode="decimal" required value="' + FU.centCampo(c.valor_centavos) + '"></label>' +
      '<label>Número do documento (opcional)<input class="field" id="cr-n" maxlength="60" value="' + esc(c.numero_documento || '') + '"></label><label>Observação (opcional)<input class="field" id="cr-o" maxlength="300" value="' + esc(c.observacao || '') + '"></label>' +
      '<p id="cr-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cr-ok">Salvar</button></div></form>');
    $('cr-x').onclick = H().fechar;
    $('cr-f').onsubmit = ev => { ev.preventDefault(); const v = window.parseCentavos($('cr-v').value);
      if (!v || v <= 0) return ($('cr-erro').textContent = 'Informe um valor válido.');
      H().ocupado($('cr-ok'), async () => {
        const r = await APP.sb.rpc('editar_conta_receber', { p_id: id, p_pagador: $('cr-p').value.trim(), p_unidade_id: $('cr-u').value || null, p_descricao: $('cr-ds').value.trim(), p_categoria: $('cr-c').value,
          p_vencimento: $('cr-d').value, p_valor_centavos: v, p_numero_documento: $('cr-n').value.trim() || null, p_observacao: $('cr-o').value.trim() || null });
        if (r.error) return ($('cr-erro').textContent = H().msg(r.error));
        ST.aviso = ''; H().fechar(); recarregar();
      }); };
  }
  async function formBaixa(id) {
    const c = ST.avulsas.find(x => x.id === id); if (!c) return;
    const h = FU.hoje(), tit = '<div class="cardhead"><h2>Dar baixa</h2><button class="linkbtn" id="cr-x">Fechar ×</button></div><p class="smallnote" style="margin-top:0"><b>' + esc(c.descricao) + '</b><br>' + esc(c.pagador) + ' · ' + reais(c.valor_centavos) + ' · vencimento ' + fmtData(c.vencimento) + '</p>';
    H().modal(tit + '<div class="empty">Procurando a receita no livro-caixa…</div>'); $('cr-x').onclick = H().fechar;
    const q = await APP.sb.rpc('lancamentos_para_recebimento', { p_id: id });
    if (!document.getElementById('cxmodal')) return;
    const cands = q.error ? [] : (q.data || []), pad = cands.length && cands[0].mesmo_valor;
    H().modal(tit + '<form id="cr-f" class="formgrid"><div class="full checks">' +
      '<label class="check cp-op"><input type="radio" name="cr-modo" value="existente"' + (pad ? ' checked' : '') + (cands.length ? '' : ' disabled') + '><div><b>A receita já está no livro-caixa</b><div class="rowmeta">Por exemplo, veio do extrato. Nada novo é lançado.</div></div></label>' +
      '<div class="checks" style="margin-left:22px">' + (cands.length ? cands.map((l, i) => '<label class="check cp-op"><input type="radio" name="cr-l" value="' + esc(l.id) + '"' + (i === 0 && l.mesmo_valor ? ' checked' : '') + '><div><b>' + fmtData(l.data_lancamento) + ' · ' + reais(l.valor_centavos) + '</b>' + (l.mesmo_valor ? ' <span class="pill green">mesmo valor</span>' : '') + '<div class="rowmeta">' + esc(l.descricao) + ' · ' + esc(l.categoria) + '</div></div></label>').join('') : '<p class="smallnote">Nenhuma receita livre perto do vencimento.</p>') + '</div>' +
      '<label class="check cp-op"><input type="radio" name="cr-modo" value="novo"' + (pad ? '' : ' checked') + '><div><b>Registrar o recebimento agora</b><div class="rowmeta">Cria a receita no livro-caixa.</div></div></label></div>' +
      '<label>Data do recebimento<input class="field" type="date" id="cr-d" value="' + (c.vencimento <= h ? c.vencimento : h) + '" max="' + h + '"></label><label>Valor recebido (R$)<input class="field" id="cr-v" inputmode="decimal" value="' + FU.centCampo(c.valor_centavos) + '"></label>' +
      '<p id="cr-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cr-ok">Confirmar baixa</button></div></form>');
    $('cr-x').onclick = H().fechar;
    document.querySelectorAll('input[name="cr-l"]').forEach(r => { r.onchange = () => { document.querySelector('input[name="cr-modo"][value="existente"]').checked = true; }; });
    $('cr-f').onsubmit = ev => { ev.preventDefault(); const modo = (document.querySelector('input[name="cr-modo"]:checked') || {}).value; let args;
      if (modo === 'existente') { const l = document.querySelector('input[name="cr-l"]:checked'); if (!l) return ($('cr-erro').textContent = 'Escolha a receita.'); args = { p_id: id, p_lancamento_id: l.value, p_data: null, p_valor_centavos: null }; }
      else { const d = $('cr-d').value, v = window.parseCentavos($('cr-v').value); if (!d || d > h) return ($('cr-erro').textContent = 'A data não pode ser futura.'); if (!v || v <= 0) return ($('cr-erro').textContent = 'Informe o valor recebido.'); args = { p_id: id, p_lancamento_id: null, p_data: d, p_valor_centavos: v }; }
      H().ocupado($('cr-ok'), async () => {
        const r = await APP.sb.rpc('baixar_conta_receber', args); if (r.error) return ($('cr-erro').textContent = H().msg(r.error));
        ST.aviso = args.p_lancamento_id ? 'Baixa ligada à receita escolhida. O saldo não mudou.' : 'Recebimento lançado no livro-caixa em ' + fmtData(args.p_data) + '.'; livroMudou(); H().fechar(); recarregar();
      }); };
  }
  function formMotivo(id, desf) {
    const c = ST.avulsas.find(x => x.id === id); if (!c) return;
    H().modal('<div class="cardhead"><h2>' + (desf ? 'Desfazer baixa' : 'Cancelar conta') + '</h2><button class="linkbtn" id="cr-x">Fechar ×</button></div><p class="smallnote" style="margin-top:0"><b>' + esc(c.descricao) + '</b> · ' + reais(c.valor_centavos) + '<br>' + (desf ? 'A conta volta a receber; a receita continua no livro-caixa.' : 'A conta sai da previsão e fica registrada com o motivo.') + '</p>' +
      '<form id="cr-f" class="formgrid"><label class="full">Motivo (5 a 200 caracteres)<input class="field" id="cr-m" maxlength="200" required></label><p id="cr-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cr-ok">Confirmar</button></div></form>');
    $('cr-x').onclick = H().fechar;
    $('cr-f').onsubmit = ev => { ev.preventDefault(); const m = $('cr-m').value.trim(); if (m.length < 5) return ($('cr-erro').textContent = 'Informe o motivo com pelo menos 5 caracteres.');
      H().ocupado($('cr-ok'), async () => { const r = await APP.sb.rpc(desf ? 'desfazer_recebimento_conta' : 'cancelar_conta_receber', { p_id: id, p_motivo: m }); if (r.error) return ($('cr-erro').textContent = H().msg(r.error)); ST.aviso = desf ? 'Baixa desfeita.' : 'Conta cancelada.'; H().fechar(); recarregar(); }); };
  }
  function bind() {
    const mo = $('cr-mostrar'); if (mo) mo.onclick = () => { ST.visivel = true; ST.ok = false; render(); };
    const oc = $('cr-ocultar'); if (oc) oc.onclick = () => { ST.visivel = false; ST.limpa(); render(); };
    const rt = $('cr-retry'); if (rt) rt.onclick = recarregar;
    const ax = $('cr-aviso-x'); if (ax) ax.onclick = () => { ST.aviso = ''; render(); };
    const an = $('cr-ano'); if (an) an.onchange = () => { ST.ano = Number(an.value); recarregar(); };
    const nv = $('cr-novo'); if (nv && FU.adm()) nv.onclick = formNova;
    const acoes = () => { if (!FU.adm()) return;
      document.querySelectorAll('[data-cr-cota]').forEach(b => { b.onclick = () => formCota(b.dataset.crCota); });
      document.querySelectorAll('[data-cr-baixa]').forEach(b => { b.onclick = () => formBaixa(b.dataset.crBaixa); });
      document.querySelectorAll('[data-cr-edit]').forEach(b => { b.onclick = () => formEditar(b.dataset.crEdit); });
      document.querySelectorAll('[data-cr-canc]').forEach(b => { b.onclick = () => formMotivo(b.dataset.crCanc, false); });
      document.querySelectorAll('[data-cr-desf]').forEach(b => { b.onclick = () => formMotivo(b.dataset.crDesf, true); }); };
    acoes();
    const refaz = () => { $('cr-tabela').innerHTML = tabela(); acoes(); };
    const bs = $('cr-busca'); if (bs) bs.oninput = () => { ST.busca = bs.value; refaz(); };
    const fl = $('cr-filtro'); if (fl) fl.onchange = () => { ST.filtro = fl.value; refaz(); };
  }
  FU.pagina('contasreceber', 'Contas a receber', pagina, bind);
  window.contasReceberPage = pagina;
})();
