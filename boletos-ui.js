/* V1.23 — Aba "Boletos" (substitui "Boletos (teste)"). Só o síndico.
   Para cada mês com a cobrança LIBERADA: lista para emitir os boletos no site da CAIXA, linha digitável e PDF de cada boleto,
   link individual (abre sem login) e mensagem de WhatsApp para cada morador, e a situação: sem boleto, pronto, enviado, pago.
   O boleto real é emitido no banco; o app não gera boletos. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc, reais = c => H.reais(c), fmtData = H.fmtData;
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const nomeMes = ym => MESES[Number(String(ym).slice(5, 7)) - 1] + '/' + String(ym).slice(0, 4);
  const TIPOS = { cota_condominial: 'Taxa condominial', fundo_obras: 'Fundo de obras', agua: 'Água', gas: 'Gás', parcelada: 'Parcela', compensacao: 'Compensação', desconto: 'Desconto', multa: 'Multa', juros: 'Juros', rateio: 'Rateio', outro: 'Outro' };
  const BL = APP.bl = { mes: null, meses: [], links: [], cobrancas: [], itens: [], ok: false, carregando: false, erro: '', aviso: '', seq: 0, uid: null };
  const q = async c => { const r = await c; if (r.error) throw r.error; return r.data || []; };
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const linkDe = tok => urlApp() + '?c=' + encodeURIComponent(tok);
  const wa = t => 'https://wa.me/?text=' + encodeURIComponent(t);
  function limpa() { BL.seq++; Object.assign(BL, { ok: false, carregando: false, erro: '', links: [], cobrancas: [], itens: [] }); }

  /* ---------------- carga ---------------- */
  async function carregar() {
    const seq = ++BL.seq; BL.carregando = true; BL.erro = '';
    try {
      const ciclos = await q(APP.sb.from('ciclos_cobranca').select('competencia,vencimento,status').eq('status', 'liberado').order('competencia', { ascending: false }));
      const meses = ciclos.map(c => String(c.competencia).slice(0, 7));
      const mes = meses.includes(BL.mes) ? BL.mes : meses[0] || null;
      let links = [], cobrancas = [], itens = [];
      if (mes) {
        links = await rpc('links_cobranca_mes', { p_competencia: mes + '-01' }) || [];
        // o link do morador leva um endereço assinado do PDF, válido até o link expirar (sem login, ninguém lê o armazenamento)
        for (const x of links.filter(l => l.tem_boleto && !l.url_ok)) await assinar(x);
        cobrancas = await q(APP.sb.from('cobrancas').select('id,unidade_id,vencimento,valor_total_centavos,status').eq('competencia', mes + '-01'));
        itens = cobrancas.length ? await q(APP.sb.from('itens_cobranca').select('cobranca_id,tipo,descricao,valor_centavos').in('cobranca_id', cobrancas.map(c => c.id))) : [];
      }
      if (seq !== BL.seq) return;
      Object.assign(BL, { meses, mes, links, cobrancas, itens, ok: true, carregando: false });
    } catch (e) { if (seq !== BL.seq) return; Object.assign(BL, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'boletos') render();
  }
  async function assinar(x) {
    const seg = Math.max(3600, Math.floor((new Date(x.expira_em) - Date.now()) / 1000));
    const u = await APP.sb.storage.from('boletos').createSignedUrl(x.boleto_caminho, seg);
    if (u.error || !u.data) throw (u.error || new Error('Não foi possível preparar o endereço do boleto'));
    await rpc('salvar_url_boleto_link', { p_cobranca_id: x.cobranca_id, p_url: u.data.signedUrl }); x.url_ok = true;
  }
  function recarregar() { limpa(); render(); }

  /* ---------------- situação de cada boleto ---------------- */
  function situacao(x) {
    if (x.pago) return ['Pago', 'green'];
    if (x.enviado_em) return ['Enviado', 'green'];
    if (x.linha_digitavel || x.tem_boleto) return ['Pronto para enviar', 'amber'];
    return ['Sem boleto', ''];
  }
  const quando = ts => { const d = new Date(ts); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };

  /* ---------------- mensagem do morador (WhatsApp) ---------------- */
  function textoMorador(x) {
    const r = c => reais(c).replace(/ /g, ' ');
    return '*Edifício Valença — condomínio de ' + nomeMes(BL.mes) + '*\nApto ' + x.unidade + '\n\n' +
      'Valor: *' + r(x.valor_centavos) + '*\nVencimento: *' + fmtData(String(x.vencimento).slice(0, 10)) + '*' +
      (x.linha_digitavel ? '\n\nLinha digitável:\n```' + x.linha_digitavel + '```' : '') +
      '\n\nDemonstrativo e boleto:\n' + linkDe(x.token) +
      (BL.prest && BL.prest.token_publico ? '\n\n📊 Prestação de contas de ' + nomeMes(BL.prest.competencia.slice(0, 7)).toLowerCase() + ':\n' + urlApp() + '?p=' + encodeURIComponent(BL.prest.token_publico) : '');
  }
  // V1.30: prestação de contas do mês anterior ao do boleto (vai junto na mensagem e no link)
  const mesAnt = ym => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 2, 1)); return d.toISOString().slice(0, 7); };
  async function carregarPrest(mes) {
    BL.prest = 'carregando';
    const r = await APP.sb.from('prestacoes_contas').select('id,competencia,status,token_publico').eq('competencia', mesAnt(mes) + '-01');
    const p = r.error ? null : (r.data || [])[0];
    BL.prest = p && p.status === 'publicada' ? p : null; BL.prestMes = mes;
    if (page === 'boletos') render();
  }
  function prestHtml() {
    if (!BL.mes) return '';
    if (BL.prestMes !== BL.mes && BL.prest !== 'carregando') { carregarPrest(BL.mes); return ''; }
    if (BL.prest === 'carregando') return '';
    const ant = nomeMes(mesAnt(BL.mes));
    return BL.prest ? '<div class="notice" style="margin:0 0 14px">📊 A prestação de contas de <b>' + esc(ant) + '</b> vai junto: no link de cada boleto e na mensagem do WhatsApp.</div>'
      : '<div class="card" style="margin:0 0 14px;border-color:#e0b54a"><p style="margin:0 0 8px">📊 A prestação de contas de <b>' + esc(ant) + '</b> ainda não foi publicada. Publique antes de enviar os boletos, para ela ir junto.</p><button class="btn small" data-go="prestacao">Abrir Prestação de contas</button></div>';
  }

  /* ---------------- página ---------------- */
  function boletosDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (BL.uid !== uid) { BL.uid = uid; BL.mes = null; limpa(); }
    const sub = 'Emita os boletos no site da CAIXA, registre cada um aqui e envie aos moradores.';
    if (role !== 'sindico') return head('Boletos', sub) + '<div class="card"><div class="empty">Acesso restrito ao síndico.</div></div>';
    if (!BL.ok && !BL.carregando) carregar();
    if (!BL.ok) return head('Boletos', sub) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (BL.erro) return head('Boletos', sub) + '<div class="card"><div class="empty">' + esc(BL.erro) + '<br><button class="linkbtn" id="bl-retry">Tentar de novo</button></div></div>';
    if (!BL.mes) return head('Boletos', sub) + '<div class="card"><div class="empty">Ainda não há cobrança liberada.<br>Prepare a previsão, aprove e libere a cobrança do mês em “Cobrança mensal”; depois os boletos aparecem aqui.<br><br><button class="btn" data-go="cobranca">Ir para Cobrança mensal</button></div></div>';
    const L = BL.links, n = L.length, tot = L.reduce((s, x) => s + Number(x.valor_centavos), 0);
    const comBoleto = L.filter(x => x.linha_digitavel || x.tem_boleto).length, enviados = L.filter(x => x.enviado_em).length, pagos = L.filter(x => x.pago).length;
    const barra = '<div class="card" style="margin-bottom:18px"><div class="toolbar"><label style="font-size:13px;color:var(--muted)">Competência <select class="field" id="bl-mes">' +
      BL.meses.map(m => '<option value="' + m + '"' + (m === BL.mes ? ' selected' : '') + '>' + esc(nomeMes(m)) + '</option>').join('') + '</select></label>' +
      '<button class="btn secondary" id="bl-lista">Imprimir lista para o banco</button></div></div>';
    const stats = '<div class="grid stats">' + cardStat('Total do mês', reais(tot), n + ' unidades') + cardStat('Boletos registrados', comBoleto + ' de ' + n, 'Linha digitável ou PDF', comBoleto === n ? 'positive' : '') +
      cardStat('Enviados', enviados + ' de ' + n, 'Pelo WhatsApp ou link copiado', enviados === n ? 'positive' : '') + cardStat('Pagos', pagos + ' de ' + n, 'Baixas registradas', pagos === n ? 'positive' : '') + '</div>';
    const passos = '<div class="notice" style="margin:0 0 14px"><b>Como fazer:</b> 1. Imprima a lista e emita os boletos no site da CAIXA. 2. Em cada apartamento, cole a linha digitável e anexe o PDF do boleto. 3. Toque em <b>WhatsApp</b> para mandar ao morador: a mensagem leva o valor, o vencimento, a linha digitável e o link do demonstrativo e do boleto (abre sem login).</div>';
    const tabela = '<div class="card"><div class="tablewrap"><table><thead><tr><th>Apto</th><th class="amount">Valor</th><th>Linha digitável</th><th>Boleto (PDF)</th><th>Enviar ao morador</th><th>Situação</th></tr></thead><tbody>' +
      L.map(x => { const s = situacao(x);
        return '<tr><td><b>' + esc(x.unidade) + '</b></td><td class="amount">' + reais(x.valor_centavos) + '<div class="rowmeta">vence ' + fmtData(String(x.vencimento).slice(0, 10)) + '</div></td>' +
          '<td><input class="field" style="min-width:230px" inputmode="numeric" data-bl-linha="' + esc(x.cobranca_id) + '" value="' + esc(x.linha_digitavel || '') + '" placeholder="Cole a linha digitável"' + (x.pago ? ' disabled' : '') + '></td>' +
          '<td style="white-space:nowrap">' + (x.tem_boleto ? '<button class="linkbtn" data-bl-ver="' + esc(x.boleto_caminho) + '">Ver</button> · ' : '') +
            (x.pago ? '' : '<label class="linkbtn" style="cursor:pointer">' + (x.tem_boleto ? 'Trocar' : 'Anexar PDF') + '<input type="file" accept="application/pdf,image/jpeg,image/png" hidden data-bl-pdf="' + esc(x.cobranca_id) + '"></label>') + '</td>' +
          '<td style="white-space:nowrap">' + (x.pago ? '—' : '<a class="linkbtn" target="_blank" rel="noopener" data-bl-wa="' + esc(x.cobranca_id) + '" href="' + esc(wa(textoMorador(x))) + '">WhatsApp</a> · <button class="linkbtn" data-bl-copia="' + esc(x.cobranca_id) + '">Copiar link</button>') +
            (x.enviado_em ? '<div class="rowmeta">enviado em ' + esc(quando(x.enviado_em)) + (x.enviado_vezes > 1 ? ' (' + x.enviado_vezes + 'x)' : '') + '</div>' : '') + '</td>' +
          '<td><span class="pill ' + s[1] + '">' + s[0] + '</span></td></tr>'; }).join('') +
      '</tbody></table></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" id="bl-linhas-ok">Salvar linhas digitáveis</button></div>' +
      '<p id="bl-erro" class="agerro" role="alert"></p><p class="smallnote">Cada link vale até 90 dias depois do vencimento. Quem usa o app também vê o boleto em “Minha cobrança”. O pagamento é registrado em “Cobrança mensal”.</p></div>';
    return head('Boletos', sub) + (BL.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(BL.aviso) + '</p></div>' : '') + barra + stats + prestHtml() + passos + tabela;
  }
  window.boletosDbPage = boletosDbPage;

  /* ---------------- ações ---------------- */
  const executa = (btn, fn) => H.ocupado(btn, async () => { const e = $('bl-erro'); if (e) e.textContent = ''; try { await fn(); } catch (x) { const e2 = $('bl-erro'); if (e2) e2.textContent = H.msg(x); } });
  async function marcarEnviado(id) {
    const x = BL.links.find(l => l.cobranca_id === id); if (!x) return;
    try { const em = await rpc('marcar_link_enviado', { p_cobranca_id: id }); x.enviado_em = em; x.enviado_vezes = (x.enviado_vezes || 0) + 1; } catch (e) { /* o envio em si não depende disso */ }
    if (page === 'boletos') render();
  }
  function imprimirLista() {
    const tot = BL.links.reduce((t, x) => t + Number(x.valor_centavos), 0);
    const venc = BL.links.length ? fmtData(String(BL.links[0].vencimento).slice(0, 10)) : '—';
    window.FinUtil.imprimir('Boletos a emitir — ' + nomeMes(BL.mes), '<table><thead><tr><th style="width:60px">Apto</th><th style="width:80px">Vencimento</th><th>Composição</th><th class="n" style="width:95px">Valor</th></tr></thead><tbody>' +
      (BL.links.length ? BL.links.map(x => '<tr><td><b>' + esc(x.unidade) + '</b></td><td>' + fmtData(String(x.vencimento).slice(0, 10)) + '</td><td>' +
        BL.itens.filter(i => i.cobranca_id === x.cobranca_id).map(i => esc(i.descricao || TIPOS[i.tipo] || i.tipo) + ' <span class="muted">' + reais(i.valor_centavos) + '</span>').join(' · ') + '</td><td class="n"><b>' + reais(x.valor_centavos) + '</b></td></tr>').join('') +
        '<tr class="tot"><td colspan="3">Total (' + BL.links.length + ' unidades)</td><td class="n">' + reais(tot) + '</td></tr>'
        : '<tr><td colspan="4" class="vazio">Nenhum boleto para este mês.</td></tr>') + '</tbody></table>',
      { sub: 'Cobrança mensal por unidade', kpis: [['Unidades', String(BL.links.length)], ['Vencimento', venc], ['Total a receber', reais(tot), 'destaque']] });
  }
  function bind() {
    const rt = $('bl-retry'); if (rt) rt.onclick = recarregar;
    const ms = $('bl-mes'); if (ms) ms.onchange = () => { BL.mes = ms.value; BL.aviso = ''; recarregar(); };
    const li = $('bl-lista'); if (li) li.onclick = imprimirLista;
    const ok = $('bl-linhas-ok'); if (ok) ok.onclick = () => executa(ok, async () => {
      let n = 0;
      for (const inp of document.querySelectorAll('[data-bl-linha]')) {
        const x = BL.links.find(l => l.cobranca_id === inp.dataset.blLinha), v = inp.value.replace(/\D/g, '');
        if (!x || x.pago || !v || v === (x.linha_digitavel || '')) continue;
        if (v.length < 47 || v.length > 48) throw new Error('A linha digitável do apto ' + x.unidade + ' deve ter 47 ou 48 números (tem ' + v.length + ').');
        await rpc('registrar_boleto', { p_cobranca_id: x.cobranca_id, p_linha_digitavel: v, p_caminho: null }); n++;
      }
      BL.aviso = n ? n + (n === 1 ? ' linha digitável salva.' : ' linhas digitáveis salvas.') : 'Nenhuma linha digitável nova.'; recarregar();
    });
    document.querySelectorAll('[data-bl-pdf]').forEach(inp => { inp.onchange = () => executa(null, async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const tipos = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
      if (!tipos[f.type]) throw new Error('Envie o boleto em PDF (ou foto JPG/PNG).'); if (f.size > 5 * 1048576) throw new Error('O arquivo passa de 5 MB.');
      const caminho = APP.perfil.condominio_id + '/' + inp.dataset.blPdf + '/' + crypto.randomUUID() + '.' + tipos[f.type];
      const up = await APP.sb.storage.from('boletos').upload(caminho, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
      await rpc('registrar_boleto', { p_cobranca_id: inp.dataset.blPdf, p_linha_digitavel: null, p_caminho: caminho });
      BL.aviso = 'Boleto do apto ' + ((BL.links.find(l => l.cobranca_id === inp.dataset.blPdf) || {}).unidade || '') + ' anexado.'; recarregar();
    }); });
    document.querySelectorAll('[data-bl-ver]').forEach(b => { b.onclick = () => window.PrevMes.abrirBoleto(b.dataset.blVer, $('bl-erro')); });
    document.querySelectorAll('[data-bl-wa]').forEach(a => { a.addEventListener('click', () => { marcarEnviado(a.dataset.blWa); }); });
    document.querySelectorAll('[data-bl-copia]').forEach(b => { b.onclick = async () => {
      const x = BL.links.find(l => l.cobranca_id === b.dataset.blCopia); if (!x) return;
      try { await navigator.clipboard.writeText(linkDe(x.token)); } catch (e) { prompt('Copie o link:', linkDe(x.token)); }
      marcarEnviado(x.cobranca_id);
    }; });
  }
  const renderAnterior = window.render;
  window.render = function () {
    if (APP.on && page !== 'boletos' && (BL.ok || BL.aviso)) { BL.aviso = ''; limpa(); }   // ao voltar à aba, recarrega
    renderAnterior();
    if (APP.on && page === 'boletos') bind();
  };
})();
