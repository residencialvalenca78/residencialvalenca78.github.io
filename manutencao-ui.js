/* V1.27 — Manutenções preventivas ligadas ao banco (a aba era só demonstração).
   Síndico: plano (lista sugerida, criar, editar, desativar), registrar o serviço feito (anexos + conta a pagar), avisar os moradores.
   Conselho: acompanha o plano e o histórico. Morador: vê só os serviços já realizados, sem valores. */
(function () {
  'use strict';
  const APP = window.APP, H = window.CXH;
  if (!APP || !APP.sb || !H) return;
  const $ = id => document.getElementById(id), esc = H.esc;
  const CATS = ['Água e reservatórios', 'Segurança contra incêndio', 'Elétrica', 'Portão e acesso', 'Limpeza e saneamento', 'Controle de pragas', 'Estrutura e fachada', 'Equipamentos', 'Outros'];
  const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
  const MN = APP.mn = { itens: [], execs: [], anexos: [], realizadas: [], ok: false, carregando: false, erro: '', aviso: '', verDesativadas: false, seq: 0, uid: null };
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const br = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
  const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  function somaMeses(iso, n) {   // igual ao Postgres: 31/01 + 1 mês = 28 ou 29/02
    const [y, m, d] = iso.split('-').map(Number), t = (m - 1) + n, ny = y + Math.floor(t / 12), nm = ((t % 12) + 12) % 12;
    const ult = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return ny + '-' + String(nm + 1).padStart(2, '0') + '-' + String(Math.min(d, ult)).padStart(2, '0');
  }
  const equipe = () => role === 'sindico' || role === 'conselho';
  const reais = c => (Number(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const repete = n => n > 0 ? (n === 1 ? 'todo mês' : n === 12 ? 'todo ano' : n % 12 === 0 ? 'a cada ' + n / 12 + ' anos' : 'a cada ' + n + ' meses') : 'não repete';
  async function rpc(nome, args) { const r = await APP.sb.rpc(nome, args); if (r.error) throw r.error; return r.data; }
  function limpa() { MN.seq++; Object.assign(MN, { itens: [], execs: [], anexos: [], realizadas: [], ok: false, carregando: false, erro: '' }); }

  async function carregar() {
    const seq = ++MN.seq; MN.carregando = true; MN.erro = '';
    try {
      if (equipe()) {
        const [m, e, a] = await Promise.all([
          APP.sb.from('manutencoes').select('id,titulo,descricao,categoria,proximo_vencimento,periodicidade_meses,prestador,status,metadata').order('proximo_vencimento', { ascending: true }),
          APP.sb.from('execucoes_manutencao').select('id,manutencao_id,data_execucao,prestador,valor_centavos,observacoes,conta_pagar_id').order('data_execucao', { ascending: false }),
          APP.sb.from('anexos_manutencao').select('id,execucao_id,storage_path,nome_arquivo')]);
        for (const r of [m, e, a]) if (r.error) throw r.error;
        if (seq !== MN.seq) return;
        Object.assign(MN, { itens: m.data || [], execs: e.data || [], anexos: a.data || [] });
      } else {
        const [r, p] = await Promise.all([rpc('manutencoes_realizadas', {}), rpc('manutencoes_plano_morador', {})]);
        if (seq !== MN.seq) return;
        MN.realizadas = r || []; MN.plano = p || [];
      }
      Object.assign(MN, { ok: true, carregando: false });
    } catch (e) { if (seq !== MN.seq) return; Object.assign(MN, { ok: true, carregando: false, erro: H.msg(e) }); }
    if (page === 'manutencoes' || page === 'inicio') render();
  }

  /* situação de cada item */
  function situacao(m) {
    if (m.status === 'cancelada') return { k: 'desativada', txt: 'Desativada', tom: '' };
    if (m.status === 'concluida') return { k: 'concluida', txt: 'Concluída', tom: '' };
    const d = dias(hoje(), m.proximo_vencimento);
    if (m.metadata && m.metadata.data_a_confirmar) return { k: 'confirmar', txt: 'Confirme a data', tom: 'amber', d };
    if (d < 0) return { k: 'vencida', txt: 'Vencida há ' + (-d) + (d === -1 ? ' dia' : ' dias'), tom: 'red', d };
    if (d <= 30) return { k: 'proxima', txt: d === 0 ? 'Vence hoje' : 'Vence em ' + d + (d === 1 ? ' dia' : ' dias'), tom: 'amber', d };
    return { k: 'emdia', txt: 'Em dia', tom: 'green', d };
  }
  const ultima = id => MN.execs.find(e => e.manutencao_id === id);

  // card do Início (síndico e conselho)
  window.manutStatInicio = function () {
    if (!APP.on || !equipe()) return '';
    if (!MN.ok) { if (!MN.carregando) carregar(); return ''; }
    const at = MN.itens.filter(m => m.status === 'agendada' || m.status === 'em_andamento').map(situacao);
    const venc = at.filter(s => s.k === 'vencida').length, prox = at.filter(s => s.k === 'proxima' || s.k === 'confirmar').length;
    return cardStat('Manutenções', String(venc + prox), venc ? venc + (venc === 1 ? ' vencida' : ' vencidas') + (prox ? ' · ' + prox + ' próximas' : '') : prox ? 'Próximos 30 dias ou a confirmar' : 'Tudo em dia', venc ? 'negative' : '');
  };

  /* ---------------- página ---------------- */
  function manutencoesDbPage() {
    const uid = APP.perfil && APP.perfil.user_id; if (MN.uid !== uid) { MN.uid = uid; limpa(); }
    if (!MN.ok && !MN.carregando) carregar();
    if (!equipe()) return paginaMorador();
    const adm = role === 'sindico';
    const sub = adm ? 'Plano preventivo do prédio: o que fazer, quando, e o registro do que foi feito.' : 'Plano preventivo do prédio e o histórico dos serviços.';
    const botao = adm ? '<button class="btn" id="mn-novo">＋ Nova manutenção</button>' : '';
    if (!MN.ok) return head('Manutenções', sub, botao) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (MN.erro) return head('Manutenções', sub, botao) + '<div class="card"><div class="empty">' + esc(MN.erro) + '<br><button class="linkbtn" id="mn-retry">Tentar de novo</button></div></div>';
    let h = head('Manutenções', sub, botao) + (MN.aviso ? '<div class="card" style="margin-bottom:12px"><p style="margin:0">✔ ' + esc(MN.aviso) + '</p></div>' : '');
    if (!MN.itens.length) return h + '<div class="card"><div class="empty">Nenhuma manutenção cadastrada.' + (adm ? '<br><br>Comece pela lista sugerida (caixa d\'água, extintores, caixa de gordura, portão, dedetização, para-raios, bombas e AVCB) e depois ajuste as datas.<br><br><button class="btn" id="mn-sugestoes">Usar a lista sugerida</button>' : '') + '</div></div><p id="mn-erro" class="agerro" role="alert"></p>';
    const comSit = MN.itens.map(m => ({ m, s: situacao(m) }));
    const n = k => comSit.filter(x => x.s.k === k).length;
    const ano = hoje().slice(0, 4);
    h += '<div class="grid stats">' + cardStat('Vencidas', String(n('vencida')), 'Fazer o quanto antes', n('vencida') ? 'negative' : '') +
      cardStat('Próximos 30 dias', String(n('proxima')), 'Preparar a contratação') + cardStat('Em dia', String(n('emdia')), n('confirmar') ? n('confirmar') + ' com data a confirmar' : 'Dentro do prazo') +
      cardStat('Serviços em ' + ano, String(MN.execs.filter(e => e.data_execucao.startsWith(ano)).length), reais(MN.execs.filter(e => e.data_execucao.startsWith(ano)).reduce((s, e) => s + Number(e.valor_centavos || 0), 0)) + ' gastos') + '</div>';
    const grupos = [['vencida', 'Vencidas'], ['confirmar', 'Confirme a data'], ['proxima', 'Próximos 30 dias'], ['emdia', 'Em dia'], ['concluida', 'Concluídas (não repetem)']];
    for (const [k, nome] of grupos) {
      const L = comSit.filter(x => x.s.k === k).sort((a, b) => a.m.proximo_vencimento.localeCompare(b.m.proximo_vencimento));
      if (L.length) h += '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>' + nome + '</h2><span class="pill">' + L.length + '</span></div><div class="list">' + L.map(x => linha(x.m, x.s, adm)).join('') + '</div></div>';
    }
    const des = comSit.filter(x => x.s.k === 'desativada');
    if (des.length) h += '<p><button class="linkbtn" id="mn-verdes">' + (MN.verDesativadas ? 'Esconder desativadas' : 'Ver desativadas (' + des.length + ')') + '</button></p>' +
      (MN.verDesativadas ? '<div class="card"><div class="list">' + des.map(x => linha(x.m, x.s, adm)).join('') + '</div></div>' : '');
    return h + '<p id="mn-erro" class="agerro" role="alert"></p>';
  }
  function linha(m, s, adm) {
    const u = ultima(m.id), ativa = s.k !== 'desativada';
    const quando = s.k === 'concluida' ? 'Feita em ' + br(u && u.data_execucao) : s.k === 'desativada' ? '' : 'Próxima: ' + br(m.proximo_vencimento);
    return '<div class="listrow" style="flex-wrap:wrap"><div class="doticon">◷</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(m.titulo) + '</div>' +
      '<div class="rowmeta">' + esc(m.categoria) + ' · ' + repete(m.periodicidade_meses) + (m.prestador ? ' · ' + esc(m.prestador) : '') + '</div>' +
      '<div class="rowmeta">' + quando + (u && s.k !== 'concluida' ? ' · última: ' + br(u.data_execucao) : !u ? ' · nunca registrada' : '') + '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">' +
      (adm && ativa ? '<button class="btn small" data-mn-reg="' + esc(m.id) + '">Registrar serviço</button>' : '') +
      '<button class="btn secondary small" data-mn-hist="' + esc(m.id) + '">Histórico</button>' +
      (adm && ativa ? '<button class="btn secondary small" data-mn-ed="' + esc(m.id) + '">Editar</button><button class="btn secondary small" data-mn-av="' + esc(m.id) + '">Avisar moradores</button>' : '') +
      (adm ? '<button class="btn secondary small" data-mn-des="' + esc(m.id) + '">' + (ativa ? 'Desativar' : 'Reativar') + '</button>' : '') + '</div></div>' +
      '<div class="rowright">' + (s.k === 'desativada' || s.k === 'concluida' ? '<span class="pill">' + s.txt + '</span>' : '<span class="pill ' + s.tom + '">' + s.txt + '</span>') + '</div></div>';
  }
  function paginaMorador() {   // V1.29: o morador consulta o plano e o que foi feito (sem valores, prestadores ou anexos)
    const sub = 'Plano de manutenção do prédio e os serviços já feitos.';
    if (!MN.ok) return head('Manutenções', sub) + '<div class="card"><div class="empty">Carregando…</div></div>';
    if (MN.erro) return head('Manutenções', sub) + '<div class="card"><div class="empty">' + esc(MN.erro) + '</div></div>';
    const plano = MN.plano || [];
    const proximas = plano.length ? '<div class="card" style="margin-bottom:14px"><div class="cardhead"><h2>Próximas manutenções</h2></div><div class="list">' + plano.map(p => {
        const s = situacao({ status: p.status, proximo_vencimento: p.proximo_vencimento, metadata: {} }), pill = s.k === 'vencida' ? 'Em atraso' : s.k === 'proxima' ? s.txt : 'Prevista';
        return '<div class="listrow"><div class="doticon">◷</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(p.titulo) + '</div><div class="rowmeta">' + esc(p.categoria) + ' · ' + repete(p.periodicidade_meses) +
          '</div><div class="rowmeta">Previsão: ' + br(p.proximo_vencimento) + (p.ultima_execucao ? ' · última: ' + br(p.ultima_execucao) : '') + '</div></div><div class="rowright"><span class="pill ' + (s.k === 'vencida' ? 'red' : s.k === 'proxima' ? 'amber' : '') + '">' + pill + '</span></div></div>'; }).join('') + '</div></div>' : '';
    const feitas = '<div class="card"><div class="cardhead"><h2>Serviços feitos</h2></div>' + (MN.realizadas.length ? '<div class="list">' + MN.realizadas.map(r => '<div class="listrow"><div class="doticon">✔</div><div><div class="rowtitle">' + esc(r.titulo) + '</div><div class="rowmeta">' + esc(r.categoria) + ' · feita em ' + br(r.data_execucao) + '</div></div></div>').join('') + '</div>' : '<div class="empty">Nenhum serviço registrado ainda.</div>') + '</div>';
    return head('Manutenções', sub) + proximas + feitas;
  }
  window.manutencoesDbPage = manutencoesDbPage;

  /* ---------------- formulários ---------------- */
  const fechaBtn = () => { $('mn-x').onclick = H.fechar; };
  function formItem(m) {
    const novo = !m; m = m || { titulo: '', categoria: 'Outros', descricao: '', proximo_vencimento: '', periodicidade_meses: 6, prestador: '' };
    const conf = !novo && m.metadata && m.metadata.data_a_confirmar;
    H.modal('<div class="cardhead"><h2>' + (novo ? 'Nova manutenção' : 'Editar manutenção') + '</h2><button class="linkbtn" id="mn-x">Fechar ×</button></div><form id="mn-f" class="formgrid">' +
      '<label class="full">Nome<input class="field" id="mn-t" maxlength="160" required value="' + esc(m.titulo) + '" placeholder="Ex.: Limpeza da caixa d\'água"></label>' +
      '<label>Categoria<select class="field" id="mn-c">' + CATS.map(c => '<option' + (c === m.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label>Repete a cada (meses)<input class="field" id="mn-p" type="number" min="0" max="120" required value="' + esc(String(m.periodicidade_meses)) + '"><small>0 = não repete</small></label>' +
      '<label>Próxima data<input class="field" id="mn-d" type="date" required value="' + esc(m.proximo_vencimento || '') + '">' + (conf ? '<small>Data sugerida: confirme ou ajuste.</small>' : '') + '</label>' +
      '<label>Prestador (opcional)<input class="field" id="mn-pr" maxlength="120" value="' + esc(m.prestador || '') + '"></label>' +
      '<label class="full">Observações (opcional)<textarea class="field" id="mn-o" rows="3" maxlength="1000">' + esc(m.descricao || '') + '</textarea></label>' +
      '<p id="mn-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="mn-ok">Salvar</button></div></form>');
    fechaBtn();
    $('mn-f').onsubmit = ev => { ev.preventDefault(); H.ocupado($('mn-ok'), async () => {
      try { await rpc('salvar_manutencao', { p_id: novo ? null : m.id, p_titulo: $('mn-t').value.trim(), p_categoria: $('mn-c').value, p_descricao: $('mn-o').value.trim() || null,
          p_proximo: $('mn-d').value || null, p_periodicidade: parseInt($('mn-p').value, 10), p_prestador: $('mn-pr').value.trim() || null });
        H.fechar(); MN.aviso = novo ? 'Manutenção cadastrada.' : 'Manutenção atualizada.'; limpa(); render(); }
      catch (e) { $('mn-ferro').textContent = H.msg(e); }
    }); };
  }

  function formRegistro(m) {
    const cats = window.CATFIN && CATFIN.opcoes ? CATFIN.opcoes('despesa', 'Manutenção e reparos') : '<option>Manutenção e reparos</option>';
    H.modal('<div class="cardhead"><h2>Registrar serviço</h2><button class="linkbtn" id="mn-x">Fechar ×</button></div><p class="rowmeta" style="margin:0 0 10px">' + esc(m.titulo) + '</p><form id="mn-rf" class="formgrid">' +
      '<label>Data do serviço<input class="field" id="mn-rd" type="date" required max="' + hoje() + '" value="' + hoje() + '"></label>' +
      '<label>Prestador<input class="field" id="mn-rp" maxlength="120" value="' + esc(m.prestador || '') + '"></label>' +
      '<label>Valor (opcional)<input class="field" id="mn-rv" inputmode="decimal" placeholder="0,00"></label>' +
      '<label class="full">Observações (opcional)<textarea class="field" id="mn-ro" rows="2" maxlength="1000"></textarea></label>' +
      '<label class="full">Nota, laudo ou certificado (opcional, até 5)<input class="field" type="file" id="mn-ra" multiple accept=".pdf,image/*"></label>' +
      '<label class="full" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="mn-rc"> Lançar a despesa em Contas a pagar</label>' +
      '<div class="full formgrid" id="mn-rcbox" style="display:none;padding:0"><label>Vencimento<input class="field" id="mn-rcv" type="date" value="' + hoje() + '"></label><label>Categoria<select class="field" id="mn-rcc">' + cats + '</select></label></div>' +
      '<p class="full rowmeta" id="mn-rprox" style="margin:0"></p>' +
      '<p id="mn-rerro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="mn-rok">Registrar</button></div></form>');
    fechaBtn();
    const prox = () => { const d = $('mn-rd').value, u = ultima(m.id), base = u && u.data_execucao > d ? u.data_execucao : d;
      $('mn-rprox').textContent = !d ? '' : m.periodicidade_meses > 0 ? 'Próxima data: ' + br(somaMeses(base, m.periodicidade_meses)) + ' (' + repete(m.periodicidade_meses) + ')' : 'Este serviço não repete: fica como concluído.'; };
    $('mn-rd').oninput = prox; prox();
    $('mn-rc').onchange = () => { $('mn-rcbox').style.display = $('mn-rc').checked ? '' : 'none'; };
    $('mn-rf').onsubmit = ev => { ev.preventDefault(); H.ocupado($('mn-rok'), async () => {
      const erro = t => { $('mn-rerro').textContent = t; };
      try {
        const vt = $('mn-rv').value.trim(), valor = vt ? window.parseCentavos(vt) : null;
        if (vt && (!valor || valor <= 0)) return erro('Valor inválido. Use o formato 450,00.');
        if ($('mn-rc').checked && !valor) return erro('Informe o valor para lançar em Contas a pagar.');
        const fs = [...($('mn-ra').files || [])]; if (fs.length > 5) return erro('No máximo 5 anexos.');
        const id = crypto.randomUUID(), anexos = [];
        for (const f of fs) {
          if (!TIPOS[f.type]) return erro('Anexe PDF ou foto (JPG, PNG, WEBP, HEIC).');
          if (f.size > 15 * 1048576) return erro('Cada anexo pode ter até 15 MB.');
          const c = APP.perfil.condominio_id + '/' + m.id + '/' + id + '/' + crypto.randomUUID() + '.' + TIPOS[f.type];
          const up = await APP.sb.storage.from('manutencao').upload(c, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
          anexos.push({ caminho: c, nome: f.name, tipo: f.type, tamanho: f.size });
        }
        const lancar = $('mn-rc').checked;
        await rpc('registrar_execucao_manutencao', { p_id: id, p_manutencao_id: m.id, p_data: $('mn-rd').value, p_prestador: $('mn-rp').value.trim() || null, p_valor_centavos: valor,
          p_observacoes: $('mn-ro').value.trim() || null, p_anexos: anexos, p_conta: $('mn-rc').checked ? { vencimento: $('mn-rcv').value, categoria: $('mn-rcc').value } : null });
        H.fechar(); MN.aviso = 'Serviço registrado' + (lancar ? ' e lançado em Contas a pagar' : '') + '.'; limpa(); render();
      } catch (e) { erro(H.msg(e)); }
    }); };
  }

  async function historico(m) {
    const ex = MN.execs.filter(e => e.manutencao_id === m.id), s = situacao(m);
    const anexosDe = id => MN.anexos.filter(a => a.execucao_id === id);
    H.modal('<div class="cardhead"><h2>' + esc(m.titulo) + '</h2><button class="linkbtn" id="mn-x">Fechar ×</button></div>' +
      '<p class="rowmeta" style="margin:0 0 6px">' + esc(m.categoria) + ' · ' + repete(m.periodicidade_meses) + (s.k === 'desativada' || s.k === 'concluida' ? '' : ' · próxima: ' + br(m.proximo_vencimento)) + '</p>' +
      (m.descricao ? '<p style="white-space:pre-wrap;margin:0 0 10px">' + esc(m.descricao) + '</p>' : '') +
      '<h3 style="font-size:15px;margin:12px 0 8px">Serviços feitos</h3>' + (ex.length ? '<div class="list">' + ex.map(e => '<div class="listrow"><div class="doticon">✔</div><div style="flex:1;min-width:0">' +
        '<div class="rowtitle">' + br(e.data_execucao) + (e.valor_centavos ? ' · ' + reais(e.valor_centavos) : '') + '</div>' +
        '<div class="rowmeta">' + esc(e.prestador || 'Prestador não informado') + (e.conta_pagar_id ? ' · lançada em Contas a pagar' : '') + '</div>' +
        (e.observacoes ? '<div class="rowmeta" style="white-space:pre-wrap">' + esc(e.observacoes) + '</div>' : '') +
        anexosDe(e.id).map(a => '<div><button class="linkbtn" data-mn-arq="' + esc(a.storage_path) + '">📎 ' + esc(a.nome_arquivo) + '</button></div>').join('') + '</div></div>').join('') + '</div>'
        : '<div class="empty">Nenhum serviço registrado ainda.</div>'));
    fechaBtn();
    document.querySelectorAll('[data-mn-arq]').forEach(b => { b.onclick = async () => {
      const r = await APP.sb.storage.from('manutencao').createSignedUrl(b.dataset.mnArq, 120);
      if (r.error || !r.data) { b.textContent = 'Não foi possível abrir'; return; } window.open(r.data.signedUrl, '_blank', 'noopener');
    }; });
  }

  function formAviso(m) {
    const d = m.proximo_vencimento >= hoje() ? m.proximo_vencimento : hoje();
    const texto = dt => 'No dia ' + br(dt) + ' será feita a manutenção "' + m.titulo + '"' + (m.prestador ? ', pela empresa ' + m.prestador : '') + '.\n\nPedimos a compreensão de todos. Qualquer dúvida, fale com a síndica.';
    H.modal('<div class="cardhead"><h2>Avisar os moradores</h2><button class="linkbtn" id="mn-x">Fechar ×</button></div><form id="mn-af" class="formgrid">' +
      '<label>Data do serviço<input class="field" id="mn-ad" type="date" value="' + d + '"></label>' +
      '<label class="full">Título<input class="field" id="mn-at" maxlength="120" value="' + esc('Manutenção: ' + m.titulo) + '"></label>' +
      '<label class="full">Texto<textarea class="field" id="mn-ax" rows="6" maxlength="4000">' + esc(texto(d)) + '</textarea></label>' +
      '<p id="mn-aerro" class="agerro full" role="alert"></p><div class="full" id="mn-afim"><button class="btn" id="mn-aok">Publicar em Avisos</button></div></form>');
    fechaBtn();
    let editado = false; $('mn-ax').oninput = () => { editado = true; };
    $('mn-ad').oninput = () => { if (!editado && $('mn-ad').value) $('mn-ax').value = texto($('mn-ad').value); };
    $('mn-af').onsubmit = ev => { ev.preventDefault(); H.ocupado($('mn-aok'), async () => {
      try {
        const dt = $('mn-ad').value, tit = $('mn-at').value.trim(), txt = $('mn-ax').value.trim();
        const id = await rpc('salvar_aviso', { p_id: null, p_titulo: tit, p_conteudo: txt, p_fixado: false, p_valido_ate: dt || null });
        const t = await APP.sb.from('avisos').select('token_publico').eq('id', id), tok = t.data && t.data[0] && t.data[0].token_publico;
        const link = tok ? location.origin + location.pathname.replace(/index\.html$/, '') + '?a=' + encodeURIComponent(tok) : '';
        const wa = 'https://wa.me/?text=' + encodeURIComponent('📢 *' + tit + '*\n\n' + txt + (link ? '\n\n' + link : ''));
        if (APP.av) APP.av.ok = false;   // a aba Avisos recarrega
        $('mn-afim').innerHTML = '<p style="margin:0 0 10px">✔ Aviso publicado na aba Avisos.</p><a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(wa) + '">Mandar no WhatsApp</a>';
      } catch (e) { $('mn-aerro').textContent = H.msg(e); }
    }); };
  }

  function bind() {
    const acha = id => MN.itens.find(x => x.id === id);
    const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
    on('mn-novo', () => formItem(null));
    on('mn-retry', () => { limpa(); render(); });
    on('mn-verdes', () => { MN.verDesativadas = !MN.verDesativadas; render(); });
    on('mn-sugestoes', () => H.ocupado($('mn-sugestoes'), async () => {
      try { const n = await rpc('semear_manutencoes_sugeridas', {}); MN.aviso = n + ' manutenções sugeridas cadastradas. Confirme ou ajuste a data de cada uma.'; limpa(); render(); }
      catch (e) { $('mn-erro').textContent = H.msg(e); }
    }));
    document.querySelectorAll('[data-mn-reg]').forEach(b => { b.onclick = () => formRegistro(acha(b.dataset.mnReg)); });
    document.querySelectorAll('[data-mn-ed]').forEach(b => { b.onclick = () => formItem(acha(b.dataset.mnEd)); });
    document.querySelectorAll('[data-mn-hist]').forEach(b => { b.onclick = () => historico(acha(b.dataset.mnHist)); });
    document.querySelectorAll('[data-mn-av]').forEach(b => { b.onclick = () => formAviso(acha(b.dataset.mnAv)); });
    document.querySelectorAll('[data-mn-des]').forEach(b => { b.onclick = () => H.ocupado(b, async () => {
      const m = acha(b.dataset.mnDes), des = m.status !== 'cancelada';
      try { await rpc('desativar_manutencao', { p_id: m.id, p_desativar: des }); MN.aviso = des ? 'Manutenção desativada (o histórico continua guardado).' : 'Manutenção reativada.'; limpa(); render(); }
      catch (e) { $('mn-erro').textContent = H.msg(e); }
    }); });
  }
  const renderAnterior = window.render;
  window.render = function () {
    const uid = APP.on && APP.perfil && APP.perfil.user_id; if (APP.on && MN.uid !== uid) { MN.uid = uid; limpa(); }
    if (APP.on && page !== 'manutencoes' && MN.aviso) MN.aviso = '';
    if (APP.on && page === 'manutencoes' && MN.ok && !MN.carregando && MN._ultima !== 'manutencoes') limpa();   // ao voltar à aba, recarrega
    MN._ultima = page;
    renderAnterior();
    if (APP.on && page === 'manutencoes') bind();
  };
})();
