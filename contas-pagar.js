/* V1.17 — Contas a pagar (aba dentro do Financeiro, ao lado de Livro-caixa e Dashboard).
   Previsão de despesas que ainda vão vencer (boletos, parcelas de obra). NÃO mexe no saldo: o livro-caixa só muda na BAIXA,
   que liga a conta a um lançamento (um que já existe, como o do extrato, ou um novo criado na hora).
   Síndico: cadastra (uma conta ou várias parcelas), edita, dá baixa, desfaz baixa e cancela. Conselho: só consulta.
   Morador: não vê. Regras no banco: migração 20261207_012. Sem login (demonstração) a aba não aparece.
   Privacidade igual ao Financeiro: para o conselho os valores abrem ocultos e voltam a ocultar após 2 minutos sem uso. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ligado = () => !!(window.APP && APP.on && APP.sb);
  const H = () => window.CXH;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reais = c => brl(Number(c) / 100);
  const fmtData = d => String(d).slice(0, 10).split('-').reverse().join('/');
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const centCampo = c => String(Math.floor(Number(c) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(Number(c) % 100).padStart(2, '0');
  const COLS = 'id,fornecedor,descricao,categoria,valor_centavos,vencimento,numero_documento,observacao,grupo_id,parcela,total_parcelas,status,lancamento_id,pago_em,motivo_cancelamento,criado_em,paga_pela_aplicacao,recorrente';
  // V1.32: conta recorrente (uma por mês) mostra o mês de referência em vez de "parcela x de n"
  const MESES_CP = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const refConta = r => r.recorrente ? ' · 🔁 recorrente (' + MESES_CP[Number(String(r.vencimento).slice(5, 7)) - 1] + '/' + String(r.vencimento).slice(0, 4) + ')' : r.parcela ? ' · parcela ' + Number(r.parcela) + ' de ' + Number(r.total_parcelas) : '';

  labels.contaspagar = 'Financeiro · Contas a pagar';

  const CP = window.CPAG = { visivel: null, uid: null, ociosoMs: 120000, timer: null, ok: false, carregando: false, erro: '', seq: 0,
    rows: [], lanc: {}, filtro: 'a_pagar', busca: '', aviso: '' };
  const adm = () => ligado() && role === 'sindico';
  const pode = () => ligado() && (role === 'sindico' || role === 'conselho');

  /* ---------------- privacidade ---------------- */
  const vis = () => CP.visivel === null ? role === 'sindico' : CP.visivel;
  function limpa() { CP.seq++; Object.assign(CP, { ok: false, carregando: false, erro: '', rows: [], lanc: {}, aviso: '' }); }
  function para() { if (CP.timer) { clearTimeout(CP.timer); CP.timer = null; } }
  function ocultar(redesenha) { CP.visivel = false; para(); limpa(); if (H()) H().fechar(); if (redesenha && page === 'contaspagar') render(); }
  function arma() { para(); if (role !== 'sindico' && CP.visivel) CP.timer = setTimeout(() => ocultar(true), CP.ociosoMs); }
  function sessao() { const uid = ligado() && APP.perfil ? APP.perfil.user_id : null; if (CP.uid !== uid) { CP.uid = uid; CP.visivel = null; para(); limpa(); } }
  ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { if (CP.visivel && role !== 'sindico') arma(); }, true));
  document.addEventListener('visibilitychange', () => { if (document.hidden && ligado() && role !== 'sindico' && CP.visivel) ocultar(page === 'contaspagar'); });
  window.addEventListener('pagehide', () => { if (role !== 'sindico') ocultar(false); });

  /* ---------------- dados ---------------- */
  async function carregar() {
    if (!vis()) return;
    const seq = ++CP.seq; CP.carregando = true; CP.erro = '';
    try {
      const r = await APP.sb.from('contas_pagar').select(COLS).order('vencimento', { ascending: true }).order('parcela', { ascending: true });
      if (r.error) throw r.error;
      const rows = r.data || [], lanc = {};
      const ids = [...new Set(rows.filter(x => x.lancamento_id).map(x => x.lancamento_id))];
      for (let i = 0; i < ids.length; i += 50) {
        const l = await APP.sb.from('lancamentos').select('id,data_lancamento,descricao,valor_centavos,estornado_em').in('id', ids.slice(i, i + 50));
        if (l.error) throw l.error; (l.data || []).forEach(x => { lanc[x.id] = x; });
      }
      if (seq !== CP.seq) return;
      Object.assign(CP, { rows, lanc, ok: true, carregando: false });
    } catch (e) {
      if (seq !== CP.seq) return;
      Object.assign(CP, { erro: H() ? H().msg(e) : String((e && e.message) || e), ok: true, carregando: false, rows: [], lanc: {} });
    }
    if (page === 'contaspagar') render();
  }
  const recarregar = () => { CP.ok = false; render(); };
  const livroMudou = () => { if (APP.cx) APP.cx.ok = false; if (window.DASHFIN) window.DASHFIN.ok = false; };

  /* ---------------- situação ---------------- */
  function situacao(r) {
    if (r.status === 'paga') return ['Paga', 'green'];
    if (r.status === 'cancelada') return ['Cancelada', ''];
    const h = hoje();
    if (r.vencimento < h) return ['Vencida', 'red'];
    if (r.vencimento === h) return ['Vence hoje', 'amber'];
    if (r.vencimento <= somaDias(h, 7)) return ['Vence em breve', 'amber'];
    return ['A pagar', ''];
  }
  function linhas() {
    const q = CP.busca.trim().toLowerCase();
    return CP.rows.filter(r => (CP.filtro === 'todas' || r.status === CP.filtro) &&
      (!q || [r.fornecedor, r.descricao, r.categoria, r.numero_documento || '', r.observacao || ''].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => CP.filtro === 'paga' ? String(b.pago_em).localeCompare(String(a.pago_em)) : a.vencimento.localeCompare(b.vencimento) || (a.parcela || 0) - (b.parcela || 0));
  }
  function tabela() {
    const lista = linhas(), a = adm();
    if (!lista.length) return '<div class="empty">' + (CP.rows.length ? 'Nenhuma conta encontrada para os filtros selecionados.' : (a ? 'Nenhuma conta cadastrada. Use “Nova conta a pagar” para lançar boletos e parcelas que ainda vão vencer.' : 'Nenhuma conta a pagar cadastrada.')) + '</div>';
    if ((window.innerWidth || 1000) < 650) return listaCelular(lista, a);
    return '<div class="tablewrap"><table><thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th class="amount">Valor</th><th>Situação</th>' + (a ? '<th>Ação</th>' : '') + '</tr></thead><tbody>' +
      lista.map(r => {
        const st = situacao(r), l = r.lancamento_id && CP.lanc[r.lancamento_id];
        const meta = (r.paga_pela_aplicacao ? ' <span class="pill" title="Não entra na previsão orçamentária">paga pela aplicação</span>' : '') + '<div class="rowmeta">' + esc(r.fornecedor) + refConta(r) + (r.numero_documento ? ' · Documento: ' + esc(r.numero_documento) : '') + '</div>' +
          (r.observacao ? '<div class="rowmeta">' + esc(r.observacao) + '</div>' : '') +
          (r.status === 'paga' ? '<div class="rowmeta">✔ Paga em ' + fmtData(r.pago_em) + (l ? ' · livro-caixa: ' + esc(l.descricao) + ' (' + reais(l.valor_centavos) + ')' : '') + '</div>' : '') +
          (l && l.estornado_em ? '<div class="rowmeta" style="color:var(--red)">⚠ O lançamento desta baixa foi estornado em ' + fmtData(l.estornado_em) + '. Desfaça a baixa e ligue ao pagamento correto.</div>' : '') +
          (r.status === 'cancelada' ? '<div class="rowmeta">Cancelada: ' + esc(r.motivo_cancelamento) + '</div>' : '');
        const acao = !a ? '' : '<td>' + (r.status === 'a_pagar' ? '<button class="linkbtn" data-cp-baixa="' + esc(r.id) + '">Dar baixa</button> <button class="linkbtn" data-cp-edit="' + esc(r.id) + '">Editar</button> <button class="linkbtn" data-cp-canc="' + esc(r.id) + '">Cancelar</button>'
          : r.status === 'paga' ? '<button class="linkbtn" data-cp-desf="' + esc(r.id) + '">Desfazer baixa</button>' : '') + '</td>';
        return '<tr' + (r.status === 'cancelada' ? ' style="opacity:.6"' : '') + '><td>' + fmtData(r.vencimento) + '</td><td><strong>' + esc(r.descricao) + '</strong>' + meta + '</td><td>' + esc(r.categoria) + '</td>' +
          '<td class="amount' + (r.status === 'a_pagar' ? ' negative' : '') + '">' + reais(r.valor_centavos) + '</td><td><span class="pill ' + st[1] + '">' + st[0] + '</span></td>' + acao + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  /* celular: cartões em vez da tabela larga (vencimento, valor e situação sempre visíveis) */
  function detalhes(r) {
    const l = r.lancamento_id && CP.lanc[r.lancamento_id];
    return '<div class="rowmeta">' + esc(r.fornecedor) + refConta(r) + ' · ' + esc(r.categoria) + '</div>' +
      (r.paga_pela_aplicacao ? '<div class="rowmeta"><span class="pill">paga pela aplicação</span> fora da previsão</div>' : '') +
      (r.numero_documento ? '<div class="rowmeta">Documento: ' + esc(r.numero_documento) + '</div>' : '') +
      (r.status === 'paga' ? '<div class="rowmeta">✔ Paga em ' + fmtData(r.pago_em) + (l ? ' · ' + esc(l.descricao) : '') + '</div>' : '') +
      (l && l.estornado_em ? '<div class="rowmeta" style="color:var(--red)">⚠ O lançamento desta baixa foi estornado. Desfaça a baixa e ligue ao pagamento correto.</div>' : '') +
      (r.status === 'cancelada' ? '<div class="rowmeta">Cancelada: ' + esc(r.motivo_cancelamento) + '</div>' : '');
  }
  function listaCelular(lista, a) {
    return '<div class="list">' + lista.map(r => {
      const st = situacao(r);
      const acoes = !a ? '' : r.status === 'a_pagar' ? '<div class="cp-acoes"><button class="btn small" data-cp-baixa="' + esc(r.id) + '">Dar baixa</button><button class="linkbtn" data-cp-edit="' + esc(r.id) + '">Editar</button><button class="linkbtn" data-cp-canc="' + esc(r.id) + '">Cancelar</button></div>'
        : r.status === 'paga' ? '<div class="cp-acoes"><button class="linkbtn" data-cp-desf="' + esc(r.id) + '">Desfazer baixa</button></div>' : '';
      return '<div class="listrow"' + (r.status === 'cancelada' ? ' style="opacity:.6"' : '') + '><div style="flex:1;min-width:0"><div class="cp-topo"><b>' + fmtData(r.vencimento) + '</b><span class="pill ' + st[1] + '">' + st[0] + '</span><b class="cp-val' + (r.status === 'a_pagar' ? ' negative' : '') + '">' + reais(r.valor_centavos) + '</b></div>' +
        '<div class="rowtitle" style="margin-top:4px">' + esc(r.descricao) + '</div>' + detalhes(r) + acoes + '</div></div>';
    }).join('') + '</div>';
  }
  function estatisticas() {
    const h = hoje(), ab = CP.rows.filter(r => r.status === 'a_pagar'), soma = l => l.reduce((s, r) => s + Number(r.valor_centavos), 0);
    const venc = ab.filter(r => r.vencimento < h), prox = ab.filter(r => r.vencimento >= h && r.vencimento <= somaDias(h, 30));
    const mes = h.slice(0, 7), pagas = CP.rows.filter(r => r.status === 'paga' && String(r.pago_em).slice(0, 7) === mes);
    const n = (l, s) => l.length + ' ' + (l.length === 1 ? s : s + 's');
    return '<div class="grid stats">' + cardStat('Total a pagar', reais(soma(ab)), n(ab, 'conta') + ' em aberto', 'negative') +
      cardStat('Vencidas', reais(soma(venc)), venc.length ? n(venc, 'conta') + ' — exigem atenção' : 'Nenhuma conta vencida', venc.length ? 'negative' : '') +
      cardStat('Vencem em 30 dias', reais(soma(prox)), n(prox, 'conta')) + cardStat('Pagas neste mês', reais(soma(pagas)), n(pagas, 'baixa')) + '</div>';
  }
  function abasHtml() { return window.FinAbas ? window.FinAbas() : ''; }
  function contasPagarPage() {
    sessao();
    const sub = adm() ? 'Boletos e parcelas que ainda vão vencer. O saldo só muda quando a conta recebe baixa.' : 'Previsão de pagamentos do condomínio (somente leitura).';
    const novo = adm() ? '<button class="btn secondary" id="cp-rec">🔁 Conta recorrente</button> <button class="btn" id="cp-novo">＋ Nova conta a pagar</button>' : '';
    if (!pode()) return head('Financeiro', 'Contas a pagar') + abasHtml() + '<div class="notice">Acesso restrito ao síndico e ao conselho.</div>';
    if (!vis()) return head('Financeiro', sub) + abasHtml() + '<div class="card"><div class="empty"><div style="font-size:30px">🔒</div>Os valores das contas a pagar estão ocultos.<br><br><button class="btn" id="cp-mostrar">Mostrar valores</button><p class="smallnote">Voltam a ficar ocultos ao sair desta tela, ao minimizar o aplicativo ou após 2 minutos sem uso.</p></div></div>';
    if (!CP.ok && !CP.carregando) carregar();
    if (!CP.ok) return head('Financeiro', sub, novo) + abasHtml() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (CP.erro) return head('Financeiro', sub, novo) + abasHtml() + '<div class="card"><div class="empty">' + esc(CP.erro) + '<br><button class="linkbtn" id="cp-retry">Tentar de novo</button></div></div>';
    const aviso = CP.aviso ? '<div class="card" style="margin-bottom:18px"><p style="margin:0 0 8px">' + esc(CP.aviso) + '</p><button class="linkbtn" id="cp-aviso-x">Dispensar</button></div>' : '';
    return head('Financeiro', sub, novo) + abasHtml() + aviso + estatisticas() +
      '<div class="card"><div class="toolbar"><input class="field grow" id="cp-busca" placeholder="Pesquisar fornecedor, descrição ou documento" value="' + esc(CP.busca) + '">' +
      '<select class="field" id="cp-filtro">' + [['a_pagar', 'A pagar'], ['paga', 'Pagas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(o => '<option value="' + o[0] + '"' + (CP.filtro === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>' +
      '<button class="linkbtn" id="cp-ocultar" style="margin-left:auto">🔒 Ocultar valores</button></div><div id="cp-tabela">' + tabela() + '</div>' +
      '<div class="smallnote">' + (adm() ? 'Contas a pagar não entram no saldo. Na baixa, ligue a conta ao lançamento do extrato (se já foi importado) ou registre o pagamento — o mesmo lançamento nunca quita duas contas.' : 'Conselho: consulta dentro do aplicativo, sem edição.') + '</div></div>';
  }
  window.contasPagarPage = contasPagarPage;

  /* ---------------- formulários ---------------- */
  const categorias = sel => window.CATFIN && CATFIN.opcoes ? CATFIN.opcoes('despesa', sel) : H().CATEGORIAS.concat(H().CATEGORIAS.includes(sel) || !sel ? [] : [sel]).map(c => '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
  /* vencimentos mensais a partir do 1º, mantendo o dia (ou o último dia do mês, se ele não existir) */
  function vencimentos(primeiro, n) {
    const [a, m, d] = primeiro.split('-').map(Number), out = [];
    for (let i = 0; i < n; i++) {
      const mm = m - 1 + i, ano = a + Math.floor(mm / 12), mes = mm % 12, ult = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
      out.push(ano + '-' + String(mes + 1).padStart(2, '0') + '-' + String(Math.min(d, ult)).padStart(2, '0'));
    }
    return out;
  }
  /* valor por parcela ou total dividido (a diferença de centavos vai para a última parcela) */
  function parcelas(primeiro, n, centavos, modo) {
    const vs = vencimentos(primeiro, n);
    if (modo === 'total') { const base = Math.floor(centavos / n), resto = centavos - base * n; return vs.map((v, i) => ({ vencimento: v, valor_centavos: base + (i === n - 1 ? resto : 0) })); }
    return vs.map(v => ({ vencimento: v, valor_centavos: centavos }));
  }
  function formNova() {
    H().modal('<div class="cardhead"><h2>Nova conta a pagar</h2><button class="linkbtn" id="cp-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0">A conta entra só na previsão; o saldo do livro-caixa não muda até a baixa.</p>' +
      '<form id="cp-f" class="formgrid"><label class="full">Fornecedor<input class="field" id="cp-ff" maxlength="120" required></label>' +
      '<label class="full">Descrição<input class="field" id="cp-fx" maxlength="120" required placeholder="Ex.: Reforma do hall de entrada"></label>' +
      '<label>Categoria<select class="field" id="cp-fc">' + categorias('Manutenção e reparos') + '</select></label>' +
      '<label>Número do documento (opcional)<input class="field" id="cp-fn" maxlength="60"></label>' +
      '<label>Parcelas<input class="field" id="cp-fq" type="number" min="1" max="120" value="1" required></label>' +
      '<label>1º vencimento<input class="field" id="cp-fd" type="date" value="' + hoje() + '" required></label>' +
      '<label>Valor (R$)<input class="field" id="cp-fv" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>O valor é<select class="field" id="cp-fm"><option value="cada">de cada parcela</option><option value="total">o total (dividir)</option></select></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cp-fo" maxlength="300"></label>' +
      '<label class="full" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cp-fa" style="margin-top:3px"> <span>Paga pela aplicação (fundo) — não entra na previsão orçamentária nem no rateio dos moradores</span></label>' +
      '<p class="smallnote full" id="cp-prev"></p><p id="cp-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cp-ok">Cadastrar</button></div></form>');
    $('cp-x').onclick = H().fechar;
    const ler = () => {
      const n = parseInt($('cp-fq').value, 10), c = window.parseCentavos($('cp-fv').value), d = $('cp-fd').value, modo = $('cp-fm').value;
      if (!(n >= 1 && n <= 120)) return { erro: 'Informe de 1 a 120 parcelas.' };
      if (!c || c <= 0) return { erro: 'Informe um valor válido maior que zero, por exemplo 1.786,66.' };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { erro: 'Informe o 1º vencimento.' };
      if (modo === 'total' && c < n) return { erro: 'O total é menor que um centavo por parcela.' };
      return { lista: parcelas(d, n, c, modo) };
    };
    const prev = () => {
      const r = ler(); if (r.erro) { $('cp-prev').textContent = ''; return; }
      const l = r.lista, tot = l.reduce((s, p) => s + p.valor_centavos, 0), dif = l[l.length - 1].valor_centavos !== l[0].valor_centavos;
      $('cp-prev').textContent = l.length === 1 ? 'Uma conta de ' + reais(tot) + ' com vencimento em ' + fmtData(l[0].vencimento) + '.'
        : l.length + ' parcelas de ' + reais(l[0].valor_centavos) + (dif ? ' (a última de ' + reais(l[l.length - 1].valor_centavos) + ')' : '') + ', de ' + fmtData(l[0].vencimento) + ' a ' + fmtData(l[l.length - 1].vencimento) + ' · total ' + reais(tot) + '.';
    };
    ['cp-fq', 'cp-fd', 'cp-fv', 'cp-fm'].forEach(id => { $(id).addEventListener('input', prev); $(id).addEventListener('change', prev); });
    $('cp-f').onsubmit = ev => {
      ev.preventDefault(); const erro = m => { $('cp-erro').textContent = m; };
      if (!$('cp-ff').value.trim()) return erro('Informe o fornecedor.');
      if (!$('cp-fx').value.trim()) return erro('Informe a descrição.');
      const r = ler(); if (r.erro) return erro(r.erro);
      H().ocupado($('cp-ok'), async () => {
        const q = await APP.sb.rpc('cadastrar_contas_pagar', { p_fornecedor: $('cp-ff').value.trim(), p_descricao: $('cp-fx').value.trim(), p_categoria: $('cp-fc').value,
          p_numero_documento: $('cp-fn').value.trim() || null, p_observacao: $('cp-fo').value.trim() || null, p_parcelas: r.lista });
        if (q.error) return erro(H().msg(q.error));
        if ($('cp-fa').checked) { const m = await APP.sb.rpc('marcar_conta_pagar_aplicacao', { p_id: q.data, p_aplicacao: true, p_todas_parcelas: true }); if (m.error) { CP.aviso = 'Conta cadastrada, mas não foi possível marcar "paga pela aplicação": ' + H().msg(m.error); H().fechar(); return recarregar(); } }
        CP.aviso = (r.lista.length === 1 ? 'Conta cadastrada.' : r.lista.length + ' parcelas cadastradas.') + ($('cp-fa').checked ? ' Paga pela aplicação: fora da previsão.' : ''); CP.filtro = 'a_pagar';
        H().fechar(); recarregar();
      });
    };
  }
  /* V1.32: contas recorrentes — uma conta por mês (água, energia, contabilidade, conservadora, DARF...) */
  function formRecorrente() {
    const h = hoje(), y = Number(h.slice(0, 4)), m = Number(h.slice(5, 7)), fimEx = (m >= 7 ? y + 1 : y) + '-06';
    H().modal('<div class="cardhead"><h2>🔁 Conta recorrente</h2><button class="linkbtn" id="cp-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0">Cria uma conta por mês, com o mesmo dia de vencimento. Serve para lembrar e dar baixa: <b>não entra no previsto do DRE</b>, porque essas despesas já estão na previsão orçamentária. Se o valor variar (água, energia), ajuste o valor real na hora da baixa.</p>' +
      '<form id="cp-f" class="formgrid"><label class="full">Fornecedor<input class="field" id="cp-ff" maxlength="120" required placeholder="Ex.: Copasa"></label>' +
      '<label class="full">Descrição<input class="field" id="cp-fx" maxlength="120" required placeholder="Ex.: Água e esgoto"></label>' +
      '<label>Categoria<select class="field" id="cp-fc">' + categorias('Água e esgoto') + '</select></label>' +
      '<label>Valor mensal (R$)<input class="field" id="cp-fv" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>Dia do vencimento<input class="field" id="cp-fd" type="number" min="1" max="31" value="10" required></label>' +
      '<label>Primeiro mês<input class="field" id="cp-fi" type="month" value="' + h.slice(0, 7) + '" required></label>' +
      '<label>Último mês<input class="field" id="cp-ft" type="month" value="' + fimEx + '" required></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cp-fo" maxlength="300"></label>' +
      '<p class="smallnote full" id="cp-prev"></p><p id="cp-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cp-ok">Criar contas</button></div></form>');
    $('cp-x').onclick = H().fechar;
    const meses = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1;
    const ler = () => {
      const c = window.parseCentavos($('cp-fv').value), dia = parseInt($('cp-fd').value, 10), i = $('cp-fi').value, t = $('cp-ft').value;
      if (!c || c <= 0) return { erro: 'Informe o valor mensal, por exemplo 1.082,02.' };
      if (!(dia >= 1 && dia <= 31)) return { erro: 'Informe o dia do vencimento (1 a 31).' };
      if (!/^\d{4}-\d{2}$/.test(i) || !/^\d{4}-\d{2}$/.test(t)) return { erro: 'Informe o primeiro e o último mês.' };
      const n = meses(i, t); if (n < 1) return { erro: 'O último mês deve ser depois do primeiro.' }; if (n > 36) return { erro: 'Cadastre no máximo 36 meses de uma vez.' };
      return { c, dia, i, t, n };
    };
    const nome = ym => MESES_CP[Number(ym.slice(5, 7)) - 1] + '/' + ym.slice(0, 4);
    const prev = () => { const r = ler(); $('cp-prev').textContent = r.erro ? '' : r.n + (r.n === 1 ? ' conta' : ' contas') + ' de ' + reais(r.c) + ', todo dia ' + r.dia + ', de ' + nome(r.i) + ' a ' + nome(r.t) + (r.dia > 28 ? ' (em mês mais curto, vence no último dia)' : '') + '.'; };
    ['cp-fv', 'cp-fd', 'cp-fi', 'cp-ft'].forEach(id => { $(id).addEventListener('input', prev); $(id).addEventListener('change', prev); }); prev();
    $('cp-f').onsubmit = ev => {
      ev.preventDefault(); const erro = m => { $('cp-erro').textContent = m; };
      if (!$('cp-ff').value.trim()) return erro('Informe o fornecedor.');
      if (!$('cp-fx').value.trim()) return erro('Informe a descrição.');
      const r = ler(); if (r.erro) return erro(r.erro);
      H().ocupado($('cp-ok'), async () => {
        const q = await APP.sb.rpc('cadastrar_contas_recorrentes', { p_fornecedor: $('cp-ff').value.trim(), p_descricao: $('cp-fx').value.trim(), p_categoria: $('cp-fc').value,
          p_observacao: $('cp-fo').value.trim() || null, p_valor_centavos: r.c, p_dia: r.dia, p_inicio: r.i + '-01', p_fim: r.t + '-01' });
        if (q.error) return erro(H().msg(q.error));
        CP.aviso = r.n + ' contas recorrentes criadas (' + $('cp-ff').value.trim() + ', ' + nome(r.i) + ' a ' + nome(r.t) + ').'; CP.filtro = 'a_pagar';
        H().fechar(); recarregar();
      });
    };
  }
  function formEditar(id) {
    const c = CP.rows.find(r => r.id === id); if (!c) return;
    H().modal('<div class="cardhead"><h2>Editar conta a pagar</h2><button class="linkbtn" id="cp-x">Fechar ×</button></div>' +
      (c.recorrente ? '<p class="smallnote" style="margin-top:0">Conta recorrente' + refConta(c).replace(' · 🔁 recorrente', '') + '. A edição vale só para este mês.</p>' : c.parcela ? '<p class="smallnote" style="margin-top:0">Parcela ' + Number(c.parcela) + ' de ' + Number(c.total_parcelas) + '. A edição vale só para esta parcela.</p>' : '') +
      '<form id="cp-f" class="formgrid"><label class="full">Fornecedor<input class="field" id="cp-ff" maxlength="120" required value="' + esc(c.fornecedor) + '"></label>' +
      '<label class="full">Descrição<input class="field" id="cp-fx" maxlength="120" required value="' + esc(c.descricao) + '"></label>' +
      '<label>Categoria<select class="field" id="cp-fc">' + categorias(c.categoria) + '</select></label>' +
      '<label>Número do documento (opcional)<input class="field" id="cp-fn" maxlength="60" value="' + esc(c.numero_documento || '') + '"></label>' +
      '<label>Vencimento<input class="field" id="cp-fd" type="date" required value="' + esc(c.vencimento) + '"></label>' +
      '<label>Valor (R$)<input class="field" id="cp-fv" inputmode="decimal" required value="' + centCampo(c.valor_centavos) + '"></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="cp-fo" maxlength="300" value="' + esc(c.observacao || '') + '"></label>' +
      '<label class="full" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cp-fa" style="margin-top:3px"' + (c.paga_pela_aplicacao ? ' checked' : '') + '> <span>Paga pela aplicação (fundo) — não entra na previsão orçamentária nem no rateio dos moradores' + (c.grupo_id ? '. Vale para todas as parcelas deste cadastro.' : '') + '</span></label>' +
      '<p id="cp-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cp-ok">Salvar</button></div></form>');
    $('cp-x').onclick = H().fechar;
    $('cp-f').onsubmit = ev => {
      ev.preventDefault(); const erro = m => { $('cp-erro').textContent = m; };
      const v = window.parseCentavos($('cp-fv').value);
      if (!v || v <= 0) return erro('Informe um valor válido maior que zero.');
      if (!$('cp-ff').value.trim() || !$('cp-fx').value.trim()) return erro('Informe o fornecedor e a descrição.');
      H().ocupado($('cp-ok'), async () => {
        const q = await APP.sb.rpc('editar_conta_pagar', { p_id: id, p_fornecedor: $('cp-ff').value.trim(), p_descricao: $('cp-fx').value.trim(), p_categoria: $('cp-fc').value,
          p_vencimento: $('cp-fd').value, p_valor_centavos: v, p_numero_documento: $('cp-fn').value.trim() || null, p_observacao: $('cp-fo').value.trim() || null });
        if (q.error) return erro(H().msg(q.error));
        const apl = $('cp-fa').checked;
        if (apl !== !!c.paga_pela_aplicacao) {
          const m = await APP.sb.rpc('marcar_conta_pagar_aplicacao', { p_id: id, p_aplicacao: apl, p_todas_parcelas: true });
          if (m.error) return erro(H().msg(m.error));
          CP.aviso = apl ? 'Marcada como paga pela aplicação' + (m.data > 1 ? ' (' + m.data + ' parcelas)' : '') + ': fora da previsão.' : 'Voltou para a previsão' + (m.data > 1 ? ' (' + m.data + ' parcelas)' : '') + '.';
        } else CP.aviso = '';
        if (window.PREV) window.PREV.ok = false;
        H().fechar(); recarregar();
      });
    };
  }
  async function formBaixa(id) {
    const c = CP.rows.find(r => r.id === id); if (!c) return;
    const titulo = '<div class="cardhead"><h2>Dar baixa</h2><button class="linkbtn" id="cp-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0"><b>' + esc(c.descricao) + '</b>' + refConta(c) + '<br>' + esc(c.fornecedor) + ' · ' + reais(c.valor_centavos) + ' · vencimento ' + fmtData(c.vencimento) + '</p>';
    H().modal(titulo + '<div class="empty">Procurando o pagamento no livro-caixa…</div>'); $('cp-x').onclick = H().fechar;
    const q = await APP.sb.rpc('lancamentos_para_baixa', { p_id: id });
    if (!document.getElementById('cxmodal')) return;   // janela fechada durante a busca
    const cands = q.error ? [] : (q.data || []), h = hoje();
    const lista = cands.length ? cands.map((l, i) => '<label class="check cp-op"><input type="radio" name="cp-l" value="' + esc(l.id) + '"' + (i === 0 && l.mesmo_valor ? ' checked' : '') + '>' +
        '<div><b>' + fmtData(l.data_lancamento) + ' · ' + reais(l.valor_centavos) + '</b>' + (l.mesmo_valor ? ' <span class="pill green">mesmo valor</span>' : '') + '<div class="rowmeta">' + esc(l.descricao) + ' · ' + esc(l.categoria) + (l.numero_documento ? ' · Doc. ' + esc(l.numero_documento) : '') + '</div></div></label>').join('')
      : '<p class="smallnote">Nenhuma despesa livre entre ' + fmtData(somaDias(c.vencimento, -45)) + ' e ' + fmtData(somaDias(c.vencimento, 45)) + '.</p>';
    const temCand = cands.length > 0, padraoExiste = temCand && cands[0].mesmo_valor;
    H().modal(titulo + (q.error ? '<p class="agerro">' + esc(H().msg(q.error)) + '</p>' : '') +
      '<form id="cp-f" class="formgrid"><div class="full checks">' +
      '<label class="check cp-op"><input type="radio" name="cp-modo" value="existente"' + (padraoExiste ? ' checked' : '') + (temCand ? '' : ' disabled') + '><div><b>O pagamento já está no livro-caixa</b><div class="rowmeta">Por exemplo, veio do extrato (OFX). Escolha o lançamento abaixo; nada novo é lançado.</div></div></label>' +
      '<div id="cp-cands" class="checks" style="margin-left:22px">' + lista + '</div>' +
      '<label class="check cp-op"><input type="radio" name="cp-modo" value="novo"' + (padraoExiste ? '' : ' checked') + '><div><b>Registrar o pagamento agora</b><div class="rowmeta">Cria a despesa no livro-caixa com os dados desta conta.</div></div></label></div>' +
      '<div id="cp-novo-campos" class="formgrid full" style="grid-template-columns:1fr 1fr"><label>Data do pagamento<input class="field" type="date" id="cp-bd" value="' + (c.vencimento <= h ? c.vencimento : h) + '" max="' + h + '"></label>' +
      '<label>Valor pago (R$)<input class="field" id="cp-bv" inputmode="decimal" value="' + centCampo(c.valor_centavos) + '"></label></div>' +
      '<p id="cp-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cp-ok">Confirmar baixa</button></div></form>');
    $('cp-x').onclick = H().fechar;
    const modo = () => (document.querySelector('input[name="cp-modo"]:checked') || {}).value;
    const atualiza = () => { const nv = modo() === 'novo'; $('cp-novo-campos').style.display = nv ? '' : 'none'; $('cp-cands').style.opacity = nv ? '.5' : '1'; };
    document.querySelectorAll('input[name="cp-modo"]').forEach(r => { r.onchange = atualiza; });
    document.querySelectorAll('input[name="cp-l"]').forEach(r => { r.onchange = () => { const e = document.querySelector('input[name="cp-modo"][value="existente"]'); e.checked = true; atualiza(); }; });
    atualiza();
    $('cp-f').onsubmit = ev => {
      ev.preventDefault(); const erro = m => { $('cp-erro').textContent = m; };
      let args;
      if (modo() === 'existente') {
        const l = document.querySelector('input[name="cp-l"]:checked'); if (!l) return erro('Escolha o lançamento que pagou esta conta.');
        args = { p_id: id, p_lancamento_id: l.value, p_data: null, p_valor_centavos: null };
      } else {
        const d = $('cp-bd').value, v = window.parseCentavos($('cp-bv').value);
        if (!d) return erro('Informe a data do pagamento.');
        if (d > h) return erro('A data do pagamento não pode ser futura.');
        if (!v || v <= 0) return erro('Informe o valor pago.');
        args = { p_id: id, p_lancamento_id: null, p_data: d, p_valor_centavos: v };
      }
      H().ocupado($('cp-ok'), async () => {
        const r = await APP.sb.rpc('baixar_conta_pagar', args);
        if (r.error) return erro(H().msg(r.error));
        CP.aviso = args.p_lancamento_id ? 'Baixa registrada e ligada ao lançamento escolhido. O saldo do livro-caixa não mudou.' : 'Baixa registrada: a despesa foi lançada no livro-caixa em ' + fmtData(args.p_data) + '.';
        livroMudou(); H().fechar(); recarregar();
      });
    };
  }
  function formMotivo(id, tipo) {
    const c = CP.rows.find(r => r.id === id); if (!c) return;
    const desf = tipo === 'desfazer';
    H().modal('<div class="cardhead"><h2>' + (desf ? 'Desfazer baixa' : 'Cancelar conta') + '</h2><button class="linkbtn" id="cp-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0"><b>' + esc(c.descricao) + '</b> · ' + reais(c.valor_centavos) + ' · vencimento ' + fmtData(c.vencimento) + '<br>' +
      (desf ? 'A conta volta para “a pagar”. O lançamento continua no livro-caixa; se o pagamento não aconteceu, estorne-o no Livro-caixa.' : 'A conta sai da previsão, mas fica registrada com o motivo.') + '</p>' +
      '<form id="cp-f" class="formgrid"><label class="full">Motivo (5 a 200 caracteres)<input class="field" id="cp-fm" maxlength="200" required></label>' +
      '<p id="cp-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cp-ok">' + (desf ? 'Desfazer baixa' : 'Cancelar conta') + '</button></div></form>');
    $('cp-x').onclick = H().fechar;
    $('cp-f').onsubmit = ev => {
      ev.preventDefault(); const m = $('cp-fm').value.trim();
      if (m.length < 5) return ($('cp-erro').textContent = 'Informe o motivo com pelo menos 5 caracteres.');
      H().ocupado($('cp-ok'), async () => {
        const r = await APP.sb.rpc(desf ? 'desfazer_baixa_conta_pagar' : 'cancelar_conta_pagar', { p_id: id, p_motivo: m });
        if (r.error) return ($('cp-erro').textContent = H().msg(r.error));
        CP.aviso = desf ? 'Baixa desfeita: a conta voltou para “a pagar”.' : 'Conta cancelada.'; H().fechar(); recarregar();
      });
    };
  }

  /* ---------------- ligação com a tela ---------------- */
  function bind() {
    const mo = $('cp-mostrar'); if (mo) mo.onclick = () => { CP.visivel = true; CP.ok = false; arma(); render(); };
    const oc = $('cp-ocultar'); if (oc) oc.onclick = () => ocultar(true);
    const rt = $('cp-retry'); if (rt) rt.onclick = recarregar;
    const ax = $('cp-aviso-x'); if (ax) ax.onclick = () => { CP.aviso = ''; render(); };
    const nv = $('cp-novo'); if (nv && adm()) nv.onclick = formNova;
    const rc = $('cp-rec'); if (rc && adm()) rc.onclick = formRecorrente;
    const acoes = () => {
      if (!adm()) return;
      document.querySelectorAll('[data-cp-baixa]').forEach(b => { b.onclick = () => formBaixa(b.dataset.cpBaixa); });
      document.querySelectorAll('[data-cp-edit]').forEach(b => { b.onclick = () => formEditar(b.dataset.cpEdit); });
      document.querySelectorAll('[data-cp-canc]').forEach(b => { b.onclick = () => formMotivo(b.dataset.cpCanc, 'cancelar'); });
      document.querySelectorAll('[data-cp-desf]').forEach(b => { b.onclick = () => formMotivo(b.dataset.cpDesf, 'desfazer'); });
    };
    acoes();
    const refaz = () => { $('cp-tabela').innerHTML = tabela(); acoes(); };
    const bs = $('cp-busca'); if (bs) bs.oninput = () => { CP.busca = bs.value; refaz(); };
    const fl = $('cp-filtro'); if (fl) fl.onchange = () => { CP.filtro = fl.value; refaz(); };
  }
  const css = document.createElement('style');
  css.textContent = '#cp-tabela .pill{white-space:nowrap}.formgrid label.cp-op,label.cp-op{display:flex;flex-direction:row;gap:10px;align-items:flex-start;cursor:pointer;color:var(--ink);font-size:13px}' +
    'label.cp-op input{margin-top:3px;flex:none}#cp-cands{gap:6px}' +
    '.cp-topo{display:flex;align-items:center;gap:8px}.cp-topo .cp-val{margin-left:auto;white-space:nowrap}.cp-acoes{display:flex;gap:12px;align-items:center;margin-top:8px}';
  document.head.appendChild(css);
  const genericBaseCP = genericPage;
  genericPage = function () { return page === 'contaspagar' ? contasPagarPage() : genericBaseCP(); };
  const bindBaseCP = bindPage;
  bindPage = function () { bindBaseCP(); if (page === 'contaspagar') bind(); };
  let estreito = (window.innerWidth || 1000) < 650;
  window.addEventListener('resize', () => { const e = (window.innerWidth || 1000) < 650; if (e !== estreito) { estreito = e; if (page === 'contaspagar' && CP.ok) render(); } });
  const renderBaseCP = window.render;
  window.render = function () {
    if (page !== 'contaspagar' && CP.visivel && role !== 'sindico') { CP.visivel = false; para(); limpa(); }   // saiu da tela: oculta de novo
    renderBaseCP();
  };
})();
