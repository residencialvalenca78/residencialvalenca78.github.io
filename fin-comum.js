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
    imprimir: (titulo, corpo) => {
      const html = '<div style="font:12px/1.45 Arial,sans-serif;color:#000;padding:14px"><h1 style="font-size:18px;margin:0 0 2px">' + FU.esc(titulo) + '</h1>' +
        '<p style="margin:0 0 12px">Edifício Valença · gerado em ' + new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + (APP.perfil ? ' por ' + FU.esc(APP.perfil.nome) : '') + '</p>' + corpo + '</div>';
      if (window.bolPrintHTML) bolPrintHTML([html]);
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
