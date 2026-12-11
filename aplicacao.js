/* V1.19 — Movimentação da aplicação (aba do Financeiro).
   Saldo final do mês = saldo inicial + depósitos − resgates + rendimento. Depósitos e resgates vêm sozinhos do livro-caixa
   (categorias dos grupos marcados como "movimentação da aplicação" — hoje, Fundo de Reserva e Aplicações); o síndico informa
   o rendimento do mês e o saldo do extrato da aplicação, que concilia o mês. Regras no banco: migração 20261207_014. */
(function () {
  'use strict';
  const FU = window.FinUtil, $ = id => document.getElementById(id), H = () => window.CXH;
  const { esc, reais, fmtData } = FU;
  const ST = window.APLIC = { visivel: null, uid: null, ok: false, carregando: false, erro: '', seq: 0, dados: null, aberto: null, aviso: '', ano: FU.exercicio() };
  ST.limpa = () => { ST.seq++; Object.assign(ST, { ok: false, carregando: false, erro: '', dados: null, aviso: '' }); };
  FU.priv(ST, 'aplicacao');
  const STATUS = { conciliado: ['✔ Conciliado', 'green'], pendente: ['⚠ Pendente', 'amber'], divergente: ['✖ Divergente', 'red'], sem_saldo_inicial: ['—', ''] };

  async function carregar() {
    const seq = ++ST.seq; ST.carregando = true;
    try {
      const r = await APP.sb.rpc('movimentacao_aplicacao', { p_ini: ST.ano + '-07-01', p_fim: (ST.ano + 1) + '-06-01' }); if (r.error) throw r.error;
      if (seq !== ST.seq) return; Object.assign(ST, { dados: r.data, ok: true, carregando: false, erro: '' });
    } catch (e) { if (seq !== ST.seq) return; Object.assign(ST, { erro: H().msg(e), ok: true, carregando: false }); }
    if (page === 'aplicacao') render();
  }
  const recarregar = () => { ST.ok = false; render(); };

  function corpo() {
    const d = ST.dados, a = FU.adm(), h = FU.hoje().slice(0, 7);
    if (!d.saldo_inicial_data) return '<div class="card"><div class="empty">' + (a ? 'Informe o saldo da aplicação no início do controle (por exemplo, 01/07/2026) em “Saldo inicial”.' : 'O síndico ainda não informou o saldo inicial da aplicação.') + '</div></div>';
    const ms = d.meses.filter(m => m.status !== 'sem_saldo_inicial'), atuais = ms.filter(m => m.mes <= h), ult = atuais[atuais.length - 1] || ms[0];
    const soma = f => ms.filter(m => m.mes <= h).reduce((t, m) => t + Number(m[f] || 0), 0);
    const stats = '<div class="grid stats">' + cardStat('Saldo da aplicação', ult ? reais(ult.saldo_final_centavos) : '—', ult ? 'Fim de ' + FU.rotMes(ult.mes) + (ult.status === 'conciliado' ? ' · conciliado' : ult.status === 'pendente' ? ' · sem extrato' : '') : '', 'positive') +
      cardStat('Rendimentos no exercício', reais(soma('rendimento_centavos')), 'Informados pelo extrato', 'positive') +
      cardStat('Depósitos (aplicações)', reais(soma('depositos_centavos')), 'Saídas da conta corrente para a aplicação') +
      cardStat('Resgates', reais(soma('resgates_centavos')), 'Da aplicação para a conta corrente') + '</div>';
    const linhas = d.meses.map(m => {
      if (m.status === 'sem_saldo_inicial') return '<tr class="muted"><td>' + FU.rotMes(m.mes) + '</td><td colspan="' + (a ? 7 : 6) + '">antes do saldo inicial</td></tr>';
      const st = STATUS[m.status] || STATUS.pendente, futuro = m.mes > h, ab = ST.aberto === m.mes;
      const det = ab ? '<tr><td colspan="' + (a ? 8 : 7) + '" style="background:#f4f8f7">' + (m.itens.length ? m.itens.map(x => '<div class="rowmeta">' + fmtData(x.data) + ' · ' + esc(x.descricao) + ' · ' + (Number(x.deposito_centavos) ? 'depósito ' + reais(x.deposito_centavos) : 'resgate ' + reais(x.resgate_centavos)) + '</div>').join('') : '<div class="rowmeta">Sem transferências no livro-caixa neste mês.</div>') + (m.observacao ? '<div class="rowmeta">Obs.: ' + esc(m.observacao) + '</div>' : '') + '</td></tr>' : '';
      return '<tr' + (futuro ? ' class="muted"' : '') + '><td><button class="linkbtn" data-ap-ver="' + m.mes + '">' + (ab ? '▾ ' : '▸ ') + FU.rotMes(m.mes) + '</button></td><td class="amount">' + reais(m.saldo_inicial_centavos) + '</td>' +
        '<td class="amount">' + (Number(m.depositos_centavos) ? reais(m.depositos_centavos) : '—') + '</td><td class="amount">' + (Number(m.resgates_centavos) ? reais(m.resgates_centavos) : '—') + '</td>' +
        '<td class="amount fu-pos">' + (Number(m.rendimento_centavos) ? reais(m.rendimento_centavos) : '—') + '</td><td class="amount"><b>' + reais(m.saldo_final_centavos) + '</b>' + (m.status === 'divergente' ? '<div class="rowmeta">extrato ' + reais(m.saldo_extrato_centavos) + '</div>' : '') + '</td>' +
        '<td>' + (futuro ? '<span class="muted">—</span>' : '<span class="pill ' + st[1] + '" style="white-space:nowrap">' + st[0] + '</span>') + '</td>' +
        (a ? '<td>' + (futuro ? '' : '<button class="linkbtn" data-ap-mes="' + m.mes + '">' + (m.saldo_extrato_centavos == null && !Number(m.rendimento_centavos) ? 'Informar extrato' : 'Alterar') + '</button>') + '</td>' : '') + '</tr>' + det;
    }).join('');
    return stats + '<div class="card"><div class="toolbar"><select class="field" id="ap-ano">' + FU.opcoesExercicio(ST.ano) + '</select><span class="smallnote" style="margin:0">Saldo inicial: ' + reais(d.saldo_inicial_centavos) + ' em ' + fmtData(d.saldo_inicial_data) + '</span>' +
      '<button class="linkbtn" id="ap-ocultar" style="margin-left:auto">🔒 Ocultar valores</button></div><div class="tablewrap fu-num"><table><thead><tr><th>Mês</th><th class="amount">Saldo inicial</th><th class="amount">Depósitos</th><th class="amount">Resgates</th><th class="amount">Rendimento</th><th class="amount">Saldo final</th><th>Extrato</th>' + (a ? '<th>Ação</th>' : '') + '</tr></thead><tbody>' + linhas + '</tbody></table></div>' +
      '<p class="smallnote">Depósitos e resgates vêm do livro-caixa: lançamentos nas categorias do grupo marcado como “movimentação da aplicação” (aba Categorias). Eles não entram no DRE. O mês fica conciliado quando o saldo do extrato da aplicação é igual ao saldo final calculado.</p></div>';
  }
  function pagina() {
    const a = FU.adm(), sub = 'Fundo de reserva aplicado: depósitos, resgates, rendimentos e conciliação mês a mês.';
    const bt = a ? '<button class="btn secondary" id="ap-ini">Saldo inicial</button>' : '';
    if (!FU.equipe()) return head('Financeiro', 'Aplicação') + FU.abas() + '<div class="notice">Acesso restrito ao síndico e ao conselho.</div>';
    if (!ST.vis()) return head('Financeiro', sub) + FU.abas() + FU.oculto('', 'Os valores da aplicação', 'ap-mostrar');
    if (!ST.ok && !ST.carregando) carregar();
    if (!ST.ok) return head('Financeiro', sub, bt) + FU.abas() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (ST.erro) return head('Financeiro', sub, bt) + FU.abas() + '<div class="card"><div class="empty">' + esc(ST.erro) + '<br><button class="linkbtn" id="ap-retry">Tentar de novo</button></div></div>';
    return head('Financeiro', sub, bt) + FU.abas() + FU.aviso(ST, 'ap-aviso-x') + corpo();
  }
  function formMes(mes) {
    const m = ST.dados.meses.find(x => x.mes === mes); if (!m) return;
    H().modal('<div class="cardhead"><h2>Aplicação — ' + FU.rotMes(mes) + '</h2><button class="linkbtn" id="ap-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0">Saldo inicial ' + reais(m.saldo_inicial_centavos) + ' + depósitos ' + reais(m.depositos_centavos) + ' − resgates ' + reais(m.resgates_centavos) + '</p>' +
      '<form id="ap-f" class="formgrid"><label>Rendimento líquido do mês (R$)<input class="field" id="ap-r" inputmode="decimal" value="' + FU.centCampo(m.rendimento_centavos || 0) + '"></label>' +
      '<label>Saldo do extrato no fim do mês (R$)<input class="field" id="ap-e" inputmode="decimal" placeholder="deixe vazio se ainda não tem" value="' + (m.saldo_extrato_centavos == null ? '' : FU.centCampo(m.saldo_extrato_centavos)) + '"></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="ap-o" maxlength="300" value="' + esc(m.observacao || '') + '"></label>' +
      '<p class="smallnote full" id="ap-calc"></p><p id="ap-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="ap-ok">Salvar</button></div></form>');
    $('ap-x').onclick = H().fechar;
    const lerR = () => { const t = $('ap-r').value.trim(); if (!t) return 0; const neg = t.startsWith('-'), v = window.parseCentavos(neg ? t.slice(1) : t); return v === null ? null : (neg ? -v : v); };
    const calc = () => { const r = lerR(); if (r === null) { $('ap-calc').textContent = ''; return; } const f = Number(m.saldo_inicial_centavos) + Number(m.depositos_centavos) - Number(m.resgates_centavos) + r; const e = window.parseCentavos($('ap-e').value);
      $('ap-calc').textContent = 'Saldo final calculado: ' + reais(f) + (e === null ? '' : e === f ? ' — confere com o extrato ✔' : ' — diferença de ' + reais(Math.abs(f - e)) + ' para o extrato'); };
    ['ap-r', 'ap-e'].forEach(id => $(id).addEventListener('input', calc)); calc();
    $('ap-f').onsubmit = ev => { ev.preventDefault(); const r = lerR(), et = $('ap-e').value.trim(), e = et ? window.parseCentavos(et) : null;
      if (r === null) return ($('ap-erro').textContent = 'Rendimento inválido. Exemplo: 138,77 (use − para valor negativo).');
      if (et && e === null) return ($('ap-erro').textContent = 'Saldo do extrato inválido.');
      H().ocupado($('ap-ok'), async () => { const q = await APP.sb.rpc('registrar_mes_aplicacao', { p_competencia: mes + '-01', p_rendimento_centavos: r, p_saldo_extrato_centavos: e, p_observacao: $('ap-o').value.trim() || null });
        if (q.error) return ($('ap-erro').textContent = H().msg(q.error)); ST.aviso = ''; H().fechar(); recarregar(); }); };
  }
  function formInicial() {
    const d = ST.dados || {};
    H().modal('<div class="cardhead"><h2>Saldo inicial da aplicação</h2><button class="linkbtn" id="ap-x">Fechar ×</button></div>' +
      '<form id="ap-f" class="formgrid"><label>Mês de início<input class="field" type="month" id="ap-m" required value="' + esc(d.saldo_inicial_data ? String(d.saldo_inicial_data).slice(0, 7) : FU.exercicio() + '-07') + '"></label>' +
      '<label>Saldo no dia 1º (R$)<input class="field" id="ap-v" inputmode="decimal" required value="' + (d.saldo_inicial_data ? FU.centCampo(d.saldo_inicial_centavos) : '') + '"></label>' +
      '<p class="smallnote full">Use o saldo do extrato da aplicação no primeiro dia do mês. Os meses seguintes partem dele.</p><p id="ap-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="ap-ok">Salvar</button></div></form>');
    $('ap-x').onclick = H().fechar;
    $('ap-f').onsubmit = ev => { ev.preventDefault(); const v = window.parseCentavos($('ap-v').value); if (v === null) return ($('ap-erro').textContent = 'Valor inválido.');
      H().ocupado($('ap-ok'), async () => { const q = await APP.sb.rpc('definir_saldo_inicial_aplicacao', { p_data: $('ap-m').value + '-01', p_valor_centavos: v }); if (q.error) return ($('ap-erro').textContent = H().msg(q.error)); H().fechar(); recarregar(); }); };
  }
  function bind() {
    const mo = $('ap-mostrar'); if (mo) mo.onclick = () => { ST.visivel = true; ST.ok = false; render(); };
    const oc = $('ap-ocultar'); if (oc) oc.onclick = () => { ST.visivel = false; ST.limpa(); render(); };
    const rt = $('ap-retry'); if (rt) rt.onclick = recarregar;
    const ax = $('ap-aviso-x'); if (ax) ax.onclick = () => { ST.aviso = ''; render(); };
    const an = $('ap-ano'); if (an) an.onchange = () => { ST.ano = Number(an.value); recarregar(); };
    document.querySelectorAll('[data-ap-ver]').forEach(b => { b.onclick = () => { ST.aberto = ST.aberto === b.dataset.apVer ? null : b.dataset.apVer; render(); }; });
    if (FU.adm()) { const ini = $('ap-ini'); if (ini) ini.onclick = formInicial; document.querySelectorAll('[data-ap-mes]').forEach(b => { b.onclick = () => formMes(b.dataset.apMes); }); }
  }
  FU.pagina('aplicacao', 'Aplicação', pagina, bind);
  window.aplicacaoPage = pagina;
})();
