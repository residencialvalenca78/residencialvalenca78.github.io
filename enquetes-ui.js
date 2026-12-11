/* V1.29 — Enquetes ligadas ao banco (a aba era só demonstração).
   Síndico: cria, edita, encerra/reabre, exclui (sem respostas) e divulga no WhatsApp.
   Moradores e conselho: respondem (podem mudar enquanto está aberta) e veem o resultado depois de responder ou quando encerra.
   O voto é secreto: o resultado mostra só os totais. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const EQ = APP.eq = { lista: [], res: {}, ok: false, carregando: false, erro: '', aviso: '', mudando: {}, seq: 0, uid: null };
  const br = d => d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
  const isoSP = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  function limpa() { EQ.seq++; Object.assign(EQ, { lista: [], res: {}, ok: false, carregando: false, erro: '' }); }

  async function carregar() {
    const seq = ++EQ.seq; EQ.carregando = true; EQ.erro = '';
    try {
      const [l, r] = await Promise.all([
        APP.sb.from('enquetes').select('id,pergunta,descricao,opcoes,status,fim_em,created_at,encerrada_em').order('created_at', { ascending: false }),
        rpc('resultado_enquetes', {})]);
      if (l.error) throw l.error;
      if (seq !== EQ.seq) return;
      const res = {}; (r || []).forEach(x => { res[x.enquete_id] = x; });
      Object.assign(EQ, { lista: (l.data || []).filter(e => e.status !== 'rascunho'), res, ok: true, carregando: false });
    } catch (e) { if (seq !== EQ.seq) return; Object.assign(EQ, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'enquetes' || page === 'inicio') render();
  }
  window.enquetesAbertasSemResposta = () => EQ.ok ? EQ.lista.filter(e => EQ.res[e.id] && EQ.res[e.id].aberta && EQ.res[e.id].minha === null).length : null;
  window.carregarEnquetes = () => { if (!EQ.ok && !EQ.carregando) carregar(); };

  function enquetesDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (EQ.uid !== uid) { EQ.uid = uid; limpa(); }
    if (!EQ.ok && !EQ.carregando) carregar();
    const adm = role === 'sindico';
    const sub = adm ? 'Consulte os moradores e o conselho. O voto é secreto: o resultado mostra só os totais.' : 'Dê a sua opinião. O voto é secreto: o resultado mostra só os totais.';
    const botao = adm ? '<button class="btn" id="eq-nova">＋ Nova enquete</button>' : '';
    if (!EQ.ok) return head('Enquetes', sub, botao) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (EQ.erro) return head('Enquetes', sub, botao) + '<div class="card"><div class="empty">' + esc(EQ.erro) + '<br><button class="linkbtn" id="eq-retry">Tentar de novo</button></div></div>';
    let h = head('Enquetes', sub, botao) + (EQ.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(EQ.aviso) + '</p></div>' : '');
    const abertas = EQ.lista.filter(e => EQ.res[e.id] && EQ.res[e.id].aberta), encerradas = EQ.lista.filter(e => !(EQ.res[e.id] && EQ.res[e.id].aberta));
    if (!EQ.lista.length) return h + '<div class="card"><div class="empty">' + (adm ? 'Nenhuma enquete ainda. Toque em <b>＋ Nova enquete</b> para consultar os moradores.' : 'Nenhuma enquete no momento.') + '</div></div>';
    if (abertas.length) h += '<h2 style="font-size:16px;margin:4px 0 10px">Abertas</h2>' + abertas.map(e => cartao(e, adm)).join('');
    if (encerradas.length) h += '<h2 style="font-size:16px;margin:18px 0 10px">Encerradas</h2>' + encerradas.map(e => cartao(e, adm)).join('');
    return h + '<p id="eq-erro" class="agerro" role="alert"></p><div class="smallnote">Enquetes são consultas informais e não substituem a assembleia.</div>';
  }
  window.enquetesDbPage = enquetesDbPage;

  function cartao(e, adm) {
    const r = EQ.res[e.id] || { total: 0, pessoas: 0, minha: null, contagem: null, aberta: false }, ops = e.opcoes || [];
    const votar = r.aberta && (r.minha === null || EQ.mudando[e.id]);
    const prazo = r.aberta ? (e.fim_em ? 'Responda até ' + br(new Date(new Date(e.fim_em).getTime() - 1000)) : 'Sem prazo') : 'Encerrada' + (e.encerrada_em ? ' em ' + br(e.encerrada_em) : e.fim_em ? ' em ' + br(new Date(new Date(e.fim_em).getTime() - 1000)) : '');
    let corpo;
    if (votar) {
      corpo = '<form data-eq-form="' + esc(e.id) + '"><div class="list">' + ops.map((o, i) => '<label class="listrow" style="cursor:pointer"><input type="radio" name="eq-' + esc(e.id) + '" value="' + i + '"' + (r.minha === i ? ' checked' : '') + '> <span>' + esc(o) + '</span></label>').join('') + '</div>' +
        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-eq-enviar="' + esc(e.id) + '">' + (r.minha === null ? 'Responder' : 'Salvar nova resposta') + '</button>' +
        (r.minha !== null ? '<button type="button" class="btn secondary" data-eq-cancelar="' + esc(e.id) + '">Cancelar</button>' : '') + (adm && r.minha === null ? '<button type="button" class="btn secondary" data-eq-mudar="' + esc(e.id) + '" data-eq-ver="1">Ver resultado</button>' : '') + '</div></form>';
      if (adm && EQ.mudando['ver' + e.id]) corpo = barras(ops, r) + '<p><button class="linkbtn" data-eq-ver-off="' + esc(e.id) + '">Voltar para responder</button></p>';
    } else {
      corpo = r.contagem ? barras(ops, r) : '<div class="empty">O resultado aparece depois que você responder.</div>';
      if (r.minha !== null) corpo += '<p class="rowmeta" style="margin:8px 0 0">Sua resposta: <b>' + esc(ops[r.minha] || '') + '</b>' + (r.aberta ? ' · <button class="linkbtn" data-eq-mudar="' + esc(e.id) + '">Mudar</button>' : '') + '</p>';
    }
    const acoes = adm ? '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px">' +
      (r.aberta ? '<a class="btn secondary small" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(linkWa(e)) + '">Mandar no WhatsApp</a>' : '') +
      '<button class="btn secondary small" data-eq-editar="' + esc(e.id) + '">Editar</button>' +
      '<button class="btn secondary small" data-eq-encerrar="' + esc(e.id) + '" data-eq-acao="' + (r.aberta ? '1' : '0') + '">' + (r.aberta ? 'Encerrar agora' : 'Reabrir') + '</button>' +
      '<button class="btn secondary small" style="color:var(--red)" data-eq-excluir="' + esc(e.id) + '" data-eq-resp="' + r.total + '">Excluir</button></div>' : '';
    return '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>' + esc(e.pergunta) + '</h2><span class="pill ' + (r.aberta ? 'green' : '') + '">' + (r.aberta ? 'Aberta' : 'Encerrada') + '</span></div>' +
      (e.descricao ? '<p style="white-space:pre-wrap;margin:0 0 10px">' + esc(e.descricao) + '</p>' : '') +
      '<p class="rowmeta" style="margin:0 0 10px">' + prazo + ' · ' + r.total + ' de ' + r.pessoas + (r.pessoas === 1 ? ' pessoa respondeu' : ' pessoas responderam') + '</p>' + corpo + acoes + '</div>';
  }
  function barras(ops, r) {
    const tot = r.total || 0, max = Math.max(0, ...(r.contagem || [0]));
    return '<div>' + ops.map((o, i) => { const n = (r.contagem || [])[i] || 0, pct = tot ? Math.round(n * 100 / tot) : 0;
      return '<div style="margin:0 0 10px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span>' + esc(o) + (r.minha === i ? ' <span class="pill green">sua</span>' : '') + '</span><b>' + pct + '% · ' + n + '</b></div>' +
        '<div style="height:10px;background:var(--line,#e5e7eb);border-radius:6px;margin-top:4px;overflow:hidden"><div style="height:100%;width:' + pct + '%;background:' + (n === max && n > 0 ? 'var(--accent,#1f5f63)' : '#9bb7b9') + '"></div></div></div>'; }).join('') + '</div>';
  }
  function linkWa(e) {
    const r = EQ.res[e.id] || {};
    return 'https://wa.me/?text=' + encodeURIComponent('🗳️ *Enquete — Edifício Valença*\n*' + e.pergunta + '*\n\n' + (e.opcoes || []).map(o => '• ' + o).join('\n') +
      (e.fim_em && r.aberta ? '\n\nResponda até ' + br(new Date(new Date(e.fim_em).getTime() - 1000)) + '.' : '') + '\nO voto é secreto. Responda pelo app: ' + urlApp());
  }

  function form(e) {
    const novo = !e, temVoto = e && EQ.res[e.id] && EQ.res[e.id].total > 0;
    H.modal('<div class="cardhead"><h2>' + (novo ? 'Nova enquete' : 'Editar enquete') + '</h2><button class="linkbtn" id="eq-x">Fechar ×</button></div><form id="eq-f" class="formgrid">' +
      '<label class="full">Pergunta<input class="field" id="eq-p" maxlength="300" required value="' + esc(e ? e.pergunta : '') + '" placeholder="Ex.: Qual a melhor data para a assembleia?"></label>' +
      '<label class="full">Explicação (opcional)<textarea class="field" id="eq-d" rows="3" maxlength="2000">' + esc(e && e.descricao || '') + '</textarea></label>' +
      '<label class="full">Opções (uma por linha, de 2 a 10)<textarea class="field" id="eq-o" rows="5" required' + (temVoto ? ' readonly' : '') + ' placeholder="Sábado de manhã&#10;Terça à noite&#10;Quinta à noite">' + esc(e ? (e.opcoes || []).join('\n') : '') + '</textarea>' +
      (temVoto ? '<small>Já há respostas: as opções não podem mudar.</small>' : '') + '</label>' +
      '<label>Responder até (opcional)<input class="field" id="eq-a" type="date" min="' + hoje() + '" value="' + (e && e.fim_em ? isoSP(new Date(new Date(e.fim_em).getTime() - 1000)) : '') + '"></label>' +
      '<p id="eq-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="eq-ok">' + (novo ? 'Publicar enquete' : 'Salvar') + '</button></div></form>');
    $('eq-x').onclick = H.fechar;
    $('eq-f').onsubmit = ev => { ev.preventDefault(); H.ocupado($('eq-ok'), async () => {
      try {
        const ops = $('eq-o').value.split('\n').map(x => x.trim()).filter(Boolean);
        if (ops.length < 2 || ops.length > 10) { $('eq-ferro').textContent = 'Informe de 2 a 10 opções, uma por linha.'; return; }
        await rpc('salvar_enquete', { p_id: novo ? null : e.id, p_pergunta: $('eq-p').value.trim(), p_descricao: $('eq-d').value.trim() || null, p_opcoes: ops, p_ate: $('eq-a').value || null });
        H.fechar(); EQ.aviso = novo ? 'Enquete publicada. Use "Mandar no WhatsApp" para avisar os moradores.' : 'Enquete atualizada.'; limpa(); render();
      } catch (er) { $('eq-ferro').textContent = H.msg(er); }
    }); };
  }

  function bind() {
    const acha = id => EQ.lista.find(x => x.id === id);
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('eq-nova', () => form(null));
    on('eq-retry', () => { limpa(); render(); });
    const erro = m => { const el = $('eq-erro'); if (el) el.textContent = m; };
    document.querySelectorAll('[data-eq-form]').forEach(f => { f.onsubmit = ev => { ev.preventDefault();
      const id = f.dataset.eqForm, sel = f.querySelector('input[type=radio]:checked');
      if (!sel) { erro('Escolha uma das opções.'); return; }
      H.ocupado(f.querySelector('[data-eq-enviar]'), async () => {
        try { await rpc('responder_enquete', { p_id: id, p_opcao: Number(sel.value) }); delete EQ.mudando[id]; EQ.aviso = 'Resposta registrada.'; limpa(); render(); }
        catch (er) { erro(H.msg(er)); }
      }); }; });
    document.querySelectorAll('[data-eq-mudar]').forEach(b => { b.onclick = () => { if (b.dataset.eqVer) EQ.mudando['ver' + b.dataset.eqMudar] = true; else EQ.mudando[b.dataset.eqMudar] = true; render(); }; });
    document.querySelectorAll('[data-eq-ver-off]').forEach(b => { b.onclick = () => { delete EQ.mudando['ver' + b.dataset.eqVerOff]; render(); }; });
    document.querySelectorAll('[data-eq-cancelar]').forEach(b => { b.onclick = () => { delete EQ.mudando[b.dataset.eqCancelar]; render(); }; });
    document.querySelectorAll('[data-eq-editar]').forEach(b => { b.onclick = () => form(acha(b.dataset.eqEditar)); });
    document.querySelectorAll('[data-eq-encerrar]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const enc = b.dataset.eqAcao === '1';
      try { await rpc('encerrar_enquete', { p_id: b.dataset.eqEncerrar, p_encerrar: enc }); EQ.aviso = enc ? 'Enquete encerrada: o resultado ficou visível para todos.' : 'Enquete reaberta.'; limpa(); render(); }
      catch (er) { erro(H.msg(er)); }
    }); });
    document.querySelectorAll('[data-eq-excluir]').forEach(b => { b.onclick = () => {
      const n = Number(b.dataset.eqResp || 0);
      if (!confirm(n ? 'Excluir esta enquete? As ' + n + ' resposta' + (n === 1 ? '' : 's') + ' também serão apagadas. Esta ação não pode ser desfeita.\n\nSe quiser só parar a votação, use "Encerrar agora".' : 'Excluir esta enquete? Ela ainda não tem respostas.')) return;
      H.ocupado(b, async () => { try { await rpc('excluir_enquete', { p_id: b.dataset.eqExcluir }); EQ.aviso = 'Enquete excluída.'; limpa(); render(); } catch (er) { erro(H.msg(er)); } });
    }; });
  }
  const renderAnterior = window.render;
  window.render = function () {
    const uid = APP.on && APP.perfil && APP.perfil.user_id; if (APP.on && EQ.uid !== uid) { EQ.uid = uid; limpa(); }
    if (APP.on && page !== 'enquetes' && EQ.aviso) EQ.aviso = '';
    if (APP.on && page === 'enquetes' && EQ.ok && !EQ.carregando && EQ._ultima !== 'enquetes') limpa();
    EQ._ultima = page;
    renderAnterior();
    if (APP.on && page === 'enquetes') bind();
  };
})();
