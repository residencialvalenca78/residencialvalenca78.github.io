/* V1.19 — Previsão orçamentária (aba do Financeiro), no modelo da planilha "Previsão Orçamentária".
   Por mês: receitas previstas (o que a cobrança arrecada) e despesas previstas (descrição, competência, vencimento, valor e categoria).
   As contas a pagar e as contas a receber avulsas entram sozinhas no mês do vencimento (marcadas "automático").
   Síndico inclui, edita, exclui e copia um mês para outro; conselho consulta. Regras no banco: migração 20261207_014. */
(function () {
  'use strict';
  const FU = window.FinUtil, $ = id => document.getElementById(id), H = () => window.CXH;
  const { esc, reais, fmtData } = FU;
  const ST = window.PREV = { visivel: null, uid: null, ok: false, carregando: false, erro: '', seq: 0, itens: [], pagar: [], receber: [], aviso: '', ano: FU.exercicio(), mes: FU.hoje().slice(0, 7) };
  ST.limpa = () => { ST.seq++; Object.assign(ST, { ok: false, carregando: false, erro: '', itens: [], pagar: [], pagarAplic: [], receber: [], aviso: '' }); };
  FU.priv(ST, 'previsao');

  async function carregar() {
    const seq = ++ST.seq; ST.carregando = true;
    try {
      const ini = ST.ano + '-07-01', fim = (ST.ano + 1) + '-07-01';
      const a = await APP.sb.from('previsao_itens').select('id,competencia,tipo,categoria,descricao,referencia,vencimento,valor_centavos,origem').gte('competencia', ini).lt('competencia', fim).order('competencia', { ascending: true }); if (a.error) throw a.error;
      const p = await APP.sb.from('contas_pagar').select('id,fornecedor,descricao,categoria,valor_centavos,vencimento,parcela,total_parcelas,status,paga_pela_aplicacao').gte('vencimento', ini).lt('vencimento', fim); if (p.error) throw p.error;
      const r = await APP.sb.from('contas_receber').select('id,pagador,descricao,categoria,valor_centavos,vencimento,parcela,total_parcelas,status').gte('vencimento', ini).lt('vencimento', fim); if (r.error) throw r.error;
      if (seq !== ST.seq) return;
      const pg = (p.data || []).filter(x => x.status !== 'cancelada');
      Object.assign(ST, { itens: a.data || [], pagar: pg.filter(x => !x.paga_pela_aplicacao), pagarAplic: pg.filter(x => x.paga_pela_aplicacao), receber: (r.data || []).filter(x => x.status !== 'cancelada'), ok: true, carregando: false, erro: '' });
    } catch (e) { if (seq !== ST.seq) return; Object.assign(ST, { erro: H().msg(e), ok: true, carregando: false }); }
    if (page === 'previsao') render();
  }
  const recarregar = () => { ST.ok = false; render(); };
  const ehAplic = (tipo, cat) => { const L = window.CATFIN && CATFIN.lista; if (!L) return cat === 'Fundo de reserva'; const c = L.find(x => x.tipo === tipo && x.pai_id && x.nome.toLowerCase() === String(cat).toLowerCase()); const g = c && L.find(x => x.id === c.pai_id); return !!(g && g.movimenta_aplicacao); };

  /* itens do mês, no mesmo formato: previsão + automáticos */
  function doMes(ym) {
    const it = ST.itens.filter(x => String(x.competencia).slice(0, 7) === ym).map(x => ({ id: x.id, tipo: x.tipo, cat: x.categoria, desc: x.descricao, ref: x.referencia, venc: x.vencimento, v: Number(x.valor_centavos), origem: x.origem }));
    const ap = ST.pagar.filter(x => String(x.vencimento).slice(0, 7) === ym).map(x => ({ tipo: 'despesa', cat: x.categoria, desc: x.fornecedor + ' — ' + x.descricao + (x.parcela ? ' (' + x.parcela + '/' + x.total_parcelas + ')' : ''), venc: x.vencimento, v: Number(x.valor_centavos), origem: 'auto', st: x.status === 'paga' ? 'paga' : '' }));
    const ar = ST.receber.filter(x => String(x.vencimento).slice(0, 7) === ym).map(x => ({ tipo: 'receita', cat: x.categoria, desc: x.pagador + ' — ' + x.descricao + (x.parcela ? ' (' + x.parcela + '/' + x.total_parcelas + ')' : ''), venc: x.vencimento, v: Number(x.valor_centavos), origem: 'auto', st: x.status === 'recebida' ? 'recebida' : '' }));
    return it.concat(ap, ar);
  }
  /* contas pagas pela aplicação: fora da previsão (não entram no rateio); só informativas */
  function blocoAplic(ym) {
    const xs = (ST.pagarAplic || []).filter(x => String(x.vencimento).slice(0, 7) === ym).sort((p, q) => String(p.vencimento).localeCompare(String(q.vencimento)));
    if (!xs.length) return '';
    return '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>Pagas pela aplicação (fora da previsão)</h2><b>' + reais(xs.reduce((t, x) => t + Number(x.valor_centavos), 0)) + '</b></div>' +
      '<p class="smallnote" style="margin-top:0">Saem do fundo aplicado: não entram nas despesas previstas nem no rateio dos moradores. Para mudar, edite a conta na aba Contas a pagar.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Descrição</th><th>Categoria</th><th>Vencimento</th><th class="amount">Valor</th></tr></thead><tbody>' +
      xs.map(x => '<tr><td><strong>' + esc(x.fornecedor + ' — ' + x.descricao + (x.parcela ? ' (' + x.parcela + '/' + x.total_parcelas + ')' : '')) + '</strong>' + (x.status === 'paga' ? ' <span class="pill green">paga</span>' : '') + '</td><td>' + esc(x.categoria) + '</td><td>' + fmtData(x.vencimento) + '</td><td class="amount">' + reais(x.valor_centavos) + '</td></tr>').join('') +
      '</tbody></table></div></div>';
  }
  const tot = (l, tipo) => l.filter(x => x.tipo === tipo).reduce((t, x) => t + x.v, 0);
  function resumoAnual() {
    const meses = FU.meses(ST.ano);
    let tr = 0, td = 0;
    const linhas = meses.map(ym => { const l = doMes(ym), r = tot(l, 'receita'), d = tot(l, 'despesa'), apl = l.filter(x => x.tipo === 'despesa' && ehAplic('despesa', x.cat)).reduce((t, x) => t + x.v, 0); tr += r; td += d;
      return '<tr' + (ym === ST.mes ? ' style="background:#eef6f5"' : '') + '><td><button class="linkbtn" data-pv-mes="' + ym + '">' + FU.rotMes(ym) + '</button></td><td class="amount fu-pos">' + (r ? reais(r) : '—') + '</td><td class="amount fu-neg">' + (d ? reais(d) : '—') + (apl ? '<div class="rowmeta">aplicação ' + reais(apl) + '</div>' : '') + '</td>' +
        '<td class="amount ' + (r - d < 0 ? 'fu-neg' : '') + '"><b>' + (r || d ? reais(r - d) : '—') + '</b></td><td class="muted">' + l.length + '</td></tr>'; }).join('');
    return '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>Exercício Jul/' + ST.ano + ' – Jun/' + (ST.ano + 1) + '</h2></div><div class="tablewrap fu-num"><table><thead><tr><th>Mês</th><th class="amount">Receitas previstas</th><th class="amount">Despesas previstas</th><th class="amount">Resultado</th><th>Itens</th></tr></thead><tbody>' + linhas +
      '</tbody><tfoot><tr class="fu-tot"><td>Total</td><td class="amount fu-pos">' + reais(tr) + '</td><td class="amount fu-neg">' + reais(td) + '</td><td class="amount ' + (tr - td < 0 ? 'fu-neg' : '') + '">' + reais(tr - td) + '</td><td></td></tr></tfoot></table></div></div>';
  }
  function bloco(l, tipo, a) {
    const xs = l.filter(x => x.tipo === tipo).sort((p, q) => String(p.venc || '9').localeCompare(String(q.venc || '9')) || p.desc.localeCompare(q.desc));
    const t = tot(l, tipo);
    return '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>' + (tipo === 'receita' ? 'Receitas previstas' : 'Despesas previstas') + '</h2><b class="' + (tipo === 'receita' ? 'fu-pos' : 'fu-neg') + '">' + reais(t) + '</b></div>' +
      (xs.length ? '<div class="tablewrap"><table><thead><tr><th>Descrição</th><th>Categoria</th><th>Compet.</th><th>Vencimento</th><th class="amount">Valor</th>' + (a ? '<th></th>' : '') + '</tr></thead><tbody>' +
        xs.map(x => '<tr><td><strong>' + esc(x.desc) + '</strong>' + (x.origem === 'auto' ? ' <span class="pill">automático</span>' : x.origem === 'planilha' ? ' <span class="pill" title="Importado da planilha">planilha</span>' : '') + (x.st ? ' <span class="pill green">' + x.st + '</span>' : '') +
          (ehAplic(tipo, x.cat) ? '<div class="rowmeta">movimentação da aplicação (fora do DRE)</div>' : '') + '</td><td>' + esc(x.cat) + '</td><td>' + esc(x.ref || '') + '</td><td>' + (x.venc ? fmtData(x.venc) : '—') + '</td><td class="amount">' + reais(x.v) + '</td>' +
          (a ? '<td>' + (x.id ? '<button class="linkbtn" data-pv-edit="' + esc(x.id) + '">Editar</button> <button class="linkbtn" data-pv-del="' + esc(x.id) + '">Excluir</button>' : '<span class="muted" style="font-size:12px">pela aba ' + (tipo === 'despesa' ? 'Contas a pagar' : 'Contas a receber') + '</span>') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div>'
        : '<div class="empty">Nenhuma ' + (tipo === 'receita' ? 'receita' : 'despesa') + ' prevista neste mês.</div>') + '</div>';
  }
  function pagina() {
    const a = FU.adm(), sub = 'Receitas e despesas previstas por mês, no modelo da planilha. Base da comparação Previsto × realizado do DRE.';
    const bt = a ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn secondary" id="pv-copiar">Copiar mês</button><button class="btn" id="pv-novo">＋ Item previsto</button></div>' : '';
    if (!FU.equipe()) return head('Financeiro', 'Previsão') + FU.abas() + '<div class="notice">Acesso restrito ao síndico e ao conselho.</div>';
    if (!ST.vis()) return head('Financeiro', sub) + FU.abas() + FU.oculto('', 'Os valores da previsão', 'pv-mostrar');
    if (!ST.ok && !ST.carregando) carregar();
    if (!ST.ok) return head('Financeiro', sub, bt) + FU.abas() + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (ST.erro) return head('Financeiro', sub, bt) + FU.abas() + '<div class="card"><div class="empty">' + esc(ST.erro) + '<br><button class="linkbtn" id="pv-retry">Tentar de novo</button></div></div>';
    if (!FU.meses(ST.ano).includes(ST.mes)) ST.mes = ST.ano + '-07';
    const l = doMes(ST.mes), r = tot(l, 'receita'), d = tot(l, 'despesa');
    return head('Financeiro', sub, bt) + FU.abas() + FU.aviso(ST, 'pv-aviso-x') +
      '<div class="card" style="margin-bottom:18px"><div class="toolbar"><select class="field" id="pv-ano">' + FU.opcoesExercicio(ST.ano) + '</select>' +
      '<label style="font-size:13px;color:var(--muted)">Mês<select class="field" id="pv-mes">' + FU.meses(ST.ano).map(m => '<option value="' + m + '"' + (m === ST.mes ? ' selected' : '') + '>' + FU.rotMes(m) + '</option>').join('') + '</select></label>' +
      '<button class="linkbtn" id="pv-ocultar" style="margin-left:auto">🔒 Ocultar valores</button></div></div>' +
      '<div class="grid stats">' + cardStat('Receitas previstas', reais(r), FU.rotMes(ST.mes), 'positive') + cardStat('Despesas previstas', reais(d), FU.rotMes(ST.mes), 'negative') +
      cardStat('Resultado previsto', reais(r - d), 'Receitas menos despesas', r - d < 0 ? 'negative' : '') + cardStat('Itens', String(l.length), l.filter(x => x.origem === 'auto').length + ' automáticos (contas a pagar/receber)') + '</div>' +
      bloco(l, 'receita', a) + bloco(l, 'despesa', a) + blocoAplic(ST.mes) + resumoAnual() +
      '<p class="smallnote">As contas a pagar e as contas a receber avulsas entram sozinhas no mês do vencimento: não as repita como item. Contas marcadas como pagas pela aplicação ficam fora da previsão. Itens da categoria do fundo de reserva são movimentação da aplicação e ficam fora do DRE.</p>';
  }
  function form(item) {
    const novo = !item, tipo0 = item ? item.tipo : 'despesa';
    const opc = (t, sel) => window.CATFIN && CATFIN.opcoes ? CATFIN.opcoes(t, sel) : H().CATEGORIAS.map(c => '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    H().modal('<div class="cardhead"><h2>' + (novo ? 'Novo item previsto' : 'Editar item previsto') + '</h2><button class="linkbtn" id="pv-x">Fechar ×</button></div>' +
      '<form id="pv-f" class="formgrid"><label>Tipo<select class="field" id="pv-t"><option value="despesa"' + (tipo0 === 'despesa' ? ' selected' : '') + '>Despesa</option><option value="receita"' + (tipo0 === 'receita' ? ' selected' : '') + '>Receita</option></select></label>' +
      '<label>Mês da previsão<input class="field" type="month" id="pv-m" required value="' + esc(item ? String(item.competencia).slice(0, 7) : ST.mes) + '"></label>' +
      '<label class="full">Descrição<input class="field" id="pv-d" maxlength="120" required value="' + esc(item ? item.descricao : '') + '"></label>' +
      '<label>Categoria<select class="field" id="pv-c">' + opc(tipo0, item ? item.categoria : null) + '</select></label>' +
      '<label>Valor (R$)<input class="field" id="pv-v" inputmode="decimal" required value="' + (item ? FU.centCampo(item.valor_centavos) : '') + '"></label>' +
      '<label>Competência da despesa (opcional)<input class="field" id="pv-r" maxlength="30" placeholder="Ex.: Outubro" value="' + esc(item && item.referencia || '') + '"></label>' +
      '<label>Vencimento (opcional)<input class="field" type="date" id="pv-ve" value="' + esc(item && item.vencimento || '') + '"></label>' +
      '<p id="pv-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="pv-ok">Salvar</button></div></form>');
    $('pv-x').onclick = H().fechar;
    $('pv-t').onchange = () => { $('pv-c').innerHTML = opc($('pv-t').value, null); };
    $('pv-f').onsubmit = ev => { ev.preventDefault(); const v = window.parseCentavos($('pv-v').value);
      if (!$('pv-d').value.trim()) return ($('pv-erro').textContent = 'Informe a descrição.');
      if (!v || v <= 0) return ($('pv-erro').textContent = 'Informe um valor maior que zero.');
      H().ocupado($('pv-ok'), async () => { const r = await APP.sb.rpc('salvar_item_previsao', { p_id: item ? item.id : null, p_competencia: $('pv-m').value + '-01', p_tipo: $('pv-t').value, p_categoria: $('pv-c').value,
          p_descricao: $('pv-d').value.trim(), p_referencia: $('pv-r').value.trim() || null, p_vencimento: $('pv-ve').value || null, p_valor_centavos: v });
        if (r.error) return ($('pv-erro').textContent = H().msg(r.error)); ST.mes = $('pv-m').value; ST.aviso = novo ? 'Item incluído.' : 'Item alterado.'; H().fechar(); recarregar(); }); };
  }
  function formCopiar() {
    const ms = FU.meses(ST.ano), prox = FU.somaMeses(ST.mes, 1);
    H().modal('<div class="cardhead"><h2>Copiar mês</h2><button class="linkbtn" id="pv-x">Fechar ×</button></div><form id="pv-f" class="formgrid">' +
      '<label>De<input class="field" type="month" id="pv-o" required value="' + ST.mes + '"></label><label>Para<input class="field" type="month" id="pv-de" required value="' + prox + '"></label>' +
      '<p class="smallnote full">Copia os itens (não os automáticos). O mês de destino precisa estar vazio; os vencimentos andam junto.</p><p id="pv-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="pv-ok">Copiar</button></div></form>');
    $('pv-x').onclick = H().fechar;
    $('pv-f').onsubmit = ev => { ev.preventDefault(); H().ocupado($('pv-ok'), async () => { const r = await APP.sb.rpc('copiar_previsao_mes', { p_origem: $('pv-o').value + '-01', p_destino: $('pv-de').value + '-01' });
      if (r.error) return ($('pv-erro').textContent = H().msg(r.error)); ST.mes = $('pv-de').value; ST.ano = FU.exercicio(ST.mes + '-01'); ST.aviso = r.data + ' itens copiados.'; H().fechar(); recarregar(); }); };
  }
  function bind() {
    const mo = $('pv-mostrar'); if (mo) mo.onclick = () => { ST.visivel = true; ST.ok = false; render(); };
    const oc = $('pv-ocultar'); if (oc) oc.onclick = () => { ST.visivel = false; ST.limpa(); render(); };
    const rt = $('pv-retry'); if (rt) rt.onclick = recarregar;
    const ax = $('pv-aviso-x'); if (ax) ax.onclick = () => { ST.aviso = ''; render(); };
    const an = $('pv-ano'); if (an) an.onchange = () => { ST.ano = Number(an.value); ST.mes = ST.ano + '-07'; recarregar(); };
    const me = $('pv-mes'); if (me) me.onchange = () => { ST.mes = me.value; render(); };
    document.querySelectorAll('[data-pv-mes]').forEach(b => { b.onclick = () => { ST.mes = b.dataset.pvMes; render(); window.scrollTo(0, 0); }; });
    if (!FU.adm()) return;
    const nv = $('pv-novo'); if (nv) nv.onclick = () => form(null);
    const cp = $('pv-copiar'); if (cp) cp.onclick = formCopiar;
    document.querySelectorAll('[data-pv-edit]').forEach(b => { b.onclick = () => form(ST.itens.find(x => x.id === b.dataset.pvEdit)); });
    document.querySelectorAll('[data-pv-del]').forEach(b => { b.onclick = async () => { const it = ST.itens.find(x => x.id === b.dataset.pvDel); if (!it || !confirm('Excluir "' + it.descricao + '" da previsão de ' + FU.rotMes(it.competencia) + '?')) return;
      const r = await APP.sb.rpc('excluir_item_previsao', { p_id: it.id }); ST.aviso = r.error ? H().msg(r.error) : 'Item excluído.'; recarregar(); }; });
  }
  FU.pagina('previsao', 'Previsão', pagina, bind);
  window.previsaoPage = pagina;
})();
