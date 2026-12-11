/* V1.19 — DRE (aba do Financeiro): Receitas − Despesas pelos grupos e categorias (layout do Bling), no regime de caixa.
   Dois modos: "Mês a mês" (realizado, jul a jun, com total do exercício) e "Previsto × realizado" (exercício até hoje,
   exercício inteiro ou um mês). Estornos reduzem a própria categoria; a movimentação da aplicação fica de fora.
   Imprime para a prestação de contas. Síndico e conselho; morador não vê. Regras no banco: função public.dre (migração 014). */
(function () {
  'use strict';
  const FU = window.FinUtil, $ = id => document.getElementById(id), H = () => window.CXH;
  const { esc, reais } = FU;
  const ST = window.DRE = { visivel: null, uid: null, ok: false, carregando: false, erro: '', seq: 0, linhas: [], modo: 'mensal', periodo: 'ate_hoje', ano: FU.exercicio(), fechados: {} };
  ST.limpa = () => { ST.seq++; Object.assign(ST, { ok: false, carregando: false, erro: '', linhas: [] }); };
  FU.priv(ST, 'dre');

  async function carregar() {
    const seq = ++ST.seq; ST.carregando = true;
    try {
      const per = { p_ini: ST.ano + '-07-01', p_fim: (ST.ano + 1) + '-06-01' };
      const [r, f] = await Promise.all([APP.sb.rpc('dre', per), APP.sb.rpc('aplicacao_resumo', per)]); if (r.error) throw r.error;
      if (seq !== ST.seq) return; Object.assign(ST, { linhas: (r.data && r.data.linhas) || [], fundo: f.error ? null : f.data, ok: true, carregando: false, erro: '' });
    } catch (e) { if (seq !== ST.seq) return; Object.assign(ST, { erro: H().msg(e), ok: true, carregando: false }); }
    if (page === 'dre') render();
  }
  const recarregar = () => { ST.ok = false; render(); };

  /* estrutura: tipo → grupo → categoria → mês → {r, p} */
  function arvore(filtroMes) {
    const T = { receita: {}, despesa: {} };
    ST.linhas.forEach(l => { if (filtroMes && !filtroMes(l.mes)) return;
      const g = (T[l.tipo][l.grupo] = T[l.tipo][l.grupo] || {}), c = (g[l.categoria] = g[l.categoria] || {}), m = (c[l.mes] = c[l.mes] || { r: 0, p: 0 });
      m.r += Number(l.realizado_centavos); m.p += Number(l.previsto_centavos); });
    return T;
  }
  const ord = o => Object.keys(o).sort((a, b) => (a === 'Sem grupo') - (b === 'Sem grupo') || a.localeCompare(b, 'pt-BR'));
  const soma = (obj, mes, k) => Object.values(obj).reduce((t, c) => t + (mes ? (c[mes] ? c[mes][k] : 0) : Object.values(c).reduce((u, x) => u + x[k], 0)), 0);
  const fmt = (v, neg) => v ? '<span class="' + (v < 0 ? 'fu-neg' : '') + '">' + reais(v) + '</span>' : '<span class="muted">—</span>';

  function tabelaMensal() {
    const meses = FU.meses(ST.ano), T = arvore(), h = FU.hoje().slice(0, 7);
    const cab = '<tr><th>Conta</th>' + meses.map(m => '<th class="amount"' + (m > h ? ' style="opacity:.55"' : '') + '>' + FU.rotMes(m) + '</th>').join('') + '<th class="amount">Total</th></tr>';
    const linha = (cls, nome, vals, tot, extra) => '<tr class="' + cls + '"' + (extra || '') + '><td>' + nome + '</td>' + vals.map(v => '<td class="amount">' + fmt(v) + '</td>').join('') + '<td class="amount"><b>' + fmt(tot) + '</b></td></tr>';
    let html = '', totR = meses.map(() => 0), totD = meses.map(() => 0);
    ['receita', 'despesa'].forEach(tipo => {
      html += '<tr class="fu-sec"><td colspan="' + (meses.length + 2) + '">' + (tipo === 'receita' ? '1. RECEITAS' : '2. DESPESAS') + '</td></tr>';
      ord(T[tipo]).forEach(g => {
        const G = T[tipo][g], vals = meses.map(m => soma(G, m, 'r')); vals.forEach((v, i) => { (tipo === 'receita' ? totR : totD)[i] += v; });
        const k = tipo + '|' + g, fechado = ST.fechados[k];
        html += linha('fu-sub fu-grp', '<button class="linkbtn" data-dre-g="' + esc(k) + '" style="padding:0;color:inherit">' + (fechado ? '▸ ' : '▾ ') + esc(g) + '</button>', vals, vals.reduce((a, b) => a + b, 0));
        if (!fechado) ord(G).forEach(c => { const v = meses.map(m => G[c][m] ? G[c][m].r : 0); html += linha('fu-cat', esc(c), v, v.reduce((a, b) => a + b, 0)); });
      });
      const t = tipo === 'receita' ? totR : totD;
      html += linha('fu-tot', 'Total de ' + (tipo === 'receita' ? 'receitas' : 'despesas'), t, t.reduce((a, b) => a + b, 0));
    });
    const res = totR.map((v, i) => v - totD[i]);
    html += linha('fu-tot', '<b>RESULTADO (receitas − despesas)</b>', res, res.reduce((a, b) => a + b, 0));
    return '<div class="tablewrap fu-dre"><table><thead>' + cab + '</thead><tbody>' + html + '</tbody></table></div>';
  }
  /* V1.31: Aplicação — Fundo de Obras (fora do resultado; depósitos e resgates são transferências da conta corrente) */
  function fundoMeses() { const F = ST.fundo; return F && F.saldo_inicial_data ? (F.meses || []).filter(m => m.saldo_inicial_centavos != null) : []; }
  const pctRend = (rend, base) => base ? (rend / base * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%' : '—';
  function tabelaFundo(filtroMes) {
    const F = ST.fundo; if (!F) return '';
    if (!F.saldo_inicial_data) return '<div class="card" style="margin-top:16px"><div class="cardhead"><h2>Aplicação — Fundo de Obras</h2></div><div class="empty">O saldo inicial da aplicação ainda não foi informado.</div></div>';
    const h = FU.hoje().slice(0, 7), todos = FU.meses(ST.ano), porMes = {}; (F.meses || []).forEach(m => { porMes[m.mes] = m; });
    const meses = filtroMes ? todos.filter(filtroMes) : todos, val = (m, k) => porMes[m] && porMes[m].saldo_inicial_centavos != null ? Number(porMes[m][k] || 0) : null;
    const reais_ = v => v == null ? '<span class="muted">—</span>' : v ? reais(v) : '<span class="muted">—</span>';
    const passados = meses.filter(m => m <= h && val(m, 'saldo_inicial_centavos') != null), pri = passados[0], ult = passados[passados.length - 1];
    const somaK = k => passados.reduce((t, m) => t + val(m, k), 0);
    const linha = (cls, nome, f, tot) => '<tr class="' + cls + '"><td>' + nome + '</td>' + meses.map(m => '<td class="amount"' + (m > h ? ' style="opacity:.55"' : '') + '>' + f(m) + '</td>').join('') + '<td class="amount"><b>' + tot + '</b></td></tr>';
    const rows = linha('fu-sub', 'Saldo inicial', m => reais_(val(m, 'saldo_inicial_centavos')), pri ? reais(val(pri, 'saldo_inicial_centavos')) : '—') +
      linha('fu-cat', '(+) Depósitos (da conta corrente)', m => reais_(val(m, 'depositos_centavos')), reais(somaK('depositos_centavos'))) +
      linha('fu-cat', '(+) Rendimentos', m => reais_(val(m, 'rendimento_centavos')), reais(somaK('rendimento_centavos'))) +
      linha('fu-cat', '(−) Resgates (para a conta corrente)', m => { const v = val(m, 'resgates_centavos'); return v ? '<span class="fu-neg">' + reais(v) + '</span>' : reais_(v); }, somaK('resgates_centavos') ? '<span class="fu-neg">' + reais(somaK('resgates_centavos')) + '</span>' : '—') +
      linha('fu-tot', '(=) Saldo final', m => reais_(val(m, 'saldo_final_centavos')), ult ? reais(val(ult, 'saldo_final_centavos')) : '—') +
      linha('fu-cat', 'Rendimento do mês (%)', m => { const b = val(m, 'saldo_inicial_centavos'), r = val(m, 'rendimento_centavos'); return b && r ? pctRend(r, b) : '<span class="muted">—</span>'; }, pri ? pctRend(somaK('rendimento_centavos'), val(pri, 'saldo_inicial_centavos')) : '—');
    return '<div class="card" style="margin-top:16px"><div class="cardhead"><h2>Aplicação — Fundo de Obras</h2></div>' +
      '<div class="tablewrap fu-dre"><table' + (meses.length < 3 ? ' style="min-width:420px"' : '') + '><thead><tr><th>Fundo</th>' + meses.map(m => '<th class="amount"' + (m > h ? ' style="opacity:.55"' : '') + '>' + FU.rotMes(m) + '</th>').join('') + '<th class="amount">' + (meses.length > 1 ? 'Período' : 'Total') + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="smallnote">Os depósitos e resgates são transferências entre a conta corrente e a aplicação; por isso ficam fora do resultado acima. Os rendimentos vêm do extrato da aplicação informado pelo síndico (mês sem extrato aparece como —).</p></div>';
  }
  function filtroPeriodo() {
    const h = FU.hoje().slice(0, 7);
    if (ST.periodo === 'ate_hoje') return [m => m <= h, 'Jul/' + ST.ano + ' até ' + FU.rotMes(h > (ST.ano + 1) + '-06' ? (ST.ano + 1) + '-06' : h)];
    if (ST.periodo === 'exercicio') return [null, 'Exercício Jul/' + ST.ano + ' – Jun/' + (ST.ano + 1)];
    return [m => m === ST.periodo, FU.rotMes(ST.periodo)];
  }
  function tabelaComparativa() {
    const [f] = filtroPeriodo(), T = arvore(f);
    const pct = (r, p) => p ? Math.round(r / p * 100) + '%' : '—';
    const linha = (cls, nome, p, r, tipo, extra) => { const dif = r - p, ruim = tipo === 'despesa' ? dif > 0 : dif < 0;
      return '<tr class="' + cls + '"' + (extra || '') + '><td>' + nome + '</td><td class="amount">' + fmt(p) + '</td><td class="amount">' + fmt(r) + '</td><td class="amount ' + (dif && ruim ? 'fu-neg' : dif ? 'fu-pos' : '') + '">' + (dif ? (dif > 0 ? '+' : '−') + ' ' + reais(Math.abs(dif)) : '—') + '</td><td class="amount">' + pct(r, p) + '</td></tr>'; };
    let html = '', tr = { receita: [0, 0], despesa: [0, 0] };
    ['receita', 'despesa'].forEach(tipo => {
      html += '<tr class="fu-sec"><td colspan="5">' + (tipo === 'receita' ? '1. RECEITAS' : '2. DESPESAS') + '</td></tr>';
      ord(T[tipo]).forEach(g => { const G = T[tipo][g], p = soma(G, null, 'p'), r = soma(G, null, 'r'); tr[tipo][0] += p; tr[tipo][1] += r;
        const k = tipo + '|' + g, fechado = ST.fechados[k];
        html += linha('fu-sub fu-grp', '<button class="linkbtn" data-dre-g="' + esc(k) + '" style="padding:0;color:inherit">' + (fechado ? '▸ ' : '▾ ') + esc(g) + '</button>', p, r, tipo);
        if (!fechado) ord(G).forEach(c => { const v = Object.values(G[c]); html += linha('fu-cat', esc(c), v.reduce((t, x) => t + x.p, 0), v.reduce((t, x) => t + x.r, 0), tipo); }); });
      html += linha('fu-tot', 'Total de ' + (tipo === 'receita' ? 'receitas' : 'despesas'), tr[tipo][0], tr[tipo][1], tipo);
    });
    html += linha('fu-tot', '<b>RESULTADO (receitas − despesas)</b>', tr.receita[0] - tr.despesa[0], tr.receita[1] - tr.despesa[1], 'receita');
    return '<div class="tablewrap fu-dre"><table style="min-width:620px"><thead><tr><th>Conta</th><th class="amount">Previsto</th><th class="amount">Realizado</th><th class="amount">Diferença</th><th class="amount">% do previsto</th></tr></thead><tbody>' + html + '</tbody></table></div>';
  }
  function resumo() {
    const h = FU.hoje().slice(0, 7), T = arvore(m => m <= h), r = Object.values(T.receita).reduce((t, G) => t + soma(G, null, 'r'), 0), d = Object.values(T.despesa).reduce((t, G) => t + soma(G, null, 'r'), 0);
    const p = Object.values(T.despesa).reduce((t, G) => t + soma(G, null, 'p'), 0);
    return '<div class="grid stats">' + cardStat('Receitas realizadas', reais(r), 'Exercício até ' + FU.rotMes(h), 'positive') + cardStat('Despesas realizadas', reais(d), 'Exercício até ' + FU.rotMes(h), 'negative') +
      cardStat('Resultado', reais(r - d), 'Receitas menos despesas', r - d < 0 ? 'negative' : 'positive') + cardStat('Despesas × previsto', p ? Math.round(d / p * 100) + '%' : '—', p ? 'Previsto até agora: ' + reais(p) : 'Sem previsão cadastrada') +
      (() => { const fm = fundoMeses().filter(m => m.mes <= h), u = fm[fm.length - 1]; return u ? cardStat('Fundo de Obras', reais(u.saldo_final_centavos), 'Saldo da aplicação em ' + FU.rotMes(u.mes)) : ''; })() + '</div>';
  }
  function pagina() {
    const sub = 'Demonstração do resultado: receitas menos despesas por grupo e categoria (regime de caixa).';
    const bt = '<button class="btn secondary" id="dre-print">Imprimir</button>';
    if (!window.APP || !APP.on) return head('Financeiro', 'DRE') + FU.abas() + '<div class="notice">Disponível após o login.</div>';   // V1.29: todos os perfis consultam
    if (!ST.vis()) return head('Financeiro', sub) + FU.abas() + FU.oculto('', 'Os valores do DRE', 'dre-mostrar');
    if (!ST.ok && !ST.carregando) carregar();
    if (!ST.ok) return head('Financeiro', sub) + FU.abas() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (ST.erro) return head('Financeiro', sub) + FU.abas() + '<div class="card"><div class="empty">' + esc(ST.erro) + '<br><button class="linkbtn" id="dre-retry">Tentar de novo</button></div></div>';
    const per = ST.modo === 'comparativo' ? '<label style="font-size:13px;color:var(--muted)">Período<select class="field" id="dre-per">' +
      [['ate_hoje', 'Exercício até hoje'], ['exercicio', 'Exercício inteiro']].concat(FU.meses(ST.ano).map(m => [m, FU.rotMes(m)])).map(o => '<option value="' + o[0] + '"' + (ST.periodo === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' : '';
    return head('Financeiro', sub, bt) + FU.abas() + resumo() +
      '<div class="card"><div class="toolbar"><select class="field" id="dre-ano">' + FU.opcoesExercicio(ST.ano) + '</select>' +
      '<div class="cf-tabs" style="margin:0;border:0">' + [['mensal', 'Mês a mês'], ['comparativo', 'Previsto × realizado']].map(o => '<button data-dre-modo="' + o[0] + '"' + (ST.modo === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>').join('') + '</div>' + per +
      '<button class="linkbtn" id="dre-ocultar" style="margin-left:auto">🔒 Ocultar valores</button></div>' +
      (ST.linhas.length ? (ST.modo === 'mensal' ? tabelaMensal() : tabelaComparativa()) : '<div class="empty">Sem lançamentos nem previsão neste exercício.</div>') +
      (ST.modo === 'mensal' ? tabelaFundo() : tabelaFundo(filtroPeriodo()[0])) +
      '<p class="smallnote">Regime de caixa (data do lançamento no livro-caixa). Estornos reduzem a própria categoria no mês em que foram feitos. A movimentação da aplicação (fundo de reserva) não entra no resultado: ela aparece à parte, em “Aplicação — Fundo de Obras”. Previsto = itens da previsão orçamentária + contas a pagar e a receber pelo vencimento. Toque no nome de um grupo para recolher.</p></div>';
  }
  function imprimir() {
    const titulo = ST.modo === 'mensal' ? 'DRE — Exercício Jul/' + ST.ano + ' a Jun/' + (ST.ano + 1) + ' (realizado)' : 'DRE — Previsto × realizado — ' + filtroPeriodo()[1];
    const salva = ST.fechados; ST.fechados = {};
    const corpo = ((ST.modo === 'mensal' ? tabelaMensal() : tabelaComparativa()) + (ST.modo === 'mensal' ? tabelaFundo() : tabelaFundo(filtroPeriodo()[0])).replace(/<div class="card"[^>]*><div class="cardhead"><h2>([^<]*)<\/h2><\/div>/, '<h3 style="margin:16px 0 6px">$1</h3>')).replace(/<button[^>]*>([▸▾] )?/g, '').replace(/<\/button>/g, '');
    ST.fechados = salva;
    let corpoP = corpo.replace(/<h3 style="[^"]*">/g, '<h2>').replace(/<\/h3>/g, '</h2>');
    if (ST.modo === 'mensal') corpoP = corpoP.replace(/R\$(\s|&nbsp;)/g, '');   // 14 colunas: sem o "R$" em cada célula
    FU.imprimir(titulo, corpoP, {
      sub: 'Demonstração do resultado · regime de caixa' + (ST.modo === 'mensal' ? ' · valores em R$' : ''), paisagem: ST.modo === 'mensal', compacto: ST.modo === 'mensal',
      nota: 'Regime de caixa. A movimentação da aplicação (fundo de reserva) fica fora do resultado e aparece à parte, em “Aplicação — Fundo de Obras”. Valores do livro-caixa do sistema.' });
  }
  function bind() {
    const mo = $('dre-mostrar'); if (mo) mo.onclick = () => { ST.visivel = true; ST.ok = false; render(); };
    const oc = $('dre-ocultar'); if (oc) oc.onclick = () => { ST.visivel = false; ST.limpa(); render(); };
    const rt = $('dre-retry'); if (rt) rt.onclick = recarregar;
    const an = $('dre-ano'); if (an) an.onchange = () => { ST.ano = Number(an.value); ST.periodo = 'ate_hoje'; recarregar(); };
    const pe = $('dre-per'); if (pe) pe.onchange = () => { ST.periodo = pe.value; render(); };
    const pr = $('dre-print'); if (pr) pr.onclick = imprimir;
    document.querySelectorAll('[data-dre-modo]').forEach(b => { b.onclick = () => { ST.modo = b.dataset.dreModo; render(); }; });
    document.querySelectorAll('[data-dre-g]').forEach(b => { b.onclick = () => { ST.fechados[b.dataset.dreG] = !ST.fechados[b.dataset.dreG]; render(); }; });
  }
  FU.pagina('dre', 'DRE', pagina, bind);
  window.drePage = pagina;
})();
