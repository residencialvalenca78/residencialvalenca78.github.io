/* V1.29 — Aba Backup (só síndico). Baixa um .zip com:
   - planilha Excel (uma aba por assunto, valores em reais);
   - cópia completa (.json) para restaurar, se um dia precisar;
   - os arquivos guardados (PDFs e fotos), se marcado.
   O Início lembra o síndico quando passar de 30 dias sem backup. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const BK = APP.bk = { lista: [], ok: false, carregando: false, erro: '', rodando: false, passo: '', aviso: '', seq: 0, uid: null };
  const NOMES = {
    unidades: 'Unidades', perfis: 'Pessoas com acesso', vinculos_unidades: 'Pessoas e unidades', categorias_financeiras: 'Categorias',
    lancamentos: 'Livro-caixa', lancamentos_historico: 'Livro-caixa (alterações)', comprovantes_financeiros: 'Comprovantes',
    contas_pagar: 'Contas a pagar', contas_receber: 'Contas a receber', aplicacao_meses: 'Aplicação', previsao_itens: 'Previsão anual',
    previsoes_mensais: 'Previsão mensal', previsao_aprovacoes: 'Previsão (aprovações)', itens_cobranca_previstos: 'Cobrança (itens previstos)',
    ciclos_cobranca: 'Cobrança (meses)', cobrancas: 'Cobranças', itens_cobranca: 'Cobranças (itens)', cobranca_pagamentos: 'Cobranças (pagamentos)',
    cobranca_links: 'Cobranças (envios)', configuracao_cobranca_caixa: 'Configuração banco', eventos_cobranca_bancaria: 'Banco (eventos)',
    rateios_agua: 'Água (rateios)', rateios_agua_itens: 'Água (por unidade)', leituras_gas: 'Gás (leituras)',
    extratos_importados: 'Extratos', extrato_linhas: 'Extratos (linhas)', regras_extrato: 'Extratos (regras)',
    conciliacoes_bancarias: 'Conciliações', movimentos_bancarios: 'Movimentos bancários', dashboards_financeiros: 'Dashboards',
    avisos: 'Avisos', leituras_avisos: 'Avisos (leituras)', documentos: 'Documentos', ocorrencias: 'Ocorrências', historico_ocorrencias: 'Ocorrências (histórico)',
    manutencoes: 'Manutenções', execucoes_manutencao: 'Manutenções (serviços)', anexos_manutencao: 'Manutenções (anexos)',
    enquetes: 'Enquetes', respostas_enquetes: 'Enquetes (respostas)', convites: 'Convites', avisos_vaga_visitante: 'Vaga visitante',
    areas_comuns: 'Áreas comuns', reservas: 'Reservas', auditoria: 'Registro de alterações', backups_realizados: 'Backups'
  };
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const fmt = d => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const diasDesde = d => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  function script(src) {
    return new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => falha(new Error('Não foi possível carregar ' + src + '. Verifique a internet.')); document.head.appendChild(s); });
  }
  async function libs() { if (!window.XLSX) await script('./vendor/xlsx.mini.min.js'); if (!window.JSZip) await script('./vendor/jszip.min.js'); }
  function limpa() { BK.seq++; Object.assign(BK, { lista: [], ok: false, carregando: false, erro: '' }); }

  async function carregar() {
    const seq = ++BK.seq; BK.carregando = true; BK.erro = '';
    const r = await APP.sb.from('backups_realizados').select('id,feito_em,tabelas,registros,arquivos').order('feito_em', { ascending: false }).limit(10);
    if (seq !== BK.seq) return;
    Object.assign(BK, { ok: true, carregando: false, lista: r.error ? [] : (r.data || []), erro: r.error ? H.msg(r.error) : '' });
    if (page === 'backup' || page === 'inicio') render();
  }

  // aviso no Início (síndico): sem backup ou o último há mais de 30 dias
  window.backupAvisoInicio = function () {
    if (!APP.on || role !== 'sindico') return '';
    if (!BK.ok) { if (!BK.carregando) carregar(); return ''; }
    const u = BK.lista[0];
    if (u && diasDesde(u.feito_em) <= 30) return '';
    return '<div class="card" style="margin-bottom:14px;border-color:#e0b54a"><div class="cardhead"><h2>Backup</h2><span class="pill amber">' + (u ? 'há ' + diasDesde(u.feito_em) + ' dias' : 'nunca feito') + '</span></div>' +
      '<p style="margin:0 0 10px">' + (u ? 'O último backup tem mais de 30 dias.' : 'Ainda não há nenhum backup dos dados.') + ' Baixe uma cópia e guarde no computador ou num drive.</p><button class="btn small" data-go="backup">Fazer backup agora</button></div>';
  };

  function backupPage() {
    if (role !== 'sindico') return head('Backup', 'Disponível só para o síndico.');
    const uid = APP.perfil && APP.perfil.user_id; if (BK.uid !== uid) { BK.uid = uid; limpa(); }
    if (!BK.ok && !BK.carregando) carregar();
    const u = BK.lista[0];
    let h = head('Backup', 'Baixe uma cópia de todos os dados do condomínio e guarde fora do app (computador, pen drive ou drive).');
    if (BK.aviso) h += '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(BK.aviso) + '</p></div>';
    h += '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>Baixar backup completo</h2>' +
      (BK.ok ? '<span class="pill ' + (u && diasDesde(u.feito_em) <= 30 ? 'green' : 'amber') + '">' + (u ? 'Último: ' + fmt(u.feito_em) : 'Nunca feito') + '</span>' : '') + '</div>' +
      '<p style="margin:0 0 8px">Um arquivo <b>.zip</b> com:</p><ul style="margin:0 0 12px;padding-left:20px"><li><b>Planilha Excel</b>: uma aba para cada assunto (livro-caixa, contas, cobranças, previsão, avisos, documentos, ocorrências, manutenções, enquetes, pessoas com acesso…), com os valores em reais.</li>' +
      '<li><b>Cópia completa</b> (arquivo .json) para restaurar os dados, se um dia precisar.</li><li><b>Os arquivos</b> guardados no app (boletos, comprovantes, documentos, fotos e laudos), se marcar abaixo.</li></ul>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><input type="checkbox" id="bk-arq" checked> Incluir os arquivos (PDFs e fotos) — o download fica maior</label>' +
      '<button class="btn" id="bk-ok"' + (BK.rodando ? ' disabled' : '') + '>' + (BK.rodando ? 'Gerando…' : 'Baixar backup') + '</button>' +
      '<p id="bk-passo" class="rowmeta" style="margin:10px 0 0">' + esc(BK.passo) + '</p><p id="bk-erro" class="agerro" role="alert"></p>' +
      '<p class="smallnote" style="margin:6px 0 0">O arquivo tem dados pessoais dos moradores e valores do condomínio: guarde em local seguro e não compartilhe.</p></div>';
    if (BK.ok && BK.lista.length) h += '<div class="card"><div class="cardhead"><h2>Backups feitos</h2></div><div class="list">' + BK.lista.map(b =>
      '<div class="listrow"><div class="doticon">⇩</div><div><div class="rowtitle">' + fmt(b.feito_em) + '</div><div class="rowmeta">' + b.registros + ' registros em ' + b.tabelas + ' assuntos · ' + b.arquivos + ' arquivos</div></div></div>').join('') + '</div></div>';
    return h;
  }
  window.backupPage = backupPage;

  /* planilha: valores em centavos viram reais; listas e objetos viram texto */
  function linhasPlanilha(rows) {
    return rows.map(r => { const o = {};
      Object.keys(r).forEach(k => { const v = r[k];
        if (/_centavos$/.test(k) && v !== null && v !== '' && !isNaN(v)) o[k.replace(/_centavos$/, '') + ' (R$)'] = Number(v) / 100;
        else o[k] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : v; });
      return o; });
  }
  async function gerar() {
    const passo = t => { BK.passo = t; const p = $('bk-passo'); if (p) p.textContent = t; };
    const comArq = $('bk-arq') && $('bk-arq').checked;
    BK.rodando = true; BK.aviso = ''; render();
    try {
      passo('Carregando as ferramentas…'); await libs();
      passo('Reunindo os dados…');
      const r = await APP.sb.rpc('exportar_backup', {}); if (r.error) throw r.error;
      const d = r.data, data = hoje(), zip = new window.JSZip();
      passo('Montando a planilha…');
      const wb = window.XLSX.utils.book_new(), usados = new Set();
      const ordem = Object.keys(NOMES).filter(k => d.tabelas[k]).concat(Object.keys(d.tabelas).filter(k => !NOMES[k]));
      const resumo = [{ Assunto: 'Gerado em', Registros: fmt(d.gerado_em) }, { Assunto: 'Condomínio', Registros: (d.condominio && d.condominio.nome) || '' }]
        .concat(ordem.map(k => ({ Assunto: NOMES[k] || k, Registros: d.tabelas[k].length })));
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(resumo), 'Resumo');
      for (const k of ordem) {
        let nome = (NOMES[k] || k).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31); while (usados.has(nome)) nome = nome.slice(0, 29) + '_' + usados.size;
        usados.add(nome);
        const rows = d.tabelas[k];
        window.XLSX.utils.book_append_sheet(wb, rows.length ? window.XLSX.utils.json_to_sheet(linhasPlanilha(rows)) : window.XLSX.utils.aoa_to_sheet([['(sem registros)']]), nome);
      }
      zip.file('Backup Edificio Valenca ' + data + '.xlsx', window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
      zip.file('copia-completa-' + data + '.json', JSON.stringify(d, null, 1));
      let falhas = 0, n = 0;
      const arqs = comArq ? (d.arquivos || []) : [];
      for (const a of arqs) {
        n++; passo('Baixando os arquivos: ' + n + ' de ' + arqs.length + '…');
        try {
          const s = await APP.sb.storage.from(a.bucket).createSignedUrl(a.caminho, 120); if (s.error || !s.data) throw s.error || new Error('sem link');
          const resp = await fetch(s.data.signedUrl); if (!resp.ok) throw new Error('HTTP ' + resp.status);
          zip.file('arquivos/' + a.bucket + '/' + a.caminho.split('/').slice(1).join('/'), await resp.arrayBuffer());
        } catch (e) { falhas++; }
      }
      zip.file('LEIA-ME.txt', 'Backup do app do Edifício Valença — ' + fmt(d.gerado_em) + '\r\n\r\n' +
        '- Backup Edificio Valenca ' + data + '.xlsx: planilha para consulta, uma aba por assunto.\r\n' +
        '- copia-completa-' + data + '.json: todos os dados, para restaurar se precisar.\r\n' +
        (comArq ? '- arquivos/: boletos, comprovantes, documentos, fotos e laudos (' + (arqs.length - falhas) + ' de ' + arqs.length + ').\r\n' : '- Arquivos não incluídos neste backup.\r\n') +
        '\r\nContém dados pessoais dos moradores: guarde em local seguro.\r\n');
      passo('Compactando…');
      const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), blob = new Blob([bytes], { type: 'application/zip' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'backup-edificio-valenca-' + data + '.zip';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      BK.aviso = 'Backup baixado: ' + d.registros + ' registros' + (comArq ? ' e ' + (arqs.length - falhas) + ' arquivos' : '') + '. Guarde o arquivo em local seguro.' + (falhas ? ' ' + falhas + ' arquivo(s) não puderam ser baixados; tente de novo mais tarde.' : '');
      BK.passo = ''; BK.rodando = false; limpa(); render();
    } catch (e) {
      BK.rodando = false; BK.passo = ''; render(); const er = $('bk-erro'); if (er) er.textContent = H.msg(e);
    }
  }
  const renderAnterior = window.render;
  window.render = function () {
    if (APP.on && page !== 'backup' && BK.aviso && !BK.rodando) BK.aviso = '';
    renderAnterior();
    if (APP.on && page === 'backup' && role === 'sindico') { const b = $('bk-ok'); if (b) b.onclick = gerar; }
  };
})();
