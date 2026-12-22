// O Exame de Admissão como Atividade: a tela das três fases (vassoura, tiro ao alvo e parede rúnica).
// Aqui só se DESENHA e se manda o que a pessoa escolheu; quem marca o tempo, confere e conta os pontos é o servidor (src/exame/atividade.js).
// A página pergunta o estado ao servidor toda hora e usa o relógio do servidor (corrigido por `offset`) para animar sem depender da internet.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const FONT = "'Pirata One', Georgia, serif", BODY = "'Alegreya Sans', sans-serif";
  const COLORS = ['#3b8fe0', '#e0453b', '#3fb950', '#e3b341', '#a371f7', '#f778ba', '#39c5cf', '#ff9248'];
  const LEANS = { e: { nome: 'esquerda', emoji: '⬅️' }, f: { nome: 'firme', emoji: '⏺️' }, d: { nome: 'direita', emoji: '➡️' } };
  const POWERS = { 1: 'mínima', 2: 'fraca', 3: 'média', 4: 'forte', 5: 'máxima' };
  const STRENGTHS = { 1: 'uma brisa', 2: 'um vento fraco', 3: 'uma rajada', 4: 'um vento forte', 5: 'um vendaval' };
  const FASES = { vassoura: '1ª fase · A Vassoura', tiro: '2ª fase · O Tiro ao Alvo', parede: '3ª fase · A Parede Rúnica' };

  // criador de elementos (os textos entram como texto puro: nomes de jogadores nunca viram HTML)
  function el(tag, cls, text, kids = []) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    for (const k of kids) if (k) e.append(k);
    return e;
  }
  const emojiHex = s => [...String(s)].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');

  window.iniciarExame = function ({ api, API, sdk }) {
    const root = $('exame');
    root.classList.remove('escondida');
    root.replaceChildren();
    const topo = el('header'); topo.id = 'ex-topo';
    const titulo = el('div'); titulo.id = 'ex-titulo';
    const tempo = el('div'); tempo.id = 'ex-tempo';
    const barra = el('div'); barra.id = 'ex-barra';
    const seg = el('span'); seg.id = 'ex-seg';
    tempo.append(barra, seg);
    const pts = el('div'); pts.id = 'ex-pts';
    topo.append(titulo, tempo, pts);
    const main = el('main'); main.id = 'ex-main';
    const cena = el('canvas'); cena.id = 'ex-cena';
    const parede = el('div', 'escondida'); parede.id = 'ex-parede';
    const placar = el('aside'); placar.id = 'ex-placar';
    const tela = el('div', 'ex-tela escondida');
    const caixa = el('div', 'ex-caixa');
    tela.append(caixa);
    main.append(cena, parede, placar, tela);
    const ctrl = el('footer'); ctrl.id = 'ex-ctrl';
    root.append(topo, main, ctrl);
    const ctx = cena.getContext('2d');

    // ---------- som ----------
    let ac = null;
    const audio = () => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { /* sem som */ } };
    function tom(freq, dur, type = 'sine', vol = 0.07, slide = 0) {
      if (!ac) return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
    }
    const somOk = () => { tom(660, 0.1, 'sine', 0.07); setTimeout(() => tom(990, 0.14, 'sine', 0.06), 60); };
    const somClique = () => tom(520, 0.05, 'triangle', 0.05);
    const somTiro = () => { tom(180, 0.25, 'sawtooth', 0.1, -120); tom(90, 0.3, 'square', 0.06, -50); };
    const somBate = () => { tom(110, 0.3, 'square', 0.09, -60); tom(70, 0.35, 'sawtooth', 0.06, -30); };
    const somVento = () => tom(300, 0.4, 'triangle', 0.05, 200);
    addEventListener('pointerdown', audio);

    // ---------- relógio do servidor ----------
    let offset = 0, bestRtt = Infinity;
    const srv = () => Date.now() + offset;
    function sync(view, sentAt) {
      const rtt = Date.now() - sentAt;
      if (rtt <= bestRtt * 1.3 + 15) { offset = view.now - (sentAt + rtt / 2); bestRtt = Math.min(rtt, bestRtt * 1.05 + 1); }
    }

    // ---------- o jogo ----------
    let V = null, key = '', stageStart = 0, stageDur = 1, fatal = null;
    const avatars = new Map();
    const avatarUrl = id => `${API}/exame/avatar/${id}`;
    function avatar(id) {
      if (!avatars.has(id)) { const im = new Image(); im.src = avatarUrl(id); avatars.set(id, im); }
      const im = avatars.get(id);
      return im.complete && im.naturalWidth ? im : null;
    }
    let order = [];            // a ordem fixa dos candidatos na cena (por nome), para a vassoura não pular de lugar
    const anim = new Map();    // id -> { alt, tilt }
    const popups = new Map();  // id -> { text, color, born }
    const streaks = [];
    let flipAt = 0, flipped = false, tiroLocal = null, tiroKey = '';
    let w = 0, h = 0, dpr = 1;
    let arena = null; { const im = new Image(); im.src = '/exame-img/arena.jpg'; im.onload = () => { arena = im; }; }
    const blocoImg = {};
    for (const n of ['bloco', 'bloco-armadura', 'bloco-fraco']) { const im = new Image(); im.src = `/exame-img/parede/${n}.png`; blocoImg[n] = im; }

    function resize() {
      dpr = Math.min(2, devicePixelRatio || 1);
      const r = main.getBoundingClientRect();
      w = Math.max(100, r.width); h = Math.max(100, r.height);
      cena.width = Math.round(w * dpr); cena.height = Math.round(h * dpr);
    }
    new ResizeObserver(resize).observe(main);
    resize();

    async function post(body) {
      try { setView(await api('/exame/acao', { method: 'POST', body: JSON.stringify(body) })); return true; }
      catch (e) { aviso(e.message); return false; }
    }
    let avisoTxt = '', avisoAte = 0;
    const aviso = t => { avisoTxt = t; avisoAte = Date.now() + 3000; const a = $('ex-aviso'); if (a) a.textContent = t; };

    // ---------- janelas ----------
    function fichas(lista) {
      const box = el('div', 'ex-fichas');
      for (const j of lista) box.append(el('div', `ex-ficha${j.presente ? ' aqui' : ''}`, undefined, [el('span', 'ponto'), (() => { const i = el('img'); i.src = avatarUrl(j.id); i.alt = ''; return i; })(), el('span', '', j.name)]));
      return box;
    }
    function tabela(lista, detalhe) {
      const t = el('table', 'ex-tab'), tb = el('tbody');
      lista.forEach((j, i) => {
        const tr = el('tr', j.id === V.eu ? 'eu' : '');
        tr.append(el('td', '', `${i + 1}º`), el('td', '', j.name), el('td', 'n', `${j.score ?? j.total} pts`));
        tb.append(tr);
        if (detalhe && j.id === V.eu) { const d = el('tr', 'eu'); d.append(el('td'), el('td', 'parcial', `vassoura ${j.vassoura} · tiro ${j.tiro} · parede ${j.parede}`), el('td')); tb.append(d); }
      });
      t.append(tb); return t;
    }
    const EXPLICA = {
      vassoura: [
        'São **8 rajadas**. Em cada uma, escolha **duas coisas** e aperte **Confirmar** antes que o tempo acabe:',
        '🧭 **Inclinação:** incline a vassoura **contra** o vento (ele sopra da esquerda? incline para a esquerda). Às vezes o vento **vira no meio da rajada**: vale o lado final.',
        '🔮 **Mana:** quanto mais forte o vento, mais mana a vassoura pede, mas o **ar** pesado ou leve também conta. Mana a menos afunda, a mais faz tremer. A mana é a sua mana máxima e **não dá para gastar muito em toda rajada**.',
        'Todo mundo **começa no chão**: acertando, a vassoura decola. Quem cai perde pontos.',
      ],
      tiro: [
        'Vão aparecer **5 alvos**, um de cada vez. A **mira dourada fica parada no meio** e o alvo cruza a tela passando por ela.',
        '🎯 Aperte **DISPARAR** (ou a barra de espaço, ou toque na tela) **no instante em que o alvo encaixar na mira**. É **um disparo por alvo**. Quanto mais perto do centro, mais pontos (até **40**).',
        '⚡ A cada alvo ele fica **mais rápido** e a pontaria exigida, mais apertada. Dica: ele passa sempre no mesmo ritmo, dá para pegar o compasso.',
      ],
      parede: [
        'Cada candidato tem a **própria parede** de 15 blocos e **5 rodadas** para derrubar o máximo dela. Em cada rodada você escolhe **uma magia do seu grimório** (ou respira para recuperar mana).',
        '⭐ O bloco que brilha é o **ponto fraco**: quebrou, a parede racha e leva mais dano. 🛡️ Blocos com **armadura rúnica** levam metade do dano, a não ser que a magia fure o bloqueio.',
        'Depois de escolher um **golpe**, **clique no bloco** que quer atacar (sem escolher, vai no ponto fraco). Magias de área derrubam também os blocos em volta.',
        'A parede **se regenera** um pouco a cada rodada, e cada magia gasta mana. Invocações batem sozinhas; Maldição racha depois; Restrição trava a regeneração.',
      ],
    };
    const md = s => { const f = document.createDocumentFragment(); s.split(/\*\*(.+?)\*\*/g).forEach((p, i) => f.append(i % 2 ? el('b', '', p) : document.createTextNode(p))); return f; };

    let janelaKey = '';
    function janela() {
      const ph = V.ph;
      let conteudo = null;
      if (V.cancelado) conteudo = [el('h2', '', 'Exame cancelado'), el('p', '', 'A staff encerrou o exame. Você pode fechar esta janela.'), botaoFechar()];
      else if (V.fase === 'fim') {
        conteudo = [el('h2', '', 'Fim das três fases!'), tabela(V.ranking.map(r => ({ ...r })), true),
          el('p', 'ex-pequeno', 'Agora o **x1** acontece no canal do Discord. Você pode fechar esta janela.'.replace(/\*\*/g, '')), botaoFechar()];
      } else if (ph?.stage === 'lobby') {
        const falta = ph.comeca ? Math.max(0, Math.ceil((ph.comeca - srv()) / 1000)) : null;
        conteudo = [el('h2', '', 'Exame de Admissão'), el('p', '', 'Aguardando os candidatos entrarem…'), fichas(V.jogadores),
          el('p', 'ex-pequeno', falta !== null ? `Todos chegaram! Começando em ${falta}s…` : 'O exame começa quando todos estiverem aqui.')];
      } else if (ph?.stage === 'intro') {
        const regras = el('ul', 'regras'); for (const r of EXPLICA[ph.kind]) regras.append(el('li', '', undefined, [md(r)]));
        const b = el('button', 'ex-btn ouro', ph.euPronto ? 'Pronto! Aguardando os outros…' : 'Entendi'); b.disabled = ph.euPronto;
        b.onclick = () => { b.disabled = true; post({ acao: 'pronto' }); };
        const falta = Math.max(0, Math.ceil((ph.until - srv()) / 1000));
        conteudo = [el('h2', '', FASES[ph.kind]), regras, b, el('p', 'ex-pequeno', `${ph.prontos}/${ph.total} prontos · começa em ${falta}s`)];
      } else if (ph?.stage === 'fimfase') {
        const falta = Math.max(0, Math.ceil((ph.until - srv()) / 1000));
        conteudo = [el('h2', '', `Fim da ${FASES[ph.kind].split(' · ')[0]}`), tabela(V.jogadores, true), el('p', 'ex-pequeno', `Próxima fase em ${falta}s…`)];
      }
      const k = conteudo ? `${V.cancelado}|${V.fase}|${ph?.stage}|${ph?.kind}|${ph?.prontos}|${ph?.euPronto}|${V.jogadores.map(j => `${j.presente}${j.score}`).join()}|${ph?.comeca ? Math.ceil((ph.comeca - srv()) / 1000) : ''}|${ph?.stage === 'intro' || ph?.stage === 'fimfase' ? Math.ceil((ph.until - srv()) / 1000) : ''}` : '';
      if (k === janelaKey) return;
      janelaKey = k;
      if (!conteudo) { tela.classList.add('escondida'); return; }
      caixa.replaceChildren(...conteudo); tela.classList.remove('escondida');
    }
    function botaoFechar() {
      const b = el('button', 'ex-btn ouro', 'Fechar');
      b.onclick = () => { if (sdk) sdk.commands.close({ code: 1000, message: 'Exame' }).catch(() => {}); else location.reload(); };
      return b;
    }

    // ---------- estado novo ----------
    function setView(v) {
      V = v;
      if (!order.length) order = [...v.jogadores].sort((a, b) => a.name.localeCompare(b.name)).map(j => j.id);
      const ph = v.ph;
      const k = `${v.fase}|${ph?.kind}|${ph?.stage}|${ph?.round ?? ph?.shot ?? ''}`;
      if (k !== key) { key = k; stageStart = srv(); stageDur = Math.max(1, (ph?.until ?? srv()) - srv()); onStage(); }
      atualizar();
    }

    function onStage() {
      const ph = V.ph;
      const naParede = ph?.kind === 'parede' && (ph.stage === 'jogo' || ph.stage === 'resultado');
      parede.classList.toggle('escondida', !naParede);
      placar.style.display = naParede ? 'none' : ''; // na parede as barras já mostram todo mundo
      ctrl.replaceChildren();
      flipped = false; flipAt = 0;
      if (ph?.kind === 'vassoura') {
        if (ph.stage === 'jogo') { montarVassoura(); somVento(); streaks.length = 0; }
        if (ph.stage === 'resultado') {
          popups.clear();
          for (const [id, r] of Object.entries(ph.resultado.por)) popups.set(id, { text: `${r.pontos >= 0 ? '+' : ''}${r.pontos}`, color: r.perfeita ? '#ffe27a' : r.pontos > 0 ? '#7dff8f' : '#ff7a7a', born: performance.now() });
          const eu = ph.resultado.por[V.eu];
          if (eu) { (eu.pontos > 0 ? somOk : somBate)(); }
          montarResultadoVassoura();
        }
      }
      if (ph?.kind === 'tiro') {
        if (ph.stage === 'jogo') { tiroLocal = null; montarTiro(); }
        if (ph.stage === 'resultado') { const eu = ph.resultado?.por[V.eu]; if (eu?.atirou) (eu.pts > 0 ? somOk : somBate)(); montarResultadoTiro(); }
      }
      if (ph?.kind === 'parede') {
        if (ph.stage === 'jogo') { cartasSig = ''; montarParede(); }
        if (ph.stage === 'resultado') montarResultadoParede();
      }
    }

    // pequenas atualizações a cada resposta do servidor (placar, tempo, botões)
    function atualizar() {
      const ph = V.ph;
      titulo.textContent = ph && FASES[ph.kind] ? (ph.round ? `${FASES[ph.kind].split(' · ')[1]} · ${ph.kind === 'parede' ? 'Rodada' : 'Rajada'} ${ph.round}/${ph.rounds}` : ph.shot ? `${FASES[ph.kind].split(' · ')[1]} · Alvo ${ph.shot}/${ph.shots}` : FASES[ph.kind]) : 'Exame de Admissão';
      const me = V.jogadores.find(j => j.id === V.eu);
      pts.textContent = me ? `${me.score} pts` : '';
      placarAtualizar();
      janela();
      if (ph?.kind === 'vassoura' && ph.stage === 'jogo') atualizarVassoura();
      if (ph?.kind === 'tiro' && ph.stage === 'jogo') atualizarTiro();
      if (ph?.kind === 'parede' && (ph.stage === 'jogo' || ph.stage === 'resultado')) atualizarParede();
    }

    function placarAtualizar() {
      const ph = V.ph;
      let lista = [...V.jogadores];
      if (ph?.kind === 'parede' && ph.jogadores) lista = lista.map(j => ({ ...j, ok: ph.jogadores.find(x => x.id === j.id)?.confirmou }));
      if (ph?.kind === 'vassoura' && ph.jogadores && ph.stage === 'jogo') lista = lista.map(j => ({ ...j, ok: ph.jogadores.find(x => x.id === j.id)?.confirmou }));
      if (ph?.kind === 'tiro' && ph.jogadores && ph.stage === 'jogo') lista = lista.map(j => ({ ...j, ok: ph.jogadores.find(x => x.id === j.id)?.atirou }));
      const sig = lista.map(j => `${j.id}${j.score}${j.ok}`).join();
      if (placar.dataset.sig === sig) return;
      placar.dataset.sig = sig;
      placar.replaceChildren(...lista.slice(0, 14).map(j => {
        const i = el('img'); i.src = avatarUrl(j.id); i.alt = '';
        return el('div', `ex-pl${j.id === V.eu ? ' eu' : ''}${j.ok ? ' ok' : ''}`, undefined, [i, el('span', 'nome', j.name), el('b', '', String(j.score))]);
      }));
    }

    // =====================================================================
    // 1ª fase: a vassoura
    // =====================================================================
    const sel = { lean: null, power: null };
    function montarVassoura() {
      const ph = V.ph; sel.lean = ph.eu.lean; sel.power = ph.eu.power;
      const v = ph.vento;
      const vento = v.ini === 'calmo' ? `O vento está **parado**, só sobe ${STRENGTHS[v.forca]}.`
        : v.vira ? `Vem **${STRENGTHS[v.forca]}** pela **${v.ini}**... mas ele **vira para a ${v.fim}**!`
          : `Vem **${STRENGTHS[v.forca]}** pela **${v.ini}**!`;
      const ar = ph.ar > 0 ? ' 🌫️ O ar está **pesado**.' : ph.ar < 0 ? ' 🍃 O ar está **leve**.' : '';
      const dica = el('p', 'ex-dica'); dica.append(md(vento + ar));
      const aviso1 = el('small', ''); aviso1.id = 'ex-aviso'; dica.append(document.createElement('br'), aviso1);
      const l1 = el('div', 'ex-linha'), l2 = el('div', 'ex-linha'), l3 = el('div', 'ex-linha');
      for (const [k, l] of Object.entries(LEANS)) {
        const b = el('button', 'ex-btn', `${l.emoji} ${l.nome[0].toUpperCase()}${l.nome.slice(1)}`); b.dataset.lean = k;
        b.onclick = () => { sel.lean = k; somClique(); atualizarVassoura(); post({ acao: 'vassoura', rodada: ph.round, lean: k }); };
        l1.append(b);
      }
      for (const [k, nome] of Object.entries(POWERS)) {
        const b = el('button', 'ex-btn', `🔮 ${nome[0].toUpperCase()}${nome.slice(1)} `, [el('small', '', `custa ${ph.custos[k]}`)]); b.dataset.power = k;
        b.onclick = () => { sel.power = Number(k); somClique(); atualizarVassoura(); post({ acao: 'vassoura', rodada: ph.round, power: Number(k) }); };
        l2.append(b);
      }
      const ok = el('button', 'ex-btn ouro', 'Confirmar'); ok.id = 'ex-confirma';
      ok.onclick = () => { somOk(); post({ acao: 'vassoura', rodada: ph.round, lean: sel.lean, power: sel.power, confirmar: true }); };
      l3.append(ok);
      ctrl.append(dica, l1, l2, l3);
      atualizarVassoura();
    }
    function atualizarVassoura() {
      const ph = V.ph;
      if (!ph || ph.kind !== 'vassoura' || ph.stage !== 'jogo') return;
      const lock = ph.eu.confirmou;
      for (const b of ctrl.querySelectorAll('[data-lean]')) { b.classList.toggle('sel', sel.lean === b.dataset.lean); b.disabled = lock; }
      for (const b of ctrl.querySelectorAll('[data-power]')) { b.classList.toggle('sel', String(sel.power) === b.dataset.power); b.disabled = lock; }
      const ok = $('ex-confirma');
      if (ok) { ok.disabled = lock || !sel.lean || !sel.power; ok.textContent = lock ? '🔒 Confirmado! Aguarde…' : sel.lean && sel.power ? 'Confirmar' : 'Escolha a inclinação e a mana'; }
    }
    function montarResultadoVassoura() {
      const ph = V.ph, r = ph.resultado, eu = r.por[V.eu];
      const l = r.ideal;
      const t = el('p', 'ex-dica');
      t.append(md(`Para uma vassoura comum, a mana certa era **${POWERS[l.power]}** e a inclinação, **${LEANS[l.lean].nome}**.`));
      if (eu) {
        t.append(document.createElement('br'));
        t.append(md(`Você: **${eu.pontos >= 0 ? '+' : ''}${eu.pontos} pts**${eu.notas.length ? ' · ' + eu.notas.join(', ') : ''}${eu.perfeita ? ' · ✨ rodada perfeita!' : ''}`));
      }
      ctrl.append(t);
    }

    function drawBroom(x, len, color) {
      const wood = x.createLinearGradient(0, -5, 0, 7);
      wood.addColorStop(0, '#c98b4b'); wood.addColorStop(0.5, '#8a5527'); wood.addColorStop(1, '#5c3716');
      x.fillStyle = wood; x.beginPath(); x.roundRect(-len * 0.5, -4, len * 0.78, 9, 4); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 2; x.stroke();
      const bx = len * 0.26, straw = x.createLinearGradient(bx, 0, bx + len * 0.32, 0);
      straw.addColorStop(0, '#f4d27a'); straw.addColorStop(1, '#b8822e');
      x.fillStyle = straw; x.beginPath();
      x.moveTo(bx, -5); x.quadraticCurveTo(bx + len * 0.18, -22, bx + len * 0.36, -19); x.lineTo(bx + len * 0.4, 0);
      x.lineTo(bx + len * 0.36, 21); x.quadraticCurveTo(bx + len * 0.18, 24, bx, 6); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#b3141c'; x.fillRect(bx - 3, -6, 7, 13); x.strokeRect(bx - 3, -6, 7, 13);
    }

    function cenaVassoura(now, dt) {
      const ph = V.ph, jog = ph.jogadores ?? [];
      const left = 64, right = w - (w > 760 ? 184 : 12), top = 56, ground = h - 64, bottom = ground - 10;
      const n = Math.max(1, jog.length), colW = Math.min(150, (right - left) / n);
      const x0 = left + ((right - left) - colW * n) / 2;
      // fundo: a arena do exame
      if (arena) { ctx.drawImage(arena, 0, 0, arena.width, arena.height * 0.66, 0, 0, w, ground + 10); } else { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2c2a66'); g.addColorStop(1, '#d99a7a'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
      const veil = ctx.createLinearGradient(0, 0, 0, h); veil.addColorStop(0, 'rgba(10,8,30,.25)'); veil.addColorStop(1, 'rgba(10,8,30,.35)'); ctx.fillStyle = veil; ctx.fillRect(0, 0, w, h);
      const band = ctx.createLinearGradient(0, ground - 6, 0, h); band.addColorStop(0, 'rgba(15,10,25,.3)'); band.addColorStop(0.4, 'rgba(15,10,25,.85)'); band.addColorStop(1, 'rgba(15,10,25,.95)');
      ctx.fillStyle = band; ctx.fillRect(0, ground - 6, w, h - ground + 6);
      ctx.fillStyle = 'rgba(255,215,140,.6)'; ctx.fillRect(0, ground - 6, w, 2);
      // escala de altitude
      ctx.font = `13px ${BODY}`; ctx.textAlign = 'left'; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.setLineDash([6, 9]);
      for (const a of [0, 25, 50, 75, 100]) { const y = bottom - (a / 100) * (bottom - top); ctx.beginPath(); ctx.moveTo(44, y); ctx.lineTo(w - 6, y); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(String(a), 10, y + 4); }
      ctx.setLineDash([]);

      // vento: a direção muda no meio da rajada, se ele vira
      const ve = ph.vento, t = srv() - ph.t0;
      const dir = ph.stage === 'jogo' && ve.vira && t >= ve.viraEm ? ve.fim : ve.ini;
      if (ph.stage === 'jogo' && ve.vira && t >= ve.viraEm && !flipped) { flipped = true; flipAt = now; somVento(); }
      const sign = dir === 'esquerda' ? 1 : dir === 'direita' ? -1 : 0;
      const want = dir === 'calmo' ? 0 : 6 + ve.forca * 4;
      while (streaks.length < want) streaks.push({ x: Math.random() * w, y: top + Math.random() * (bottom - top), len: 50 + Math.random() * 80, v: 0.7 + Math.random() * 0.6, a: 0.2 + Math.random() * 0.4 });
      streaks.length = Math.min(streaks.length, want);
      ctx.lineCap = 'round';
      for (const s of streaks) {
        s.x += sign * (80 + ve.forca * 90) * s.v * dt / 1000;
        if (s.x > w + 120) s.x = -120; if (s.x < -120) s.x = w + 120;
        ctx.strokeStyle = `rgba(255,255,255,${s.a})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + sign * s.len, s.y); ctx.stroke();
      }
      // faixa do vento
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.roundRect(left, 8, 250, 34, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `700 17px ${BODY}`; ctx.textAlign = 'left';
      ctx.fillText(dir === 'calmo' ? 'Vento parado' : `${sign > 0 ? '→' : '←'} vento da ${dir} · ${ve.forca}/5${ve.vira ? (dir === ve.fim ? ' · virou!' : ' · vai virar ↺') : ''}`, left + 10, 31);
      if (flipAt && now - flipAt < 1800) { ctx.globalAlpha = 1 - (now - flipAt) / 1800; ctx.font = `34px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText('↺ O VENTO VIROU!', w / 2, h / 2 - 40); ctx.fillStyle = '#ffe27a'; ctx.fillText('↺ O VENTO VIROU!', w / 2, h / 2 - 40); ctx.globalAlpha = 1; }

      const r = clamp(colW * 0.32, 13, 32), len = Math.min(colW * 0.95, 130);
      order.forEach((id, i) => {
        const p = jog.find(j => j.id === id); if (!p) return;
        const a = anim.get(id) ?? { alt: p.altitude, tilt: 0 }; anim.set(id, a);
        a.alt += (p.altitude - a.alt) * (1 - Math.exp(-dt / 320));
        const mine = id === V.eu;
        const want = mine && ph.stage === 'jogo' ? ({ e: -0.28, d: 0.28, f: 0 }[sel.lean] ?? 0) : ph.stage === 'resultado' ? ({ e: -0.28, d: 0.28, f: 0 }[ph.resultado.por[id]?.lean] ?? 0) : 0;
        a.tilt += (want - a.tilt) * (1 - Math.exp(-dt / 140));
        const cx = x0 + colW * (i + 0.5), y = bottom - (a.alt / 100) * (bottom - top) + (a.alt > 0 ? Math.sin(now / 420 + i) * 3 : 0);
        const col = COLORS[i % COLORS.length];
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 2; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(cx, y + 6); ctx.lineTo(cx, ground - 6); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(cx, y); ctx.rotate(-0.1 + a.tilt); drawBroom(ctx, len, col); ctx.restore();
        const ay = y - r - 2;
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(cx, y + 5, r * 0.9, 4, 0, 0, 7); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(cx, ay, r, 0, 7); ctx.clip();
        const im = avatar(id);
        if (im) ctx.drawImage(im, cx - r, ay - r, r * 2, r * 2); else { ctx.fillStyle = col; ctx.fillRect(cx - r, ay - r, r * 2, r * 2); }
        ctx.restore();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, ay, r, 0, 7); ctx.stroke();
        ctx.strokeStyle = mine ? '#f2c94c' : col; ctx.lineWidth = 3; ctx.stroke();
        // nome, pontos e mana
        ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = `${n > 12 ? 11 : 14}px ${BODY}`;
        const nm = p.name.length > (n > 12 ? 8 : 12) ? p.name.slice(0, n > 12 ? 7 : 11) + '…' : p.name;
        ctx.fillText(nm, cx, ground + 16);
        ctx.fillStyle = '#9fd0ff'; ctx.font = `${n > 12 ? 10 : 12}px ${BODY}`; ctx.fillText(`🔮 ${p.mana}`, cx, ground + 32);
        if (p.confirmou && ph.stage === 'jogo') { ctx.fillStyle = '#7dff8f'; ctx.fillText('✔', cx, ground + 46); }
        const sc = V.jogadores.find(j => j.id === id)?.score ?? 0, bw = 14 + String(sc).length * 9;
        ctx.fillStyle = 'rgba(10,8,25,.85)'; ctx.beginPath(); ctx.roundRect(cx - bw / 2, ay - r - 26, bw, 20, 10); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `700 14px ${BODY}`; ctx.fillText(String(sc), cx, ay - r - 11);
        const pu = popups.get(id);
        if (pu) {
          const age = (performance.now() - pu.born) / 1000;
          if (age < 4.5) { ctx.globalAlpha = clamp(1.6 - age / 3, 0, 1); ctx.font = `${mine ? 34 : 24}px ${FONT}`; ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.strokeText(pu.text, cx, ay - r - 36 - age * 14); ctx.fillStyle = pu.color; ctx.fillText(pu.text, cx, ay - r - 36 - age * 14); ctx.globalAlpha = 1; }
        }
      });
    }

    // =====================================================================
    // 2ª fase: o tiro ao alvo
    // =====================================================================
    const posAlvo = (ph, t) => ((((50 + ((t - ph.tPass) / ph.cross) * 100) % 100) + 100) % 100);
    function montarTiro() {
      const ph = V.ph;
      const dica = el('p', 'ex-dica'); dica.append(md('Aperte **DISPARAR** quando o alvo encaixar na mira. Um disparo por alvo.'));
      const aviso1 = el('small', ''); aviso1.id = 'ex-aviso'; dica.append(document.createElement('br'), aviso1);
      const b = el('button', 'ex-btn fogo', '🎯 DISPARAR!'); b.id = 'ex-fogo';
      b.onclick = disparar;
      ctrl.append(dica, b);
      void ph;
    }
    function atualizarTiro() { const b = $('ex-fogo'); if (b) { const f = V.ph.eu.atirou || !!tiroLocal; b.disabled = f; b.textContent = f ? '✔ Disparo feito' : '🎯 DISPARAR!'; } }
    function disparar() {
      const ph = V?.ph;
      if (!ph || ph.kind !== 'tiro' || ph.stage !== 'jogo' || ph.eu.atirou || tiroLocal) return;
      const at = srv();
      if (at < ph.t0) { aviso('Calma, o alvo ainda não apareceu!'); return; }
      const d = Math.abs(posAlvo(ph, at) - 50);
      tiroLocal = { at, pos: posAlvo(ph, at), d, born: performance.now() };
      somTiro(); atualizarTiro();
      post({ acao: 'tiro', tiro: ph.shot, at });
    }
    cena.addEventListener('pointerdown', () => { if (V?.ph?.kind === 'tiro') disparar(); });
    addEventListener('keydown', e => { if (e.code === 'Space' && V?.ph?.kind === 'tiro') { e.preventDefault(); disparar(); } });
    function montarResultadoTiro() {
      const ph = V.ph, r = ph.resultado.por[V.eu], t = el('p', 'ex-dica');
      if (!r?.atirou) t.append(md('💨 Você **não atirou** nesse alvo: **+0**.'));
      else t.append(md(`${r.d <= ph.bull ? '🎯 **Na mosca!**' : r.pts > 0 ? '💥 Acertou perto' : '❌ Errou feio'}: **+${r.pts} pts**`));
      ctrl.append(t);
    }

    function cenaTiro(now) {
      const ph = V.ph, cy = h * 0.46, cx = w / 2, pxPct = (w - (w > 760 ? 184 : 0)) / 100, mx = (w - (w > 760 ? 184 : 0)) / 2;
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1a1245'); g.addColorStop(0.55, '#321a58'); g.addColorStop(1, '#0c0818'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(160,140,255,.08)'; ctx.lineWidth = 2; // retícula do campo de tiro
      for (let r = 80; r < Math.max(w, h); r += 70) { ctx.beginPath(); ctx.arc(mx, cy, r, 0, 7); ctx.stroke(); }
      void cx;
      const reachPx = ph.reach * pxPct, bullPx = ph.bull * pxPct;
      // trilho e faixa de pontaria (verde no meio, vermelho nas pontas)
      const zone = ctx.createLinearGradient(mx - reachPx, 0, mx + reachPx, 0);
      zone.addColorStop(0, 'rgba(255,60,60,0)'); zone.addColorStop(0.3, 'rgba(255,170,60,.18)'); zone.addColorStop(0.5, 'rgba(125,255,143,.3)'); zone.addColorStop(0.7, 'rgba(255,170,60,.18)'); zone.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = zone; ctx.fillRect(mx - reachPx, cy - 70, reachPx * 2, 140);
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
      ctx.strokeStyle = '#c9962a'; ctx.lineWidth = 2; ctx.stroke();
      // a mira, parada no meio
      const t = srv(), p = posAlvo(ph, t), d = Math.abs(p - 50);
      const noAlvo = ph.stage === 'jogo' && t >= ph.t0 && d <= ph.bull;
      ctx.strokeStyle = noAlvo ? '#7dff8f' : '#f2c94c'; ctx.lineWidth = 3;
      ctx.shadowColor = noAlvo ? '#7dff8f' : '#f2c94c'; ctx.shadowBlur = noAlvo ? 22 : 8;
      for (const rr of [bullPx + 16, bullPx + 44]) { ctx.beginPath(); ctx.arc(mx, cy, rr, 0, 7); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(mx, cy - bullPx - 70); ctx.lineTo(mx, cy - bullPx - 20); ctx.moveTo(mx, cy + bullPx + 20); ctx.lineTo(mx, cy + bullPx + 70);
      ctx.moveTo(mx - bullPx - 70, cy); ctx.lineTo(mx - bullPx - 20, cy); ctx.moveTo(mx + bullPx + 20, cy); ctx.lineTo(mx + bullPx + 70, cy); ctx.stroke();
      ctx.shadowBlur = 0;
      // contador dos disparos
      ctx.textAlign = 'left'; ctx.font = `700 16px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (let i = 0; i < ph.shots; i++) { ctx.fillStyle = i < ph.shot ? '#f2c94c' : 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.arc(24 + i * 22, 24, 7, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke(); }

      const showTarget = ph.stage === 'jogo' ? t >= ph.t0 : true;
      const rad = clamp(w * 0.034, 20, 40);
      if (ph.stage === 'jogo' && t >= ph.t0 && t <= ph.until) {
        for (let k = 6; k >= 0; k--) { // rastro
          const pk = posAlvo(ph, t - k * 38); ctx.globalAlpha = (7 - k) / 22; ctx.fillStyle = '#ff6a6a';
          ctx.beginPath(); ctx.arc(pk * pxPct, cy + Math.sin((t - k * 38) / 260) * 14, rad * (1 - k * 0.05), 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
        const tx = p * pxPct, ty = cy + Math.sin(t / 260) * 14;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
        for (const [k, c] of [[1, '#fff'], [0.72, '#d3213f'], [0.46, '#fff'], [0.2, '#d3213f']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(tx, ty, rad * k, 0, 7); ctx.fill(); if (k === 1) ctx.stroke(); }
      }
      void showTarget;
      // o buraco do disparo (o que a pessoa vê na hora; depois vale o que o servidor contou)
      const hole = ph.stage === 'resultado' ? (ph.eu.pos !== undefined ? { pos: ph.eu.pos, d: ph.eu.d } : null) : tiroLocal ? { pos: tiroLocal.pos, d: tiroLocal.d } : null;
      if (hole) {
        const hx = hole.pos * pxPct, hy = cy;
        ctx.fillStyle = '#000'; ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, 7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(hx - 18, hy); ctx.lineTo(hx + 18, hy); ctx.moveTo(hx, hy - 18); ctx.lineTo(hx, hy + 18); ctx.stroke();
      }
      ctx.textAlign = 'center';
      const big = (txt, y, col, size) => { ctx.font = `${size}px ${FONT}`; ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(txt, mx, y); ctx.fillStyle = col; ctx.fillText(txt, mx, y); };
      if (ph.stage === 'jogo' && t < ph.t0) { const n = Math.ceil((ph.t0 - t) / 1000); big('PREPARE-SE', cy - 130, '#f2c94c', 44); big(String(n), cy + 10, '#fff', 84); }
      else if (ph.stage === 'jogo' && noAlvo && !tiroLocal) big('NA MIRA!', cy - 130, '#7dff8f', 46);
      else if (ph.stage === 'jogo' && (tiroLocal || ph.eu.atirou)) big('Disparo feito!', cy + 130, '#f2c94c', 38);
      if (ph.stage === 'resultado') {
        const r = ph.resultado.por[V.eu];
        if (r?.atirou) big(r.d <= ph.bull ? `NA MOSCA! +${r.pts}` : `+${r.pts}`, cy + 130, r.pts > 0 ? '#7dff8f' : '#ff7a7a', 52);
        else big('Sem disparo: +0', cy + 130, '#ff7a7a', 44);
      }
    }

    // =====================================================================
    // 3ª fase: a parede rúnica
    // =====================================================================
    const pw = { grid: null, blocos: [], cartas: null, linhas: null, info: null, barras: null, confirma: null, msg: null };
    let cartasSig = '';
    function montarParede() {
      const ph = V.ph;
      parede.replaceChildren();
      const esq = el('div', 'pw-esq'), dir = el('div', 'pw-dir');
      pw.info = el('div', 'pw-status');
      pw.grid = el('div', 'pw-grid'); pw.blocos = [];
      for (let i = 0; i < ph.cols * ph.rows; i++) {
        const b = el('div', 'bloco', undefined, [el('div', 'dano'), el('div', 'rach')]); b.dataset.i = String(i);
        b.onclick = () => clicarBloco(i); pw.grid.append(b); pw.blocos.push(b);
      }
      pw.barras = el('div', 'pw-barras');
      esq.append(el('h3', '', 'Sua parede'), pw.info, pw.grid, pw.barras);
      pw.cartas = el('div', 'pw-cartas');
      pw.msg = el('div', 'ex-dica'); pw.msg.id = 'ex-aviso';
      pw.confirma = el('button', 'ex-btn ouro', 'Confirmar escolha'); pw.confirma.onclick = () => { somOk(); post({ acao: 'parede', rodada: V.ph.round, confirmar: true }); };
      pw.linhas = el('div', 'pw-linhas');
      pw.titulo = el('h3', '', 'Escolha a magia desta rodada');
      dir.append(pw.titulo, pw.cartas, pw.msg, pw.confirma, pw.linhas);
      parede.append(esq, dir);
      parede.scrollTop = 0;
      desenharBlocos(ph.eu.parede, null);
    }
    function blocoEstilo(b, i, p, hp, hpMax) {
      const caiu = hp <= 0, kind = i === p.fraco ? 'bloco-fraco' : p.blocos[i].blindado ? 'bloco-armadura' : 'bloco';
      b.classList.toggle('caiu', caiu);
      b.style.backgroundImage = caiu ? 'none' : `url(/exame-img/parede/${kind}.png)`;
      const dano = clamp(1 - hp / hpMax, 0, 1);
      b.firstChild.style.opacity = caiu ? 0 : String(dano * 0.5);
      b.lastChild.style.opacity = caiu ? 0 : String(dano > 0 ? Math.min(1, dano * 1.6) : 0);
    }
    function desenharBlocos(p, antes) {
      const max = V.ph.blocoVida;
      pw.blocos.forEach((b, i) => blocoEstilo(b, i, p, antes ? antes[i] : p.blocos[i].hp, max));
    }
    function clicarBloco(i) {
      const ph = V.ph, eu = ph.eu;
      if (ph.stage !== 'jogo' || eu.escolha.confirmou || eu.feito) return;
      const op = eu.opcoes.find(o => o.id === eu.escolha.id);
      if (!op || op.tipo !== 'hit' || eu.parede.blocos[i].hp <= 0) return;
      somClique(); post({ acao: 'parede', rodada: ph.round, alvo: i });
    }
    const ICONE = { hit: '💥', summon: '🐾', mana: '💧', boost: '⬆️', prep: '✨' };
    function carta(o, selecionada, travada) {
      const b = el('button', `carta${selecionada ? ' sel' : ''}`); b.disabled = travada || !o.pode;
      const ic = el('span', 'ic');
      if (o.id && o.id !== 'respirar') {
        const im = el('img'); im.src = `/img/magias/${o.id}.png`; im.alt = '';
        im.onerror = () => { ic.replaceChildren(o.emoji ? emojiImg(o.emoji) : document.createTextNode(ICONE[o.tipo] ?? '✨')); };
        ic.append(im);
      } else ic.append(emojiImg('🔮'));
      const motivo = !o.pode ? (o.recarga > 0 ? ` · recarga ${o.recarga}` : ' · sem mana') : '';
      b.append(ic, el('span', 'tx', undefined, [el('b', '', o.name), el('small', '', `${o.desc}${motivo}`)]), el('span', 'cu', `${o.custo}`));
      return b;
    }
    function emojiImg(e) {
      const im = el('img'); im.src = `/exame-icones/${emojiHex(e)}.png`; im.alt = e; im.onerror = () => im.replaceWith(document.createTextNode(e)); return im;
    }
    function atualizarParede() {
      const ph = V.ph, eu = ph.eu;
      if (!eu || !pw.grid) return;
      pw.info.textContent = `🔮 Mana ${eu.mana}/${eu.maxMana} · parede ${eu.pct}% destruída · ${eu.pontos} pts${eu.parede.rachada ? ' · 💢 rachada!' : ''}${eu.parede.travada ? ' · ⛓️ travada' : ''}`;
      if (ph.stage === 'jogo') {
        const sig = JSON.stringify([ph.round, eu.opcoes.map(o => [o.id, o.pode, o.custo, o.recarga]), eu.escolha, eu.feito]);
        if (sig !== cartasSig) {
          cartasSig = sig;
          const travada = eu.escolha.confirmou || eu.feito;
          const lista = eu.opcoes.map(o => { const c = carta(o, eu.escolha.id === o.id, travada); c.onclick = () => { somClique(); post({ acao: 'parede', rodada: ph.round, escolha: o.id }); }; return c; });
          const rc = carta({ id: 'respirar', name: 'Respirar', tipo: 'mana', custo: 0, recarga: 0, pode: true, desc: `devolve ${eu.respirar} de mana`, emoji: '🔮' }, eu.escolha.id === 'respirar', travada);
          rc.onclick = () => { somClique(); post({ acao: 'parede', rodada: ph.round, escolha: 'respirar' }); };
          pw.cartas.replaceChildren(...lista, rc);
          desenharBlocos(eu.parede, null);
        }
        const op = eu.opcoes.find(o => o.id === eu.escolha.id);
        pw.blocos.forEach((b, i) => { b.classList.toggle('pode', !!op && op.tipo === 'hit' && !eu.escolha.confirmou && eu.parede.blocos[i].hp > 0); b.classList.toggle('alvo', op?.tipo === 'hit' && eu.escolha.alvo === i); });
        pw.confirma.disabled = eu.escolha.confirmou || eu.feito || !eu.escolha.id;
        pw.confirma.textContent = eu.feito ? '🧱 Sua parede já caiu!' : eu.escolha.confirmou ? '🔒 Confirmado! Aguarde…' : 'Confirmar escolha';
        if (!avisoTxt || Date.now() > avisoAte) pw.msg.textContent = eu.feito ? '' : op && op.tipo === 'hit' ? (eu.escolha.alvo !== null ? `Alvo: linha ${Math.floor(eu.escolha.alvo / ph.cols) + 1}, coluna ${eu.escolha.alvo % ph.cols + 1}.` : 'Clique no bloco que quer atacar (sem escolher, o golpe vai no ponto fraco ⭐).') : eu.escolha.id === 'respirar' ? 'Você vai respirar e recuperar mana.' : 'Não escolher também vale: você respira.';
        else pw.msg.textContent = avisoTxt;
      }
      const sigB = JSON.stringify(ph.jogadores.map(j => [j.id, j.pct, j.mana]));
      if (pw.barras.dataset.sig !== sigB) {
        pw.barras.dataset.sig = sigB;
        pw.barras.replaceChildren(...[...ph.jogadores].sort((a, b) => b.pct - a.pct).slice(0, 12).map(j => el('div', 'pw-barra', undefined, [el('i'), el('span', '', undefined, [el('span', '', j.name), el('span', '', j.feito ? '🧱 destruída' : `${j.pct}%`)])])));
        [...pw.barras.children].forEach((c, i) => { c.firstChild.style.width = `${[...ph.jogadores].sort((a, b) => b.pct - a.pct)[i].pct}%`; });
      }
    }
    function montarResultadoParede() {
      const ph = V.ph, eu = ph.eu;
      if (!pw.grid) { montarParede(); }
      pw.cartas.replaceChildren(); pw.confirma.style.display = 'none'; pw.msg.textContent = ''; pw.titulo.textContent = 'O que aconteceu na rodada';
      if (eu?.antes) desenharBlocos(eu.parede, eu.antes);
      setTimeout(() => {
        if (!eu) return;
        desenharBlocos(eu.parede, null);
        eu.parede.blocos.forEach((b, i) => { if (eu.antes && b.hp < eu.antes[i]) { pw.blocos[i].classList.remove('tremer'); void pw.blocos[i].offsetWidth; pw.blocos[i].classList.add('tremer'); } });
        if (eu.antes && eu.parede.blocos.some((b, i) => b.hp < eu.antes[i])) somBate();
      }, 500);
      pw.linhas.replaceChildren(...(ph.linhas ?? []).map(l => el('p', l.id === V.eu ? 'eu' : '', `${l.nome}: ${l.texto}${l.caiu ? ' 🧱 parede destruída!' : ''}`)));
    }
    // ---------- desenho ----------
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(80, now - last); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      // barra do tempo
      if (V) {
        const ph = V.ph;
        const falta = ph?.until ? ph.until - srv() : 0;
        const pct = ph?.until ? clamp(falta / stageDur, 0, 1) : 0;
        barra.style.width = `${pct * 100}%`; barra.classList.toggle('urgente', falta < 4000 && ph?.stage === 'jogo');
        seg.textContent = ph?.until && ph.stage !== 'fimfase' ? `${Math.max(0, Math.ceil(falta / 1000))}s` : '';
        tempo.style.visibility = ph?.until ? 'visible' : 'hidden';
        if (ph && ph.kind === 'vassoura' && (ph.stage === 'jogo' || ph.stage === 'resultado')) cenaVassoura(now, dt);
        else if (ph && ph.kind === 'tiro' && (ph.stage === 'jogo' || ph.stage === 'resultado')) cenaTiro(now);
        else cenaFundo(now);
        if (janelaKey && V.ph && (V.ph.stage === 'lobby' || V.ph.stage === 'intro' || V.ph.stage === 'fimfase')) janelaRelogio();
      } else cenaFundo(now);
      requestAnimationFrame(frame);
    }
    // a janela mostra contagens: refaz de vez em quando
    let relogio = 0;
    function janelaRelogio() { if (performance.now() - relogio > 400) { relogio = performance.now(); janela(); } }
    function cenaFundo(now) {
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#171c4a'); g.addColorStop(1, '#07091a'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      if (arena) { ctx.globalAlpha = 0.35; ctx.drawImage(arena, 0, 0, arena.width, arena.height * 0.66, 0, 0, w, h); ctx.globalAlpha = 1; }
      ctx.fillStyle = 'rgba(242,201,76,.5)'; for (let i = 0; i < 40; i++) { ctx.globalAlpha = 0.3 + 0.3 * Math.sin(now / 700 + i); ctx.beginPath(); ctx.arc((i * 173) % w, (i * 97) % h, 1.5, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(frame);

    // ---------- a conversa com o servidor ----------
    (async function laco() {
      for (;;) {
        try {
          const t0 = Date.now();
          const v = await api('/exame/estado');
          sync(v, t0);
          setView(v);
        } catch (e) {
          if (e.status === 404 || e.status === 401) { fatal = e.message; caixa.replaceChildren(el('h2', '', 'Exame'), el('p', '', fatal), botaoFechar()); tela.classList.remove('escondida'); return; }
        }
        await sleep(V?.ph?.kind === 'tiro' && V.ph.stage === 'jogo' ? 600 : 450);
      }
    })();
  };
})();
