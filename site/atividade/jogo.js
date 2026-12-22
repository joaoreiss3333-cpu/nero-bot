// A Atividade do Discord: treinamento de concentração. Aqui só se desenha e se anima; quem sorteia as bolinhas, mede o tempo de cada
// toque e dá o XP é o servidor (src/treino/concentracao.js). Cada toque vai para lá e a resposta traz o estado verdadeiro do jogo.
(() => {
  'use strict';
  const W = 160, H = 100, R = 6.5; // o campo em "unidades" (o servidor usa as mesmas) e o raio das bolinhas
  const q = new URLSearchParams(location.search);
  const inDiscord = q.has('frame_id') && q.get('frame_id') !== 'dev';
  const API = `${inDiscord ? '/.proxy' : ''}/api/atividade`;
  const $ = id => document.getElementById(id);
  const canvas = $('campo'), ctx = canvas.getContext('2d');
  let token = null, sdk = null, channelId = null;

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (q.get('dev')) headers['X-Dev-User'] = q.get('dev'); // só funciona com ATIVIDADE_DEV=1 no servidor
    const res = await fetch(API + path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Algo deu errado.'), { status: res.status });
    return data;
  }

  // ---------- telas ----------
  const show = (id, on) => $(id).classList.toggle('escondida', !on);
  function erro(msg) {
    show('carregando', true); show('intro', false); show('fim', false);
    $('carregando-texto').textContent = msg;
    document.querySelector('.orbe-girando').style.display = 'none';
  }

  function mostrarIntro(st) {
    $('intro-sub').textContent = st.nome ? `Bem-vindo, ${st.nome}.` : 'Foque a mente.';
    $('intro-regra').textContent = `São ${st.waves} ondas de ${st.waveMs / 1000}s, com ${st.whites} bolinhas de luz no total. Cada onda traz mais bolinhas que a anterior. Hoje: ${st.restantes} treino(s) restante(s) · XP máximo no seu nível: ${st.xpMax}.`;
    const b = $('comecar');
    b.disabled = st.restantes < 1;
    $('intro-aviso').textContent = st.restantes < 1 ? 'Você já fez o treino de concentração de hoje. Volte amanhã!' : 'Ao começar, o treino de hoje é gasto.';
    show('carregando', false); show('intro', true);
  }

  $('comecar').addEventListener('click', async () => {
    audio();
    $('comecar').disabled = true;
    try {
      const st = await api('/concentracao/iniciar', { method: 'POST', body: JSON.stringify({ canal: channelId }) });
      show('intro', false);
      aplicar(st);
    } catch (e) { $('intro-aviso').textContent = e.message; }
  });
  $('fechar').addEventListener('click', () => {
    if (sdk) sdk.commands.close({ code: 1000, message: 'Treino concluído' }).catch(() => {});
    else location.reload();
  });

  // ---------- som (sintetizado, baixinho) ----------
  let ac = null;
  function audio() { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { /* sem som */ } }
  function tom(freq, dur, type = 'sine', vol = 0.07, slide = 0) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  }
  const somAcerto = () => { tom(660, 0.12, 'sine', 0.08); setTimeout(() => tom(990, 0.18, 'sine', 0.07), 70); };
  const somErro = () => { tom(150, 0.35, 'sawtooth', 0.09, -90); tom(95, 0.4, 'square', 0.05, -40); };
  const somOnda = () => tom(440, 0.25, 'triangle', 0.05, 220);

  // ---------- estado do jogo ----------
  let G = null;          // o jogo em andamento
  let pending = 0;       // toques enviados e ainda sem resposta
  let chain = Promise.resolve();
  let polling = false, pollAfter = 0;
  const parts = [], floats = [];
  let shake = 0, flash = 0;

  // Estado novo vindo do servidor
  function aplicar(s) {
    const nova = !G || G.wave !== s.wave;
    if (!G) G = { sessao: s.sessao, over: false, lastLocal: 0 };
    Object.assign(G, { wave: s.wave, waves: s.waves, waveMs: s.waveMs, whites: s.whites });
    if (nova) {
      G.orbs = s.orbs.map(o => ({ ...o, resolvedAt: o.state ? 0 : null }));
      G.localStart = performance.now() + s.startsIn; // "agora + o que falta" (a ida da resposta fica de fora)
      G.lastLocal = G.localStart;
      G.got = s.got; G.blackHit = s.blackHit;
      parts.length = 0; floats.length = 0;
      if (s.wave > 1) somOnda();
    } else if (pending === 0) { // sem toque no ar: o servidor manda no que é verdade
      for (const so of s.orbs) {
        const o = G.orbs.find(x => x.id === so.id);
        if (o && o.state !== so.state) { o.state = so.state; o.resolvedAt = so.state ? performance.now() - 1000 : null; }
      }
      G.got = s.got; G.blackHit = s.blackHit;
    }
    if (s.done && s.result) terminar(s.result);
  }

  function terminar(r) {
    if (G.over) return;
    G.over = true;
    const cor = r.score >= 0.75 ? '#7dff8f' : r.score >= 0.4 ? '#f2c94c' : '#ff5a5a';
    $('conceito').textContent = r.grade; $('conceito').style.color = cor;
    $('anel-nota').style.stroke = cor; $('anel-nota').style.color = cor;
    $('pct').textContent = `${Math.round(r.score * 100)}%`; $('pct').style.color = cor;
    $('numeros').innerHTML = '';
    for (const [k, v] of [['Bolinhas de luz', `${r.got} de ${r.whites}`], ['Tempo médio por toque', r.avgSeconds ? `${r.avgSeconds.toFixed(1)}s` : '—'], ['Pretas tocadas', String(r.blacks)], ['XP ganho', r.xp > 0 ? `+${r.xp}` : '0']]) {
      const li = document.createElement('li'); const a = document.createElement('span'); const b = document.createElement('b');
      a.textContent = k; b.textContent = v; li.append(a, b); $('numeros').append(li);
    }
    $('xp-texto').textContent = r.xpText.replace(/\*\*/g, '').replace(/`/g, '');
    setTimeout(() => {
      show('fim', true);
      requestAnimationFrame(() => { $('anel-nota').style.strokeDashoffset = String(314.16 * (1 - Math.min(1, r.score))); });
    }, 900);
  }

  // Pergunta ao servidor como está o jogo (quando o tempo da onda acaba, ou ao reabrir)
  async function perguntar() {
    polling = true;
    try { aplicar(await api(`/concentracao/estado?sessao=${G.sessao}`)); } catch (e) { if (e.status === 404) erro(e.message); }
    pollAfter = performance.now() + 350;
    polling = false;
  }

  function enviar(wave, orb) {
    pending += 1;
    chain = chain
      .then(() => api('/concentracao/clique', { method: 'POST', body: JSON.stringify({ sessao: G.sessao, onda: wave, orbe: orb.id }) }))
      .then(aplicar)
      .catch(e => { if (e.status === 404) erro(e.message); })
      .finally(() => { pending -= 1; });
  }

  // ---------- toque ----------
  function toField(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) - view.ox) / view.s, y: ((e.clientY - r.top) - view.oy) / view.s };
  }
  canvas.addEventListener('pointerdown', e => {
    audio();
    if (!G || G.over) return;
    const now = performance.now(), t = now - G.localStart, p = toField(e);
    if (t < 0) return;
    let best = null;
    for (const o of G.orbs) {
      if (o.state || t < o.at + 120) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d <= R * 1.3 && (!best || d < best.d)) best = { o, d };
    }
    if (!best) { floats.push({ x: p.x, y: p.y, text: '', ring: true, born: now, color: 'rgba(160,180,255,.7)' }); return; }
    const o = best.o;
    o.resolvedAt = now;
    if (o.kind === 'luz') {
      o.state = 'got'; G.got += 1;
      const secs = (now - Math.max(G.lastLocal, G.localStart + o.at)) / 1000;
      G.lastLocal = now;
      floats.push({ x: o.x, y: o.y + R * 2.6, text: `${secs.toFixed(1)}s`, color: secs <= 1.4 ? '#7dff8f' : secs <= 3 ? '#f2c94c' : '#ff9a4d', born: now });
      burst(o.x, o.y, ['#fff6c8', '#f2c94c', '#ffffff'], 18); somAcerto();
    } else {
      o.state = 'boom'; G.blackHit += 1; shake = 1; flash = 1;
      floats.push({ x: o.x, y: o.y + R * 2.6, text: '−15%', color: '#ff5a5a', born: now });
      burst(o.x, o.y, ['#9a6cff', '#ff5a5a', '#2a1a55'], 22); somErro();
    }
    enviar(G.wave, o);
  });

  function burst(x, y, colors, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 14 + Math.random() * 38;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 500 + Math.random() * 500, size: 0.5 + Math.random() * 0.9, color: colors[i % colors.length] });
    }
  }

  // ---------- desenho ----------
  const view = { s: 1, ox: 0, oy: 0, cw: 0, ch: 0, dpr: 1 };
  let bg = null;
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
  const stars = Array.from({ length: 130 }, () => ({ x: rnd(), y: rnd(), r: 0.5 + rnd() * 1.3, a: 0.15 + rnd() * 0.5, tw: rnd() * 6 }));

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = innerWidth, ch = innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    const s = Math.min(cw / W, ch / H);
    Object.assign(view, { s, ox: (cw - W * s) / 2, oy: (ch - H * s) / 2, cw, ch, dpr });
    bg = null;
  }
  addEventListener('resize', resize);

  function drawBackground(now) {
    const { cw, ch } = view;
    if (!bg) { // o que não se mexe é desenhado uma vez só
      bg = document.createElement('canvas'); bg.width = canvas.width; bg.height = canvas.height;
      const x = bg.getContext('2d'); x.scale(view.dpr, view.dpr);
      const g = x.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, '#0a0e1f'); g.addColorStop(0.5, '#141a36'); g.addColorStop(1, '#090c19');
      x.fillStyle = g; x.fillRect(0, 0, cw, ch);
      const gl = x.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, Math.max(cw, ch) * 0.6);
      gl.addColorStop(0, 'rgba(43,58,138,.4)'); gl.addColorStop(1, 'rgba(43,58,138,0)');
      x.fillStyle = gl; x.fillRect(0, 0, cw, ch);
      x.fillStyle = 'rgba(242,201,76,.045)'; // linhas de velocidade saindo do centro
      for (let k = 0; k < 46; k++) { const a = (k / 46) * Math.PI * 2 + rnd() * 0.1, w = 0.012 + rnd() * 0.03, R2 = Math.max(cw, ch); x.beginPath(); x.moveTo(cw / 2, ch / 2); x.lineTo(cw / 2 + Math.cos(a - w) * R2, ch / 2 + Math.sin(a - w) * R2); x.lineTo(cw / 2 + Math.cos(a + w) * R2, ch / 2 + Math.sin(a + w) * R2); x.fill(); }
      x.fillStyle = 'rgba(0,0,0,.35)'; // retícula (pontos de mangá) nos cantos
      for (let py = 0; py < ch; py += 9) for (let px = (py / 9) % 2 ? 4.5 : 0; px < cw; px += 9) { const dd = Math.hypot(px - cw / 2, py - ch / 2) / Math.hypot(cw / 2, ch / 2); if (dd > 0.62) { x.beginPath(); x.arc(px, py, (dd - 0.55) * 2.6, 0, 7); x.fill(); } }
      const v = x.createRadialGradient(cw / 2, ch / 2, ch * 0.35, cw / 2, ch / 2, ch * 0.95);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
      x.fillStyle = v; x.fillRect(0, 0, cw, ch);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    for (const st of stars) { // estrelas que piscam devagar
      ctx.globalAlpha = st.a * (0.6 + 0.4 * Math.sin(now / 900 + st.tw));
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(st.x * cw, st.y * ch, st.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const easeOutBack = t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  function glow(x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
  }

  // Folha de trevo em forma de coração, apontando para cima, com a ponta na origem
  function folha(sz) {
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-sz * 0.55, -sz * 0.25, -sz * 0.78, -sz * 0.98, -sz * 0.32, -sz * 0.98);
    ctx.bezierCurveTo(-sz * 0.12, -sz * 0.98, 0, -sz * 0.82, 0, -sz * 0.66);
    ctx.bezierCurveTo(0, -sz * 0.82, sz * 0.12, -sz * 0.98, sz * 0.32, -sz * 0.98);
    ctx.bezierCurveTo(sz * 0.78, -sz * 0.98, sz * 0.55, -sz * 0.25, 0, 0);
    ctx.closePath();
  }
  function trevo(folhas, sz, rot, fill, line, lw) {
    ctx.save(); ctx.rotate(rot); ctx.lineJoin = 'round';
    for (let k = 0; k < folhas; k++) {
      ctx.save(); ctx.rotate((k * Math.PI * 2) / folhas); ctx.beginPath(); folha(sz);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
  }

  // Bolinha de luz: esfera de mana em ouro, contorno preto grosso de mangá e um trevo de quatro folhas
  function lightOrb(o, sc, now) {
    const { x, y } = o;
    glow(x, y, R * 2.6 * sc, '#f2c94c', 0.5 * Math.min(1, sc));
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.strokeStyle = 'rgba(242,201,76,.8)'; ctx.lineWidth = 0.5; ctx.setLineDash([1.8, 2]); ctx.lineDashOffset = -now / 70;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.4, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    for (let k = 0; k < 3; k++) { // faíscas de mana
      const a = now / 600 + (k * Math.PI * 2) / 3 + o.id;
      ctx.fillStyle = '#fff3b8'; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 1.75, Math.sin(a) * R * 1.75, 0.55, 0, 7); ctx.fill();
    }
    const g = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    g.addColorStop(0, '#fffbe0'); g.addColorStop(0.5, '#f6d35c'); g.addColorStop(1, '#b9831c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    ctx.strokeStyle = '#a97a1e'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, 7); ctx.stroke(); // aro de ouro velho
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke(); // contorno grosso
    ctx.translate(0, R * 0.04);
    trevo(4, R * 0.5, now / 2500, '#8a5a0c', '#000', 0.4);
    ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(0, 0, R * 0.1, 0, 7); ctx.fill();
    ctx.translate(0, -R * 0.04);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.ellipse(-R * 0.45, -R * 0.5, R * 0.2, R * 0.1, -0.7, 0, 7); ctx.fill();
    ctx.restore();
  }

  // Bolinha preta: antimagia. Esfera negra com contorno de chamas dentadas e um trevo de cinco folhas pálido
  function darkOrb(o, sc, now) {
    const { x, y } = o;
    glow(x, y, R * 2.5 * sc, '#c4143a', (0.4 + 0.15 * Math.sin(now / 130 + o.id)) * Math.min(1, sc));
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    const pts = 12; // chama dentada em volta, girando devagar
    ctx.beginPath();
    for (let k = 0; k < pts * 2; k++) {
      const a = (k * Math.PI) / pts + now / 1400, rr = k % 2 ? R * 1.12 : R * (1.5 + 0.22 * Math.sin(now / 150 + k * 2 + o.id));
      ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fillStyle = '#4a0a24'; ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 0.9; ctx.lineJoin = 'miter'; ctx.stroke();
    ctx.strokeStyle = '#d3213f'; ctx.lineWidth = 0.35; ctx.stroke();
    const g = ctx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R);
    g.addColorStop(0, '#34303f'); g.addColorStop(0.6, '#0a0810'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = '#8c1530'; ctx.lineWidth = 0.35; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, 7); ctx.stroke();
    trevo(5, R * 0.52, -now / 3000, '#1c1626', '#e9dcff', 0.45);
    ctx.fillStyle = '#d3213f'; ctx.beginPath(); ctx.arc(0, 0, R * 0.1, 0, 7); ctx.fill();
    ctx.restore();
  }

  // Bolinha já tocada: fica apagada com o anel verde e o visto (luz) ou vermelho e o X (preta)
  function doneOrb(o, now) {
    const age = now - o.resolvedAt, good = o.state === 'got', col = good ? '#7dff8f' : '#ff5a5a';
    ctx.save(); ctx.globalAlpha = Math.max(0.28, 1 - age / 500);
    (good ? lightOrb : darkOrb)(o, 0.8, now);
    ctx.restore();
    const a = Math.min(1, age / 550);
    if (a < 1) { ctx.save(); ctx.globalAlpha = 1 - a; ctx.strokeStyle = col; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(o.x, o.y, R * (1 + a * 1.9), 0, 7); ctx.stroke(); ctx.restore(); }
    glow(o.x, o.y, R * 1.8, col, 0.3);
    ctx.save(); ctx.translate(o.x, o.y); ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(0, 0, R * 1.05, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.1; ctx.beginPath();
    if (good) { ctx.moveTo(-R * 0.4, 0.1); ctx.lineTo(-R * 0.1, R * 0.32); ctx.lineTo(R * 0.45, -R * 0.3); }
    else { ctx.moveTo(-R * 0.34, -R * 0.34); ctx.lineTo(R * 0.34, R * 0.34); ctx.moveTo(R * 0.34, -R * 0.34); ctx.lineTo(-R * 0.34, R * 0.34); }
    ctx.stroke(); ctx.restore();
  }

  function text(str, x, y, size, color, { align = 'center', font = "'Pirata One', Georgia, serif", alpha = 1, shadow = true } = {}) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.font = `${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    if (shadow) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(0.5, size * 0.2); ctx.strokeStyle = '#000'; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.restore();
  }

  function hud(t, now) {
    // pontinhos das ondas
    for (let i = 0; i < G.waves; i++) {
      ctx.fillStyle = i < G.wave - 1 ? '#f2c94c' : i === G.wave - 1 ? '#fff' : 'rgba(255,255,255,.2)';
      ctx.beginPath(); ctx.arc(8 + i * 4.2, 14.5, i === G.wave - 1 ? 1.5 : 1, 0, 7); ctx.fill();
    }
    text('CONCENTRAÇÃO', 6, 9, 6.2, '#fff', { align: 'left' });
    text(`ONDA ${G.wave}/${G.waves}`, W - 6, 9, 5.6, '#f2c94c', { align: 'right' });
    text(`✔ ${G.got}/${G.whites}   ✖ ${G.blackHit}`, W - 6, 15, 3.6, 'rgba(255,255,255,.88)', { align: 'right', font: "'Alegreya Sans', sans-serif" });
    // barra do tempo da onda
    const left = Math.max(0, Math.min(1, 1 - Math.max(0, t) / G.waveMs));
    ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(6, 18.2, W - 12, 1.3);
    const urgent = left < 0.25;
    ctx.fillStyle = urgent ? `rgba(255,90,90,${0.7 + 0.3 * Math.sin(now / 90)})` : '#f2c94c';
    ctx.fillRect(6, 18.2, (W - 12) * left, 1.3);
  }

  let lastNow = 0;
  function frame(now) {
    const dt = Math.min(64, now - (lastNow || now)); lastNow = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground(now);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
    if (shake > 0.01) { ctx.translate((Math.random() - 0.5) * 3.2 * shake, (Math.random() - 0.5) * 3.2 * shake); shake *= 0.9; }
    if (!G) { if (!window.__exame) requestAnimationFrame(frame); return; }

    const t = now - G.localStart;
    // a arena
    ctx.beginPath(); ctx.roundRect(3, 21, W - 6, H - 24, 3); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.strokeStyle = 'rgba(201,150,42,.55)'; ctx.lineWidth = 0.4; ctx.stroke();
    hud(t, now);

    for (const o of G.orbs) {
      if (o.state) { doneOrb(o, now); continue; }
      const age = t - o.at;
      if (age < 0) continue;
      const sc = Math.max(0.01, easeOutBack(Math.min(1, age / 380))) * (1 + 0.05 * Math.sin(now / 220 + o.id));
      (o.kind === 'luz' ? lightOrb : darkOrb)(o, sc, now);
    }

    for (const p of parts) { // faíscas dos toques
      p.life += dt; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vx *= 0.97; p.vy *= 0.97;
      const a = 1 - p.life / p.max; if (a <= 0) continue;
      ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life >= parts[i].max) parts.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) { // tempos e avisos que sobem e somem
      const f = floats[i], age = now - f.born;
      if (age > 1100) { floats.splice(i, 1); continue; }
      if (f.ring) { ctx.globalAlpha = 1 - age / 1100; ctx.strokeStyle = f.color; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.arc(f.x, f.y, 1 + age / 60, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; continue; }
      text(f.text, f.x, f.y + age / 90, 5, f.color, { alpha: 1 - age / 1100 });
    }

    // contagem antes da onda e aviso de onda
    if (t < 0) {
      const wave1 = G.wave === 1;
      const n = Math.ceil(-t / 1000);
      text(wave1 ? 'PREPARE-SE' : `ONDA ${G.wave}`, W / 2, 46, wave1 ? 7 : 12, '#f2c94c');
      if (wave1) text(String(n), W / 2, 66, 22, '#fff', { alpha: 0.5 + 0.5 * ((-t % 1000) / 1000) });
    } else if (t < 700) {
      text('VAI!', W / 2, 56, 18, '#fff', { alpha: 1 - t / 700 });
    }

    if (flash > 0.01) { // clarão vermelho quando toca numa preta
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      const g = ctx.createRadialGradient(view.cw / 2, view.ch / 2, view.ch * 0.2, view.cw / 2, view.ch / 2, view.ch * 0.8);
      g.addColorStop(0, 'rgba(255,40,40,0)'); g.addColorStop(1, `rgba(255,40,40,${0.45 * flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, view.cw, view.ch); flash *= 0.92;
    }

    // o tempo da onda acabou: pergunta ao servidor pela próxima (ou pelo resultado)
    if (!G.over && !polling && pending === 0 && now > pollAfter && t > G.waveMs + 150) perguntar();
    requestAnimationFrame(frame);
  }

  // ---------- começo ----------
  async function boot() {
    resize();
    requestAnimationFrame(frame);
    try {
      if (inDiscord) {
        const cfg = await api('/config');
        sdk = new window.DiscordSDK(cfg.clientId);
        await sdk.ready();
        channelId = sdk.channelId;
        $('carregando-texto').textContent = 'Autorizando…';
        const { code } = await sdk.commands.authorize({ client_id: cfg.clientId, response_type: 'code', state: '', prompt: 'none', scope: ['identify'] });
        const { access_token: t } = await api('/token', { method: 'POST', body: JSON.stringify({ code }) });
        token = t;
        await sdk.commands.authenticate({ access_token: token });
      }
      if (inDiscord || q.get('dev')) { // candidato de um exame em andamento? Então abre o exame, não o treino
        const m = await api('/modo').catch(() => ({}));
        if (m.modo === 'exame') {
          await Promise.race([document.fonts.load("40px 'Pirata One'"), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
          window.__exame = true; canvas.style.display = 'none'; show('carregando', false);
          return window.iniciarExame({ api, API, sdk });
        }
      }
      await Promise.race([document.fonts.load("40px 'Pirata One'"), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
      const st = await api('/concentracao/status');
      show('carregando', false);
      if (st.emAndamento) { aplicar(st); if (st.done) show('fim', true); } else mostrarIntro(st);
      // O Discord reaproveita a Atividade que já está aberta no canal: se um exame começar enquanto a pessoa está na tela do treino (sem jogar), troca para o exame
      setInterval(async () => {
        if (window.__exame || (G && !G.over)) return;
        const m = await api('/modo').catch(() => null);
        if (m?.modo === 'exame') location.reload();
      }, 3000);
    } catch (e) {
      console.error(e);
      erro(e.message || 'Não foi possível abrir o treino.');
    }
  }
  boot();
})();
