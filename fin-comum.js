/* V1.19 — utilidades comuns das abas do Financeiro (contas a receber, aplicação, previsão e DRE).
   Exercício = julho a junho (como o dashboard). Privacidade igual ao Financeiro: para o conselho os valores abrem ocultos
   e voltam a ocultar ao sair da aba; o síndico vê direto. Morador não acessa estas abas. */
(function () {
  'use strict';
  const ligado = () => !!(window.APP && APP.on && APP.sb);
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const FU = window.FinUtil = {
    ligado, hoje, MESES,
    equipe: () => ligado() && (role === 'sindico' || role === 'conselho'),
    adm: () => ligado() && role === 'sindico',
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    reais: c => brl(Number(c) / 100),
    fmtData: d => String(d).slice(0, 10).split('-').reverse().join('/'),
    rotMes: ym => MESES[Number(String(ym).slice(5, 7)) - 1] + '/' + String(ym).slice(2, 4),
    centCampo: c => (Number(c) < 0 ? '-' : '') + String(Math.floor(Math.abs(Number(c)) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(Math.abs(Number(c)) % 100).padStart(2, '0'),
    somaMeses: (ym, n) => { const [a, m] = String(ym).slice(0, 7).split('-').map(Number), t = a * 12 + (m - 1) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); },
    /* exercício jul–jun que contém a data (ano = ano do julho) */
    exercicio: (d) => { const [a, m] = String(d || hoje()).split('-').map(Number); return m >= 7 ? a : a - 1; },
    meses: ano => Array.from({ length: 12 }, (_, i) => FU.somaMeses(ano + '-07', i)),
    opcoesExercicio: (sel) => { const at = FU.exercicio(); return [at + 1, at, at - 1].map(a => '<option value="' + a + '"' + (a === sel ? ' selected' : '') + '>Jul/' + a + ' – Jun/' + (a + 1) + '</option>').join(''); },
    abas: () => window.FinAbas ? window.FinAbas() : '',
    /* privacidade por aba */
    priv: (st, pagina) => {
      st.vis = () => st.visivel === null || st.visivel === undefined ? role === 'sindico' : st.visivel;
      const renderBase = window.render;
      window.render = function () {
        if (page === pagina && (!ligado() || (role === 'morador' && pagina !== 'dre'))) page = 'financeiro';   // V1.29: o morador também consulta o DRE
        if (page !== pagina && st.visivel && role !== 'sindico') { st.visivel = false; st.limpa(); }
        const uid = ligado() && APP.perfil ? APP.perfil.user_id : null;
        if (st.uid !== uid) { st.uid = uid; st.visivel = null; st.limpa(); }
        renderBase();
      };
      document.addEventListener('visibilitychange', () => { if (document.hidden && role !== 'sindico' && st.visivel) { st.visivel = false; st.limpa(); if (page === pagina) render(); } });
    },
    oculto: (titulo, oque, id) => '<div class="card"><div class="empty"><div style="font-size:30px">🔒</div>' + oque + ' estão ocultos.<br><br><button class="btn" id="' + id + '">Mostrar valores</button><p class="smallnote">Voltam a ficar ocultos ao sair desta tela ou ao minimizar o aplicativo.</p></div></div>',
    /* encaixa uma página nova no app (genericPage/bindPage) e mantém o item Financeiro destacado */
    pagina: (nome, rotulo, fnPagina, fnBind) => {
      labels[nome] = 'Financeiro · ' + rotulo;
      const g = genericPage; genericPage = function () { return page === nome ? fnPagina() : g(); };
      const b = bindPage; bindPage = function () { b(); if (page === nome) { document.querySelectorAll('[data-page="financeiro"]').forEach(x => x.classList.add('active')); fnBind(); } };
    },
    aviso: (st, id) => st.aviso ? '<div class="card" style="margin-bottom:18px"><p style="margin:0 0 8px">' + FU.esc(st.aviso) + '</p><button class="linkbtn" id="' + id + '">Dispensar</button></div>' : '',
    /* V1.31.3 — modelo único dos relatórios impressos (Livro-caixa, DRE, Boletos):
       cabeçalho com o nome do condomínio, quadros de resumo, tabelas com faixa colorida e rodapé com assinatura.
       op: { sub, kpis: [[rótulo, valor, 'pos'|'neg'|'destaque']], paisagem, compacto, nota, assinatura } */
    relatorio: (titulo, corpo, op) => {
      op = op || {};
      const e = FU.esc, quando = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
      const kpis = (op.kpis || []).length ? '<div class="rl-kpis">' + op.kpis.map(k => '<div class="rl-kpi ' + (k[2] || '') + '"><small>' + e(k[0]) + '</small><b>' + k[1] + '</b></div>').join('') + '</div>' : '';
      const assin = op.assinatura === false ? '' : '<div class="rl-assin"><div>' + e(op.assinatura || (APP.perfil ? APP.perfil.nome : '')) + '<br><small>Síndica · Edifício Valença</small></div></div>';
      return '<style>' + FU.cssRelatorio(op.paisagem) + '</style><div class="rl' + (op.compacto ? ' compacto' : '') + '">' +
        '<div class="rl-topo"><div><div class="rl-cond">Condomínio do Edifício Valença · CNPJ 03.166.513/0001-65</div><div class="rl-tit">' + e(titulo) + '</div>' + (op.sub ? '<div class="rl-sub">' + e(op.sub) + '</div>' : '') + '</div>' +
        '<div class="rl-meta">Emitido em ' + e(quando) + (APP.perfil ? '<br>por ' + e(APP.perfil.nome) : '') + '</div></div>' +
        kpis + corpo + (op.nota ? '<p class="rl-nota">' + op.nota + '</p>' : '') + assin +
        '<div class="rl-rodape"><span>Sistema Valença · residencialvalenca78.github.io</span><span>Documento gerado pelo sistema de gestão do condomínio</span></div></div>';
    },
    cssRelatorio: paisagem => '@page{size:A4' + (paisagem ? ' landscape' : '') + ';margin:11mm 12mm}' +
      '#printarea *{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}' +
      '.rl{font:11px/1.45 "Segoe UI",Roboto,Arial,sans-serif;color:#1d2b2f;padding:0}' +
      '.rl-topo{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:3px solid #17525f;padding-bottom:8px;margin-bottom:12px}' +
      '.rl-cond{font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#17525f;font-weight:700}' +
      '.rl-tit{font-size:19px;font-weight:800;color:#0f3a44;margin-top:3px}.rl-sub{color:#5b6b70;font-size:11px;margin-top:1px}' +
      '.rl-meta{text-align:right;font-size:9px;color:#5b6b70;white-space:nowrap}' +
      '.rl-kpis{display:flex;gap:8px;margin:0 0 14px}.rl-kpi{flex:1;border:1px solid #d6e2e0;border-radius:8px;padding:7px 10px;background:#f4f8f7;min-width:0}' +
      '.rl-kpi small{display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:.06em;color:#5b6b70}.rl-kpi b{display:block;font-size:14px;margin-top:2px;white-space:nowrap}' +
      '.rl-kpi.pos b{color:#1e7a46}.rl-kpi.neg b{color:#b3261e}.rl-kpi.destaque{background:#17525f;border-color:#17525f;color:#fff}.rl-kpi.destaque small{color:#cfe3e0}' +
      '.rl h2,.rl h3{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#17525f;margin:16px 0 6px;border-left:4px solid #17525f;padding-left:7px;break-after:avoid}' +
      '.rl table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:4px}.rl thead{display:table-header-group}.rl tr{break-inside:avoid}' +
      '.rl th{background:#17525f;color:#fff;font-weight:700;text-align:left;padding:5px 7px;border:0}' +
      '.rl td{padding:4px 7px;border:0;border-bottom:1px solid #e3eceb;vertical-align:top}.rl tbody tr:nth-child(even) td{background:#f7faf9}' +
      '.rl .n,.rl .amount{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.rl .pos,.rl .fu-pos{color:#1e7a46}.rl .neg,.rl .fu-neg{color:#b3261e}.rl .muted{color:#9aa7aa}' +
      '.rl tr.tot td,.rl .fu-tot td,.rl tfoot td{font-weight:800;border-top:2px solid #17525f;background:#eef4f3!important}' +
      '.rl .fu-sec td{font-weight:800;font-size:9.5px;letter-spacing:.05em;color:#0f3a44;background:#dfeae8!important}.rl .fu-sub td{font-weight:700;background:#f1f6f5!important}' +
      '.rl .fu-cat td:first-child{padding-left:16px}.rl .vazio{text-align:center;color:#7b8a8e;font-style:italic;padding:10px}' +
      '.rl div{overflow:visible!important;max-height:none!important}.rl table{min-width:0!important}.rl th{background:#17525f!important;color:#fff!important;opacity:1!important}.rl td,.rl th{position:static!important;min-width:0!important}' +
      '.rl.compacto table{font-size:8px}.rl.compacto td,.rl.compacto th{padding:3px 4px}.rl.compacto td:first-child{white-space:nowrap}' +
      '.rl-nota{font-size:9px;color:#5b6b70;margin:10px 0 0}' +
      '.rl-assin{display:flex;justify-content:flex-end;margin-top:34px;break-inside:avoid}.rl-assin div{width:62mm;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:10px;font-weight:700}.rl-assin small{font-weight:400;color:#5b6b70}' +
      '.rl-rodape{display:flex;justify-content:space-between;margin-top:18px;padding-top:6px;border-top:1px solid #d6e2e0;font-size:8.5px;color:#7b8a8e}',
    imprimir: (titulo, corpo, op) => {
      const html = FU.relatorio(titulo, corpo, op);
      // o título da aba vira o nome do arquivo ao "Salvar como PDF" e o cabeçalho da impressão
      const tituloAba = document.title; document.title = titulo + ' — Edifício Valença';
      const volta = () => { document.title = tituloAba; window.removeEventListener('afterprint', volta); };
      window.addEventListener('afterprint', volta);
      if (window.bolPrintHTML) bolPrintHTML([html]);
      return html;
    }
  };
  const css = document.createElement('style');
  css.textContent = '.fu-num td.amount,.fu-num th.amount{white-space:nowrap}.fu-sub td{background:#f4f8f7;font-weight:800}.fu-tot td{border-top:2px solid var(--line);font-weight:800}' +
    '.fu-grp td:first-child{font-weight:800}.fu-cat td:first-child{padding-left:26px}.fu-neg{color:var(--red)}.fu-pos{color:var(--green)}' +
    '.fu-dre table{min-width:900px}.fu-dre td,.fu-dre th{padding:7px 9px;font-size:13px}.fu-dre td:first-child,.fu-dre th:first-child{position:sticky;left:0;background:var(--card);z-index:1;min-width:210px}' +
    '.fu-dre .fu-sub td:first-child{background:#f4f8f7}.fu-sec td{font-weight:800;font-size:12px;letter-spacing:.04em;background:#eef2f1}.fu-sec td:first-child{background:#eef2f1}' +
    '@media(max-width:650px){.df-abas{flex-wrap:nowrap!important;overflow-x:auto;-webkit-overflow-scrolling:touch}.df-abas button{flex:none!important;white-space:nowrap}}';
  document.head.appendChild(css);
})();

/* V1.31.1 — Relatórios em PDF (prestação de contas, previsão): a fonte padrão do jsPDF (Helvetica/WinAnsi) não tem
   símbolos como o sinal de menos '−' (U+2212), setas ou emojis. Com eles o jsPDF imprime a linha letra por letra e o
   texto vaza da célula. PdfFonte() troca esses caracteres antes de medir e de escrever qualquer texto do PDF. */
(function () {
  'use strict';
  const FORA = /[^\x00-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g;
  const texto = t => String(t).replace(/[−‐‑‒⁃]/g, '-').replace(/[   ]/g, ' ').replace(/[→⇒]/g, '->').replace(FORA, '');
  const limpa = t => typeof t === 'string' ? texto(t) : Array.isArray(t) ? t.map(limpa) : t;
  window.PdfTexto = texto;
  const feitos = new WeakSet();   // o jsPDF copia o que está em jsPDF.API para cada documento, por isso a marca fica fora do objeto
  const embrulha = alvo => {
    if (!alvo || feitos.has(alvo)) return;
    ['text', 'splitTextToSize', 'getTextWidth', 'getStringUnitWidth'].forEach(n => {
      const o = alvo[n]; if (typeof o !== 'function') return;
      alvo[n] = function (a, ...r) { return o.call(this, limpa(a), ...r); };
    });
    feitos.add(alvo);
  };
  // PdfFonte() ajusta o jsPDF; PdfFonte(doc) ajusta também um documento já criado (o jsPDF põe text() no próprio documento).
  window.PdfFonte = function (doc) { const J = window.jspdf && window.jspdf.jsPDF; if (J) embrulha(J.API); if (doc) embrulha(doc); };
})();
