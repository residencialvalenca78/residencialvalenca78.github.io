/* V1.9 — Login por convite, convites do síndico e aviso da vaga de visitante, ligados ao Supabase.
   Carregado depois do script principal do index.html (usa role, page, render, head, navCard).
   Sem configuração (config.js vazio) o app continua em modo demonstração. */
(function () {
  'use strict';
  const cfg = window.APP_CONFIG || {};
  const APP = window.APP = {
    on: false, sb: null, uid: null, perfil: null, unidades: [], minhas: [],
    avisos: [], avisosOk: false, avisosCarregando: false, avisosErro: '',
    convites: [], convitesOk: false, convitesCarregando: false, convitesErro: '', ultimoConvite: null,
    bootando: false, recuperando: false, recarregar: () => location.reload()
  };
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const agoraBR = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Sao_Paulo', hour12: false }).slice(0, 5);
  const fmtData = d => String(d).slice(0, 10).split('-').reverse().join('/');
  const hhmm = t => String(t).slice(0, 5);
  const gateEl = () => $('authgate');

  if (!(cfg.SUPABASE_URL && cfg.SUPABASE_KEY && window.supabase && window.supabase.createClient)) {
    if (gateEl()) gateEl().classList.add('hide');     // modo demonstração
    return;
  }

  function msgErro(e) {
    const m = (e && e.message) || String(e || '');
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    if (/row-level security|permission denied/i.test(m)) return 'Você não tem permissão para esta ação.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
    if (/same password/i.test(m)) return 'Escolha uma senha diferente da anterior.';
    return m || 'Erro inesperado.';
  }
  async function ocupado(btn, fn) {
    if (btn) btn.disabled = true;
    try { return await fn(); } finally { if (btn) btn.disabled = false; }
  }

  /* ---------------- tela de acesso (gate) ---------------- */
  function gate(html) { const g = gateEl(); g.classList.remove('hide'); g.innerHTML = '<div class="authcard">' + html + '</div>'; olhos(g); }
  // V1.28: botão "Mostrar" ao lado de cada campo de senha
  function olhos(raiz) {
    raiz.querySelectorAll('input[type="password"]').forEach(inp => {
      if (inp.dataset.olho) return; inp.dataset.olho = '1';
      const box = document.createElement('div'); box.style.cssText = 'position:relative';
      inp.parentNode.insertBefore(box, inp); box.appendChild(inp); inp.style.paddingRight = '84px';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'linkbtn'; b.textContent = 'Mostrar'; b.setAttribute('aria-label', 'Mostrar senha');
      b.style.cssText = 'position:absolute;right:10px;top:50%;transform:translateY(-50%);margin-top:2px';
      b.onclick = () => { const ver = inp.type === 'password'; inp.type = ver ? 'text' : 'password'; b.textContent = ver ? 'Ocultar' : 'Mostrar'; b.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha'); inp.focus(); };
      box.appendChild(b);
    });
  }
  // V1.28: código do convite que veio pelo link (?convite=), guardado até a pessoa entrar
  const CONVITE_KEY = 'valenca_convite';
  const convitePendente = {
    ler() { try { return localStorage.getItem(CONVITE_KEY) || APP.conviteMem || null; } catch (e) { return APP.conviteMem || null; } },
    gravar(t) { APP.conviteMem = t; try { localStorage.setItem(CONVITE_KEY, t); } catch (e) { /* ok */ } },
    limpar() { APP.conviteMem = null; try { localStorage.removeItem(CONVITE_KEY); } catch (e) { /* ok */ } }
  };
  (() => { try {
    const t = new URLSearchParams(location.search).get('convite');
    if (t && /^[A-Za-z0-9_-]{24,80}$/.test(t)) { convitePendente.gravar(t); history.replaceState(null, '', location.pathname + location.hash); }
  } catch (e) { /* ok */ } })();
  const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
  function erroGate(msg) { const el = $('ag-erro'); if (el) el.textContent = msg || ''; }
  function telaMsg(titulo, texto, botoes) {
    gate('<h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p><div class="agbtns">' + botoes.map((b, i) => '<button class="btn ' + (i ? 'secondary' : '') + '" data-ag="' + i + '">' + esc(b[0]) + '</button>').join('') + '</div>');
    botoes.forEach((b, i) => { const el = document.querySelector('[data-ag="' + i + '"]'); if (el) el.onclick = b[1]; });
  }
  function telaEntrar(msgInicial, forcar) {
    if (!forcar && !msgInicial && convitePendente.ler() && !APP.jaMostrouCriar) { APP.jaMostrouCriar = true; return telaCriar(); }
    gate('<h1>Entrar</h1><p class="agsub">Acesso para moradores, conselho e síndico.</p>' +
      '<form id="ag-f"><label>E-mail<input class="field" type="email" id="ag-email" autocomplete="username" required></label>' +
      '<label>Senha<input class="field" type="password" id="ag-senha" autocomplete="current-password" required></label>' +
      '<p id="ag-erro" class="agerro" role="alert"></p><button class="btn" id="ag-ok">Entrar</button></form>' +
      '<div class="aglinks"><button class="linkbtn" id="ag-criar">Recebi um convite — criar conta</button><button class="linkbtn" id="ag-rec">Esqueci a senha</button></div>');
    if (msgInicial) erroGate(msgInicial);
    $('ag-criar').onclick = telaCriar; $('ag-rec').onclick = telaRecuperar;
    $('ag-f').onsubmit = async ev => {
      ev.preventDefault();
      await ocupado($('ag-ok'), async () => {
        const { error } = await APP.sb.auth.signInWithPassword({ email: $('ag-email').value.trim(), password: $('ag-senha').value });
        if (error) return erroGate(msgErro(error));
        await boot();
      });
    };
  }
  function telaCriar() {
    gate('<h1>Criar conta</h1><p class="agsub">Use o <b>mesmo e-mail</b> para o qual o síndico enviou o convite.</p>' +
      '<form id="ag-f"><label>E-mail<input class="field" type="email" id="ag-email" autocomplete="username" required></label>' +
      '<label>Senha (mínimo 8 caracteres)<input class="field" type="password" id="ag-senha" minlength="8" autocomplete="new-password" required></label>' +
      '<p id="ag-erro" class="agerro" role="alert"></p><button class="btn" id="ag-ok">Criar conta</button></form>' +
      '<div class="aglinks"><button class="linkbtn" id="ag-voltar">Já tenho conta — entrar</button></div>');
    $('ag-voltar').onclick = () => telaEntrar(null, true);
    const tok = convitePendente.ler();
    if (tok) APP.sb.rpc('convite_previa', { p_token: tok }).then(r => {
      const d = r && r.data; if (!d || !$('ag-email')) return;
      if (!d.valido) { convitePendente.limpar(); return erroGate('Este link de convite expirou ou já foi usado. Peça um novo ao síndico.'); }
      $('ag-email').value = d.email; $('ag-email').readOnly = true;
      const sub = document.querySelector('.authcard .agsub');
      if (sub) sub.innerHTML = 'Convite para <b>' + esc(d.papel === 'conselho' ? 'Conselho' : 'Morador') + (d.unidade ? ' · Unidade ' + esc(d.unidade) : '') + '</b>. Crie uma senha para entrar.';
      if (!$('ag-senha').value) $('ag-senha').focus();
    }).catch(() => {});
    $('ag-f').onsubmit = async ev => {
      ev.preventDefault();
      const email = $('ag-email').value.trim(), senha = $('ag-senha').value;
      if (senha.length < 8) return erroGate('A senha precisa ter pelo menos 8 caracteres.');
      await ocupado($('ag-ok'), async () => {
        const { data, error } = await APP.sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: urlApp() } });
        if (error) return erroGate(msgErro(error));
        if (data && data.session) return boot();
        telaMsg('Confirme seu e-mail', 'Enviamos um link de confirmação para ' + email + '. Abra o e-mail, toque no link e depois entre com a sua senha' + (convitePendente.ler() ? ': o convite é validado sozinho.' : ' e informe o código do convite.'), [['Ir para o login', () => telaEntrar(null, true)]]);
      });
    };
  }
  function telaRecuperar() {
    gate('<h1>Recuperar senha</h1><p class="agsub">Enviaremos um link para redefinir a senha.</p>' +
      '<form id="ag-f"><label>E-mail<input class="field" type="email" id="ag-email" autocomplete="username" required></label>' +
      '<p id="ag-erro" class="agerro" role="alert"></p><button class="btn" id="ag-ok">Enviar link</button></form>' +
      '<div class="aglinks"><button class="linkbtn" id="ag-voltar">Voltar</button></div>');
    $('ag-voltar').onclick = () => telaEntrar(null, true);
    $('ag-f').onsubmit = async ev => {
      ev.preventDefault();
      await ocupado($('ag-ok'), async () => {
        const { error } = await APP.sb.auth.resetPasswordForEmail($('ag-email').value.trim(), { redirectTo: location.origin + location.pathname });
        if (error) return erroGate(msgErro(error));
        telaMsg('Verifique seu e-mail', 'Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.', [['Voltar ao login', () => telaEntrar()]]);
      });
    };
  }
  function telaNovaSenha() {
    gate('<h1>Nova senha</h1><p class="agsub">Defina a nova senha de acesso.</p>' +
      '<form id="ag-f"><label>Nova senha (mínimo 8 caracteres)<input class="field" type="password" id="ag-senha" minlength="8" autocomplete="new-password" required></label>' +
      '<p id="ag-erro" class="agerro" role="alert"></p><button class="btn" id="ag-ok">Salvar senha</button></form>');
    $('ag-f').onsubmit = async ev => {
      ev.preventDefault();
      const senha = $('ag-senha').value;
      if (senha.length < 8) return erroGate('A senha precisa ter pelo menos 8 caracteres.');
      await ocupado($('ag-ok'), async () => {
        const { error } = await APP.sb.auth.updateUser({ password: senha });
        if (error) return erroGate(msgErro(error));
        APP.recuperando = false;
        try { history.replaceState(null, '', location.pathname); } catch (_) {}
        await boot();
      });
    };
  }
  async function telaConvite() {
    const tok = convitePendente.ler();
    if (tok && !APP.tentouConvite) {
      APP.tentouConvite = true;
      const { error } = await APP.sb.rpc('aceitar_convite', { p_token: tok });
      if (!error) { convitePendente.limpar(); APP.bootando = false; return boot(); }
      APP.erroConviteLink = msgErro(error);
    }
    gate('<h1>Código do convite</h1><p class="agsub">Conta ' + esc(APP.email || '') + ' ativa. Informe o código que o síndico enviou para liberar o acesso.</p>' +
      '<form id="ag-f"><label>Código do convite<input class="field" id="ag-token" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>' +
      '<p id="ag-erro" class="agerro" role="alert"></p><button class="btn" id="ag-ok">Validar convite</button></form>' +
      '<div class="aglinks"><button class="linkbtn" id="ag-sair">Sair</button></div>');
    $('ag-sair').onclick = sair;
    if (tok) { $('ag-token').value = tok; erroGate(APP.erroConviteLink || ''); }
    $('ag-f').onsubmit = async ev => {
      ev.preventDefault();
      await ocupado($('ag-ok'), async () => {
        const { error } = await APP.sb.rpc('aceitar_convite', { p_token: $('ag-token').value.trim() });
        if (error) return erroGate(msgErro(error));
        convitePendente.limpar();
        await boot();
      });
    };
  }
  async function sair() {
    try { await APP.sb.auth.signOut(); } catch (_) {}
    APP.recarregar();
  }

  /* ---------------- inicialização / sessão ---------------- */
  async function boot() {
    if (APP.bootando) return;
    APP.bootando = true;
    try {
      if (/type=recovery/.test(location.hash) && !APP.recuperando) { APP.recuperando = true; return telaNovaSenha(); }
      if (APP.recuperando) return;
      const { data, error } = await APP.sb.auth.getSession();
      if (error) throw error;
      const session = data && data.session;
      if (!session) return telaEntrar();
      APP.uid = session.user.id; APP.email = session.user.email;
      const r = await APP.sb.from('perfis').select('user_id,condominio_id,nome,email,papel,ativo').eq('user_id', APP.uid).maybeSingle();
      if (r.error) throw r.error;
      if (!r.data) return telaConvite();
      if (!r.data.ativo) return telaMsg('Acesso desativado', 'Seu acesso foi desativado. Fale com o síndico.', [['Sair', sair]]);
      APP.perfil = r.data;
      const [u, v] = await Promise.all([
        APP.sb.from('unidades').select('id,identificacao').order('identificacao'),
        APP.sb.from('vinculos_unidades').select('unidade_id').eq('user_id', APP.uid).eq('ativo', true)
      ]);
      if (u.error) throw u.error; if (v.error) throw v.error;
      APP.unidades = u.data || [];
      APP.minhas = (v.data || []).map(x => x.unidade_id);
      entrarNoApp();
    } catch (e) {
      telaMsg('Não foi possível carregar', msgErro(e), [['Tentar de novo', () => { APP.bootando = false; boot(); }], ['Sair', sair]]);
    } finally { APP.bootando = false; }
  }

  function entrarNoApp() {
    APP.on = true; APP.avisosOk = false; APP.convitesOk = false;
    role = APP.perfil.papel; page = 'inicio';
    gateEl().classList.add('hide'); gateEl().innerHTML = '';
    const sel = $('role'); if (sel) sel.classList.add('hide');
    const lab = document.querySelector('label[for="role"]'); if (lab) lab.classList.add('hide');
    if (!$('btnsair')) {
      const b = document.createElement('button');
      b.id = 'btnsair'; b.className = 'btn secondary'; b.textContent = 'Sair'; b.onclick = sair;
      $('avatar').parentNode.insertBefore(b, $('avatar'));
    }
    const nc = $('navconvites'); if (nc) nc.classList.toggle('hide', role !== 'sindico');
    document.querySelectorAll('[data-page="boletos"]').forEach(b => b.classList.toggle('hide', role !== 'sindico'));
    // V1.29: nomes e itens do menu por perfil
    document.querySelectorAll('.side [data-page="cobranca"]').forEach(b => { b.lastChild.textContent = role === 'morador' ? 'Minha cobrança' : 'Cobrança mensal'; });
    const nb = $('navbackup'); if (nb) nb.classList.toggle('hide', role !== 'sindico');
    if (typeof labels === 'object') labels.cobranca = role === 'morador' ? 'Minha cobrança' : 'Cobrança mensal';   // boletos: só o síndico; a cobrança por unidade é de todos (cada perfil vê o que lhe cabe)
    const sf = document.querySelector('.sidefoot');
    if (sf) sf.innerHTML = esc(APP.perfil.nome) + '<br>Versão 1.32.0';
    render();
  }

  /* ---------------- render: avisos de módulos em demonstração ---------------- */
  const renderOrig = window.render;
  window.render = function () {
    if (APP.on && role !== 'sindico' && ['boletos'].includes(page)) page = 'inicio';
    if (page === 'contaspagar' && (!APP.on || role === 'morador')) page = 'financeiro';
    if (APP.on && role !== 'sindico' && ['contaspagar', 'contasreceber', 'aplicacao', 'previsao', 'categorias', 'convites', 'backup', 'prestacao'].includes(page)) page = 'financeiro';   // V1.29: abas por perfil   // contas a pagar: só síndico e conselho   // rota protegida (cobrança/boletos)
    if (APP.on && role === 'morador' && page === 'financeiro') page = 'dashboard';   // V1.31.1: Livro-caixa só para síndico e conselho
    renderOrig();
    if (!APP.on) return;
    if (role !== 'sindico') document.querySelectorAll('[data-go="boletos"]').forEach(e => e.remove());
    if (page !== 'convites') { APP.ultimoConvite = null; APP.acessoAviso = ''; if (APP.acessosOk) APP.acessosOk = false; }
    const c = $('content');
    if (!['reservas', 'convites', 'menu', 'financeiro', 'dashboard', 'contaspagar', 'categorias', 'contasreceber', 'aplicacao', 'previsao', 'dre', 'boletos', 'avisos', 'documentos', 'ocorrencias', 'manutencoes', 'inicio', 'cobranca', 'enquetes', 'backup', 'prestacao'].includes(page)) {
      c.insertAdjacentHTML('afterbegin', '<div class="notice">Este módulo ainda é uma demonstração: os dados são fictícios e não são salvos.</div>');
    }
    if (page === 'reservas') bindVaga();
    if (page === 'convites') bindConvites();
  };

  /* ---------------- vaga de visitante (aviso, não reserva) ---------------- */
  async function carregarAvisos() {
    APP.avisosCarregando = true; APP.avisosErro = '';
    const r = await APP.sb.from('avisos_vaga_visitante')
      .select('id,unidade_id,criado_por,data_uso,hora_inicio,hora_fim,observacao,status')
      .gte('data_uso', hojeBR()).order('data_uso', { ascending: true }).order('hora_inicio', { ascending: true });
    APP.avisosCarregando = false; APP.avisosOk = true;
    if (r.error) { APP.avisosErro = msgErro(r.error); APP.avisos = []; } else APP.avisos = r.data || [];
    if (page === 'reservas') render();
  }
  const nomeUnidade = id => { const u = APP.unidades.find(x => x.id === id); return u ? 'Unidade ' + esc(u.identificacao) : 'Unidade'; };
  function estadoAviso(a) {
    if (a.status === 'cancelado') return { txt: 'Cancelado', cls: '', ativo: false };
    const hoje = hojeBR();
    if (a.data_uso < hoje || (a.data_uso === hoje && hhmm(a.hora_fim) <= agoraBR())) return { txt: 'Encerrado', cls: '', ativo: false };
    return { txt: 'Aviso ativo', cls: 'green', ativo: true };
  }
  function vagaPage() {
    if (!APP.avisosOk && !APP.avisosCarregando) carregarAvisos();
    const podeAvisar = role === 'sindico' || APP.minhas.length > 0;
    let corpo;
    if (!APP.avisosOk) corpo = '<div class="empty">Carregando avisos…</div>';
    else if (APP.avisosErro) corpo = '<div class="empty">' + esc(APP.avisosErro) + '<br><button class="linkbtn" id="vaga-retry">Tentar de novo</button></div>';
    else corpo = APP.avisos.map(a => {
      const st = estadoAviso(a);
      const dono = role === 'sindico' || a.criado_por === APP.uid, pode = st.ativo && dono;
      return '<div class="listrow"><div class="doticon">🚗</div><div><div class="rowtitle">Uso previsto da vaga de visitante</div>' +
        '<div class="rowmeta">' + fmtData(a.data_uso) + ' · ' + hhmm(a.hora_inicio) + '–' + hhmm(a.hora_fim) + '</div>' +
        '<div class="rowmeta">Responsável: ' + nomeUnidade(a.unidade_id) + (a.observacao ? ' · ' + esc(a.observacao) : '') + '</div></div>' +
        '<div class="rowright"><span class="pill ' + st.cls + '">' + st.txt + '</span>' + (dono ? '<div>' + (pode ? '<button class="linkbtn" data-vaga-cancel="' + esc(a.id) + '">Cancelar aviso</button> · ' : '') + '<button class="linkbtn" style="color:var(--red)" data-vaga-excluir="' + esc(a.id) + '">Excluir</button></div>' : '') + '</div></div>';
    }).join('') || '<div class="empty">Ainda não há avisos de uso da vaga.</div>';
    return head('Vaga de visitante', 'Mural de avisos para informar os demais moradores sobre a utilização da única vaga.',
      podeAvisar ? '<button class="btn" id="newvisitor">' + (role === 'sindico' ? '＋ Publicar aviso' : '＋ Avisar uso') + '</button>' : '') +
      '<div class="notice">Este módulo não realiza reservas nem garante a disponibilidade da vaga. É apenas um aviso de intenção de uso para os moradores.</div>' +
      (podeAvisar ? '' : '<div class="notice">Seu perfil ainda não está vinculado a uma unidade. Peça ao síndico para vincular você a uma unidade para poder publicar avisos.</div>') +
      '<div class="card"><div class="cardhead"><h2>Avisos de utilização</h2></div><div class="list">' + corpo + '</div></div>';
  }
  function bindVaga() {
    const nv = $('newvisitor'); if (nv) nv.onclick = formAviso;
    const rt = $('vaga-retry'); if (rt) rt.onclick = () => { APP.avisosOk = false; render(); };
    document.querySelectorAll('[data-vaga-excluir]').forEach(b => b.onclick = async () => {
      if (!confirm('Excluir este aviso de uso da vaga? Ele some do mural para todos e não pode ser recuperado.')) return;
      await ocupado(b, async () => {
        const r = await APP.sb.rpc('excluir_aviso_vaga', { p_id: b.dataset.vagaExcluir });
        if (r.error) return alert(msgErro(r.error));
        APP.avisosOk = false; render();
      });
    });
    document.querySelectorAll('[data-vaga-cancel]').forEach(b => b.onclick = async () => {
      if (!confirm('Cancelar este aviso de uso da vaga?')) return;
      await ocupado(b, async () => {
        const r = await APP.sb.from('avisos_vaga_visitante').update({ status: 'cancelado' }).eq('id', b.dataset.vagaCancel).select('id');
        if (r.error) return alert(msgErro(r.error));
        if (!r.data || !r.data.length) return alert('Não foi possível cancelar este aviso.');
        APP.avisosOk = false; render();
      });
    });
  }
  function modal(html) {
    fechaModal();
    const m = document.createElement('div'); m.className = 'modal'; m.id = 'avmodal';
    m.innerHTML = '<div class="card modalcard">' + html + '</div>'; document.body.appendChild(m);
  }
  function fechaModal() { const m = $('avmodal'); if (m) m.remove(); }
  function formAviso() {
    const unids = role === 'sindico' ? APP.unidades : APP.unidades.filter(u => APP.minhas.includes(u.id));
    if (!unids.length) return alert('Seu perfil não está vinculado a uma unidade.');
    const hoje = hojeBR(); const max = new Date(Date.now() + 90 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    modal('<div class="cardhead"><h2>Avisar uso da vaga</h2><button class="linkbtn" id="av-x">Fechar ×</button></div>' +
      '<p class="smallnote" style="margin-top:0">Isto é um aviso aos demais moradores. Não reserva nem garante a vaga.</p>' +
      '<form id="av-f" class="formgrid"><label class="full">Unidade responsável<select class="field" id="av-un">' + unids.map(u => '<option value="' + esc(u.id) + '">Unidade ' + esc(u.identificacao) + '</option>').join('') + '</select></label>' +
      '<label class="full">Data<input class="field" type="date" id="av-d" value="' + hoje + '" min="' + hoje + '" max="' + max + '" required></label>' +
      '<label>Início<input class="field" type="time" id="av-i" value="14:00" required></label><label>Fim<input class="field" type="time" id="av-t" value="18:00" required></label>' +
      '<label class="full">Observação (opcional)<input class="field" id="av-o" maxlength="200"></label>' +
      '<p id="av-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="av-ok">Publicar aviso</button></div></form>');
    $('av-x').onclick = fechaModal;
    $('av-f').onsubmit = async ev => {
      ev.preventDefault();
      const erro = m => { $('av-erro').textContent = m; };
      const d = $('av-d').value, i = $('av-i').value, t = $('av-t').value, o = $('av-o').value.trim();
      if (t <= i) return erro('O horário final deve ser depois do inicial.');
      await ocupado($('av-ok'), async () => {
        const r = await APP.sb.from('avisos_vaga_visitante').insert({
          condominio_id: APP.perfil.condominio_id, unidade_id: $('av-un').value, criado_por: APP.uid,
          data_uso: d, hora_inicio: i, hora_fim: t, observacao: o || null
        });
        if (r.error) return erro(msgErro(r.error));
        fechaModal(); APP.avisosOk = false; render();
      });
    };
  }

  /* ---------------- convites (somente síndico) ---------------- */
  async function carregarConvites() {
    APP.convitesCarregando = true; APP.convitesErro = '';
    const r = await APP.sb.from('convites').select('id,email,papel,unidade_id,expira_em,aceito_em,created_at').order('created_at', { ascending: false }).limit(50);
    APP.convitesCarregando = false; APP.convitesOk = true;
    if (r.error) { APP.convitesErro = msgErro(r.error); APP.convites = []; } else APP.convites = r.data || [];
    if (page === 'convites') render();
  }
  function textoConvite(c) {
    return '🏢 *Edifício Valença — convite para o aplicativo*\n\nOlá! Você foi convidado(a) para o app do condomínio.\n\n1) Toque no link: ' + urlApp() + '?convite=' + c.token +
      '\n2) Crie uma senha (o e-mail ' + c.email + ' já vem preenchido).\n3) Confirme o e-mail pelo link que você vai receber.\n4) Entre com a sua senha: o acesso é liberado sozinho.' +
      '\n\nSe o app pedir um código, use: ' + c.token + '\nO convite vale até ' + fmtData(c.expira) + '.';
  }
  function convitesPage() {
    if (role !== 'sindico') return head('Convites', 'Acesso restrito ao síndico.');
    if (!APP.convitesOk && !APP.convitesCarregando) carregarConvites();
    const novo = APP.ultimoConvite;
    const cardNovo = novo ? '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>Convite gerado</h2></div>' +
      '<p class="smallnote" style="margin-top:0"><b>Copie agora:</b> o código aparece só desta vez. Se perder, gere outro convite (o anterior deixa de valer).</p>' +
      '<textarea class="field" id="cv-texto" rows="7" readonly style="width:100%">' + esc(textoConvite(novo)) + '</textarea>' +
      '<div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap"><button class="btn" id="cv-copiar">Copiar mensagem</button>' +
      '<a class="btn secondary" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(textoConvite(novo)) + '">Enviar pelo WhatsApp</a></div></div>' : '';
    let lista;
    if (!APP.convitesOk) lista = '<div class="empty">Carregando convites…</div>';
    else if (APP.convitesErro) lista = '<div class="empty">' + esc(APP.convitesErro) + '</div>';
    else lista = APP.convites.map(c => {
      const aceito = !!c.aceito_em, pend = !aceito && new Date(c.expira_em) > new Date();
      const un = c.unidade_id ? ' · ' + nomeUnidade(c.unidade_id) : '';
      return '<div class="listrow"><div class="doticon">✉</div><div><div class="rowtitle">' + esc(c.email) + '</div><div class="rowmeta">' + esc(c.papel) + un + '</div></div>' +
        '<div class="rowright"><span class="pill ' + (aceito ? 'green' : pend ? 'amber' : '') + '">' + (aceito ? 'Aceito' : pend ? 'Pendente · até ' + fmtData(c.expira_em) : 'Expirado/cancelado') + '</span>' +
        '<div>' + (aceito ? '' : '<button class="linkbtn" data-cv-reenviar="' + esc(c.id) + '">Reenviar</button>') + (pend ? ' · <button class="linkbtn" data-cv-cancel="' + esc(c.id) + '">Cancelar</button>' : '') + '</div></div></div>';
    }).join('') || '<div class="empty">Nenhum convite criado ainda.</div>';
    return head('Convites', 'Convide moradores e conselheiros. Cada convite vale para um único e-mail.') + cardNovo +
      '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>Novo convite</h2></div><form id="cv-f" class="formgrid">' +
      '<label class="full">E-mail da pessoa<input class="field" type="email" id="cv-email" required></label>' +
      '<label>Perfil<select class="field" id="cv-papel"><option value="morador">Morador</option><option value="conselho">Conselho</option></select></label>' +
      '<label>Unidade<select class="field" id="cv-un"><option value="">— sem unidade —</option>' + APP.unidades.map(u => '<option value="' + esc(u.id) + '">Unidade ' + esc(u.identificacao) + '</option>').join('') + '</select></label>' +
      '<label>Validade<select class="field" id="cv-dias"><option value="3">3 dias</option><option value="7" selected>7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select></label>' +
      '<p id="cv-erro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="cv-ok">Gerar convite</button></div></form></div>' +
      acessosHtml() +
      '<div class="card"><div class="cardhead"><h2>Convites enviados</h2>' + (APP.convitesOk && APP.convites.some(c => c.aceito_em || new Date(c.expira_em) <= new Date()) ? '<button class="linkbtn" id="cv-limpar">🧹 Limpar histórico</button>' : '') + '</div><div class="list">' + lista + '</div>' +
      (APP.convitesOk && APP.convites.length ? '<p class="smallnote" style="margin:8px 0 0">Limpar histórico apaga os convites já usados, cancelados ou vencidos. Os pendentes continuam valendo e o acesso de quem já entrou não muda.</p>' : '') + '</div>';
  }
  /* ---------------- V1.28: quem tem acesso (síndico) ---------------- */
  async function carregarAcessos() {
    APP.acessosCarregando = true; APP.acessosErro = '';
    const r = await APP.sb.rpc('acessos_condominio', {});
    APP.acessosCarregando = false; APP.acessosOk = true;
    if (r.error) { APP.acessosErro = msgErro(r.error); APP.acessos = []; } else APP.acessos = r.data || [];
    if (page === 'convites') render();
  }
  function acessosHtml() {
    if (!APP.acessosOk && !APP.acessosCarregando) carregarAcessos();
    const nomePapel = p => p === 'sindico' ? 'Síndico' : p === 'conselho' ? 'Conselho' : 'Morador';
    let corpo;
    if (!APP.acessosOk) corpo = '<div class="empty">Carregando…</div>';
    else if (APP.acessosErro) corpo = '<div class="empty">' + esc(APP.acessosErro) + '</div>';
    else {
      const at = APP.acessos.filter(a => a.ativo), sa = APP.acessos.filter(a => !a.ativo);
      const linha = a => '<div class="listrow"><div class="doticon">' + (a.ativo ? '☺' : '⊘') + '</div><div style="flex:1;min-width:0"><div class="rowtitle">' + esc(a.nome) + (a.user_id === APP.uid ? ' (você)' : '') + '</div>' +
        '<div class="rowmeta">' + esc(a.email) + '</div><div class="rowmeta">' + nomePapel(a.papel) + (a.unidades ? ' · Unidade ' + esc(a.unidades) : '') +
        (a.ativo ? (a.ultimo_acesso ? ' · último acesso ' + fmtData(a.ultimo_acesso) : ' · ainda não entrou') : ' · acesso tirado') + '</div></div>' +
        '<div class="rowright">' + (a.papel === 'sindico' || a.user_id === APP.uid ? '' : a.ativo
          ? '<button class="linkbtn" data-ac-editar="' + esc(a.user_id) + '">Trocar unidade/perfil</button><br><button class="linkbtn" style="color:var(--red)" data-ac-remover="' + esc(a.user_id) + '">Tirar acesso</button>'
          : '<button class="linkbtn" data-ac-convidar="' + esc(a.user_id) + '">Convidar de novo</button>') + '</div></div>';
      corpo = (at.length ? at.map(linha).join('') : '<div class="empty">Ninguém ainda.</div>') +
        (sa.length ? '<p style="margin:12px 0 4px"><button class="linkbtn" id="ac-versaiu">' + (APP.verSaiu ? 'Esconder quem saiu' : 'Ver quem saiu (' + sa.length + ')') + '</button></p>' + (APP.verSaiu ? sa.map(linha).join('') : '') : '');
    }
    const n = APP.acessosOk ? APP.acessos.filter(a => a.ativo).length : '';
    return '<div class="card" style="margin-bottom:18px"><div class="cardhead"><h2>Quem tem acesso</h2>' + (n !== '' ? '<span class="pill">' + n + '</span>' : '') + '</div>' +
      (APP.acessoAviso ? '<p style="margin:0 0 8px">✔ ' + esc(APP.acessoAviso) + '</p>' : '') + '<div class="list">' + corpo + '</div><p id="ac-erro" class="agerro" role="alert"></p></div>';
  }
  function formAcesso(a) {
    const g = document.createElement('div'); g.className = 'modal'; g.id = 'acmodal';
    g.innerHTML = '<div class="card modalcard"><div class="cardhead"><h2>Trocar unidade ou perfil</h2><button class="linkbtn" id="ac-x">Fechar ×</button></div>' +
      '<p class="rowmeta" style="margin:0 0 10px">' + esc(a.nome) + ' · ' + esc(a.email) + '</p><form id="ac-f" class="formgrid">' +
      '<label>Perfil<select class="field" id="ac-papel"><option value="morador"' + (a.papel === 'morador' ? ' selected' : '') + '>Morador</option><option value="conselho"' + (a.papel === 'conselho' ? ' selected' : '') + '>Conselho</option></select></label>' +
      '<label>Unidade<select class="field" id="ac-un"><option value="">— sem unidade —</option>' + APP.unidades.map(u => '<option value="' + esc(u.id) + '"' + ((a.unidade_ids || [])[0] === u.id ? ' selected' : '') + '>Unidade ' + esc(u.identificacao) + '</option>').join('') + '</select></label>' +
      '<p id="ac-ferro" class="agerro full" role="alert"></p><div class="full"><button class="btn" id="ac-ok">Salvar</button></div></form></div>';
    document.body.appendChild(g);
    const fecha = () => g.remove();
    $('ac-x').onclick = fecha;
    $('ac-f').onsubmit = async ev => {
      ev.preventDefault();
      const papel = $('ac-papel').value, un = $('ac-un').value || null;
      if (papel === 'morador' && !un) { $('ac-ferro').textContent = 'Escolha a unidade do morador.'; return; }
      await ocupado($('ac-ok'), async () => {
        const r = await APP.sb.rpc('alterar_acesso', { p_user_id: a.user_id, p_papel: papel, p_unidade_id: un });
        if (r.error) { $('ac-ferro').textContent = msgErro(r.error); return; }
        fecha(); APP.acessoAviso = 'Acesso de ' + a.nome + ' atualizado.'; APP.acessosOk = false; render();
      });
    };
  }
  async function gerarConvite(email, papel, un, dias) {
    const r = await APP.sb.rpc('criar_convite', { p_email: email, p_papel: papel, p_unidade_id: un, p_validade_dias: dias });
    if (r.error) return r.error;
    APP.ultimoConvite = { email: email.toLowerCase(), token: r.data, expira: new Date(Date.now() + dias * 864e5).toISOString() };
    APP.convitesOk = false; render(); try { window.scrollTo(0, 0); } catch (e) { /* ok */ }
    return null;
  }
  function bindConvites() {
    const f = $('cv-f');
    if (f) f.onsubmit = async ev => {
      ev.preventDefault();
      const erro = m => { $('cv-erro').textContent = m; };
      const email = $('cv-email').value.trim(), papel = $('cv-papel').value, un = $('cv-un').value || null, dias = parseInt($('cv-dias').value, 10);
      if (papel === 'morador' && !un) return erro('Escolha a unidade do morador.');
      await ocupado($('cv-ok'), async () => {
        const e = await gerarConvite(email, papel, un, dias);
        if (e) return erro(msgErro(e));
      });
    };
    document.querySelectorAll('[data-cv-reenviar]').forEach(b => b.onclick = () => ocupado(b, async () => {
      const c = APP.convites.find(x => x.id === b.dataset.cvReenviar); if (!c) return;
      const e = await gerarConvite(c.email, c.papel, c.unidade_id, 7);
      if (e) alert(msgErro(e));
    }));
    const vs = $('ac-versaiu'); if (vs) vs.onclick = () => { APP.verSaiu = !APP.verSaiu; render(); };
    const acha = id => (APP.acessos || []).find(a => a.user_id === id);
    document.querySelectorAll('[data-ac-editar]').forEach(b => b.onclick = () => formAcesso(acha(b.dataset.acEditar)));
    document.querySelectorAll('[data-ac-remover]').forEach(b => b.onclick = async () => {
      const a = acha(b.dataset.acRemover);
      if (!confirm('Tirar o acesso de ' + a.nome + ' (' + a.email + ')? A pessoa deixa de entrar no app na hora. Para voltar, envie um convite novo.')) return;
      await ocupado(b, async () => {
        const r = await APP.sb.rpc('remover_acesso', { p_user_id: a.user_id });
        if (r.error) { $('ac-erro').textContent = msgErro(r.error); return; }
        APP.acessoAviso = 'Acesso de ' + a.nome + ' tirado.'; APP.acessosOk = false; APP.convitesOk = false; render();
      });
    });
    document.querySelectorAll('[data-ac-convidar]').forEach(b => b.onclick = () => {
      const a = acha(b.dataset.acConvidar);
      $('cv-email').value = a.email; $('cv-papel').value = a.papel === 'conselho' ? 'conselho' : 'morador';
      if ($('cv-email').scrollIntoView) $('cv-email').scrollIntoView({ block: 'center' }); $('cv-un').focus();
    });
    const cp = $('cv-copiar');
    if (cp) cp.onclick = async () => {
      const t = $('cv-texto'); t.select();
      try { await navigator.clipboard.writeText(t.value); cp.textContent = 'Copiado ✓'; } catch (_) { document.execCommand && document.execCommand('copy'); cp.textContent = 'Copiado ✓'; }
    };
    const lp = $('cv-limpar'); if (lp) lp.onclick = async () => {
      const n = APP.convites.filter(c => c.aceito_em || new Date(c.expira_em) <= new Date()).length;
      if (!confirm('Apagar ' + n + ' convite' + (n === 1 ? '' : 's') + ' do histórico (já usados, cancelados ou vencidos)?\n\nOs convites pendentes continuam valendo e o acesso de quem já entrou não muda. Esta ação não pode ser desfeita.')) return;
      await ocupado(lp, async () => {
        const r = await APP.sb.rpc('limpar_convites', {});
        if (r.error) return alert(msgErro(r.error));
        APP.convitesOk = false; render();
      });
    };
    document.querySelectorAll('[data-cv-cancel]').forEach(b => b.onclick = async () => {
      if (!confirm('Cancelar este convite?')) return;
      await ocupado(b, async () => {
        const r = await APP.sb.rpc('cancelar_convite', { p_convite_id: b.dataset.cvCancel });
        if (r.error) return alert(msgErro(r.error));
        APP.convitesOk = false; render();
      });
    });
  }

  window.vagaPage = vagaPage; window.convitesPage = convitesPage;

  /* ---------------- V1.20: demonstrativo pelo link enviado ao morador (?c=TOKEN), sem login ---------------- */
  const tokenLink = (() => { try { const t = new URLSearchParams(location.search).get('c'); return t && /^[A-Za-z0-9_-]{24,80}$/.test(t) ? t : null; } catch (e) { return null; } })();
  async function telaLink(tok) {
    gate('<h1>Edifício Valença</h1><p class="agsub">Carregando a sua cobrança…</p>');
    const brl = c => (Number(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const NOMES = { cota_condominial: 'Taxa condominial', fundo_obras: 'Fundo de obras', agua: 'Água', gas: 'Gás', parcelada: 'Parcela', compensacao: 'Compensação', desconto: 'Desconto', multa: 'Multa', juros: 'Juros' };
    const r = await APP.sb.rpc('demonstrativo_publico', { p_token: tok });
    const entrar = '<div class="aglinks"><button class="linkbtn" id="ag-app">Entrar no aplicativo</button></div>';
    const ligaEntrar = () => { const e = $('ag-app'); if (e) e.onclick = () => { location.href = location.pathname; }; };
    if (r.error || !r.data) {
      gate('<h1>Link inválido ou expirado</h1><p>Este link de cobrança não vale mais. Peça um novo ao síndico.</p>' + entrar); ligaEntrar(); return;
    }
    const d = r.data, comp = String(d.competencia), mes = MES[Number(comp.slice(5, 7)) - 1] + ' de ' + comp.slice(0, 4);
    const venc = fmtData(d.vencimento), atrasada = !d.pago && String(d.vencimento).slice(0, 10) < hojeBR();
    gate('<h1>' + esc(d.condominio) + '</h1><p class="agsub">Unidade <b>' + esc(d.unidade) + '</b> · cobrança de ' + esc(mes) + '</p>' +
      '<p style="font-size:26px;margin:6px 0"><b>' + brl(d.valor_centavos) + '</b></p><p style="margin:0 0 10px">Vencimento ' + esc(venc) + ' · ' +
      (d.pago ? '<span class="pill green">Paga</span>' : atrasada ? '<span class="pill red">Em atraso</span>' : '<span class="pill amber">Em aberto</span>') + '</p>' +
      '<div style="font-size:14px;margin-bottom:12px">' + (d.itens || []).map(i => '<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #e5e5e5"><span>' + esc(i.descricao && !NOMES[i.tipo] ? i.descricao : (i.descricao || NOMES[i.tipo] || i.tipo)) + '</span><span style="white-space:nowrap">' + brl(i.valor_centavos) + '</span></div>').join('') + '</div>' +
      (!d.pago && d.linha_digitavel ? '<p class="agsub" style="margin:0 0 4px">Linha digitável</p><p style="font-family:monospace;word-break:break-all;margin:0 0 8px">' + esc(d.linha_digitavel) + '</p><button class="btn secondary" style="width:100%" id="ag-copiar">Copiar linha digitável</button> ' : '') +
      (!d.pago && d.boleto_url ? '<a class="btn" style="text-decoration:none;display:block;text-align:center;margin-top:8px" id="ag-boleto" target="_blank" rel="noopener" href="' + esc(d.boleto_url) + '">Abrir o boleto</a>' : '') +
      (!d.pago && !d.linha_digitavel && !d.boleto_url ? '<p class="agsub">O boleto ainda não foi anexado. Fale com o síndico.</p>' : '') +
      '<div id="ag-prest"></div><p id="ag-erro" class="agerro" role="alert"></p>' + entrar);
    ligaEntrar();
    // V1.30: prestação de contas do mês anterior, junto com o boleto
    APP.sb.rpc('prestacao_do_boleto', { p_token: tok }).then(p => {
      const box = $('ag-prest'), x = p && p.data; if (!box || !x || !x.url) return;
      const cm = String(x.competencia); box.innerHTML = '<a class="btn secondary" style="text-decoration:none;display:block;text-align:center;margin-top:8px" id="ag-prestacao" target="_blank" rel="noopener" href="' + esc(x.url) + '">📊 Prestação de contas de ' + esc(MES[Number(cm.slice(5, 7)) - 1] + ' de ' + cm.slice(0, 4)) + '</a>';
    }, () => {});
    const cp = $('ag-copiar'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(d.linha_digitavel); cp.textContent = 'Copiada ✓'; } catch (e) { prompt('Copie a linha digitável:', d.linha_digitavel); } };
  }

  /* ---------------- V1.24: aviso pelo link enviado no grupo (?a=TOKEN), sem login ---------------- */
  const tokenAviso = (() => { try { const t = new URLSearchParams(location.search).get('a'); return t && /^[A-Za-z0-9_-]{24,80}$/.test(t) ? t : null; } catch (e) { return null; } })();
  async function telaAviso(tok) {
    gate('<h1>Edifício Valença</h1><p class="agsub">Carregando o aviso…</p>');
    const r = await APP.sb.rpc('aviso_publico', { p_token: tok });
    const entrar = '<div class="aglinks"><button class="linkbtn" id="ag-app">Entrar no aplicativo</button></div>';
    const ligaEntrar = () => { const e = $('ag-app'); if (e) e.onclick = () => { location.href = location.pathname; }; };
    if (r.error || !r.data) { gate('<h1>Aviso encerrado</h1><p>Este aviso não está mais disponível.</p>' + entrar); ligaEntrar(); return; }
    const d = r.data, dt = x => x ? new Date(x).toLocaleDateString('pt-BR') : '';
    gate('<p class="agsub" style="margin:0 0 4px">📢 Aviso · ' + esc(d.condominio) + '</p><h1 style="margin-top:0">' + esc(d.titulo) + '</h1>' +
      '<p class="agsub" style="margin:0 0 12px">Publicado em ' + esc(dt(d.publicado_em)) + (d.valido_ate ? ' · válido até ' + esc(String(d.valido_ate).slice(0, 10).split('-').reverse().join('/')) : '') + '</p>' +
      '<div style="white-space:pre-wrap;text-align:left;font-size:15px;line-height:1.5;margin:0 0 14px">' + esc(d.conteudo) + '</div>' +
      (d.anexo_url ? '<a class="btn" style="text-decoration:none;display:block;text-align:center" target="_blank" rel="noopener" href="' + esc(d.anexo_url) + '">📎 Abrir anexo' + (d.anexo_nome ? ': ' + esc(d.anexo_nome) : '') + '</a>' : '') + entrar);
    ligaEntrar();
  }

  /* ---------------- V1.25: documento pelo link enviado no WhatsApp (?d=TOKEN), sem login ---------------- */
  const tokenDoc = (() => { try { const t = new URLSearchParams(location.search).get('d'); return t && /^[A-Za-z0-9_-]{24,80}$/.test(t) ? t : null; } catch (e) { return null; } })();
  async function telaDocumento(tok) {
    gate('<h1>Edifício Valença</h1><p class="agsub">Carregando o documento…</p>');
    const r = await APP.sb.rpc('documento_publico', { p_token: tok });
    const entrar = '<div class="aglinks"><button class="linkbtn" id="ag-app">Entrar no aplicativo</button></div>';
    const ligaEntrar = () => { const e = $('ag-app'); if (e) e.onclick = () => { location.href = location.pathname; }; };
    if (r.error || !r.data) { gate('<h1>Documento indisponível</h1><p>Este link não vale mais. Peça um novo ao síndico.</p>' + entrar); ligaEntrar(); return; }
    const d = r.data;
    gate('<p class="agsub" style="margin:0 0 4px">📄 ' + esc(d.categoria) + ' · ' + esc(d.condominio) + '</p><h1 style="margin-top:0">' + esc(d.titulo) + '</h1>' +
      (d.descricao ? '<p style="margin:0 0 10px">' + esc(d.descricao) + '</p>' : '') +
      '<p class="agsub" style="margin:0 0 14px">' + esc(d.nome_arquivo) + (d.atualizado_em ? ' · atualizado em ' + esc(new Date(d.atualizado_em).toLocaleDateString('pt-BR')) : '') + '</p>' +
      '<a class="btn" style="text-decoration:none;display:block;text-align:center" target="_blank" rel="noopener" href="' + esc(d.url) + '">Abrir documento</a>' + entrar);
    ligaEntrar();
  }

  /* ---------------- V1.30: prestação de contas pelo link (?p=TOKEN), sem login ---------------- */
  const tokenPrest = (() => { try { const t = new URLSearchParams(location.search).get('p'); return t && /^[A-Za-z0-9_-]{24,80}$/.test(t) ? t : null; } catch (e) { return null; } })();
  async function telaPrestacao(tok) {
    gate('<h1>Edifício Valença</h1><p class="agsub">Carregando a prestação de contas…</p>');
    const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const r = await APP.sb.rpc('prestacao_publica', { p_token: tok });
    const entrar = '<div class="aglinks"><button class="linkbtn" id="ag-app">Entrar no aplicativo</button></div>';
    const ligaEntrar = () => { const e = $('ag-app'); if (e) e.onclick = () => { location.href = location.pathname; }; };
    if (r.error || !r.data) { gate('<h1>Prestação de contas indisponível</h1><p>Este link não vale mais. Veja no aplicativo ou peça ao síndico.</p>' + entrar); ligaEntrar(); return; }
    const d = r.data, cm = String(d.competencia);
    gate('<p class="agsub" style="margin:0 0 4px">📊 ' + esc(d.condominio) + '</p><h1 style="margin-top:0">Prestação de contas de ' + esc(MES[Number(cm.slice(5, 7)) - 1] + ' de ' + cm.slice(0, 4)) + '</h1>' +
      '<p class="agsub" style="margin:0 0 14px">Publicada em ' + esc(new Date(d.publicada_em).toLocaleDateString('pt-BR')) + '</p>' +
      '<a class="btn" style="text-decoration:none;display:block;text-align:center" id="ag-prestacao" target="_blank" rel="noopener" href="' + esc(d.url) + '">Abrir a prestação de contas (PDF)</a>' + entrar);
    ligaEntrar();
  }

  /* ---------------- start ---------------- */
  APP.sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });
  APP.sb.auth.onAuthStateChange(ev => {
    if (ev === 'PASSWORD_RECOVERY') { APP.recuperando = true; setTimeout(telaNovaSenha, 0); }
    else if (ev === 'SIGNED_OUT' && APP.on) setTimeout(() => APP.recarregar(), 0);
    else if (ev === 'SIGNED_IN' && !APP.on && !APP.recuperando && !tokenLink && !tokenAviso && !tokenDoc && !tokenPrest) setTimeout(boot, 0);
  });
  if (tokenLink) telaLink(tokenLink).catch(e => telaMsg('Não foi possível carregar', msgErro(e), [['Tentar de novo', () => location.reload()]]));
  else if (tokenAviso) telaAviso(tokenAviso).catch(e => telaMsg('Não foi possível carregar', msgErro(e), [['Tentar de novo', () => location.reload()]]));
  else if (tokenDoc) telaDocumento(tokenDoc).catch(e => telaMsg('Não foi possível carregar', msgErro(e), [['Tentar de novo', () => location.reload()]]));
  else if (tokenPrest) telaPrestacao(tokenPrest).catch(e => telaMsg('Não foi possível carregar', msgErro(e), [['Tentar de novo', () => location.reload()]]));
  else boot();
})();
