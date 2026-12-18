// Gera os GIFs que ensinam a jogar as fases do Exame de Admissão (aparecem junto com a explicação de cada fase):
//   assets/exame/como-vassoura.gif  e  assets/exame/como-tiro.gif
// Uso: node ferramentas/gerar-gifs-exame.js   (precisa rodar de novo só se mudar o visual ou as regras das fases)
const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { TITLE, BODY } = require('../src/combat/art');
const tiroArt = require('../src/exame/tiroArt');
const broom = require('../src/exame/vassouraRun').art;
const V = require('../src/exame/vassoura');

const OUT = path.join(__dirname, '..', 'assets', 'exame');
const GOLD = '#f2c94c';
const ease = t => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;

// GIF que fica rodando para sempre. O que não muda de um quadro para o outro vira "transparente" (o arquivo fica leve)
function encodeLoop(frames, w, h) {
  const gif = GIFEncoder();
  const sample = frames.filter((_, i) => i % Math.ceil(frames.length / 8) === 0);
  const all = new Uint8ClampedArray(sample.length * w * h * 4);
  sample.forEach((f, i) => all.set(f.data, i * w * h * 4));
  const palette = quantize(all, 255);
  const SAME = palette.length;
  palette.push([0, 0, 0]);
  let prev = null;
  for (const f of frames) {
    const index = applyPalette(f.data, palette.slice(0, SAME));
    const out = prev ? index.map((v, p) => (v === prev[p] ? SAME : v)) : index;
    gif.writeFrame(out, w, h, prev
      ? { delay: f.delay, transparent: true, transparentIndex: SAME, dispose: 1 }
      : { palette, delay: f.delay, repeat: 0, dispose: 1 });
    prev = index;
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// ---- peças de desenho comuns ----
function cursor(x, cx, cy) {
  x.save(); x.translate(cx, cy); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 6;
  x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 2.5; x.beginPath();
  [[0, 0], [0, 30], [8, 23], [14, 36], [21, 33], [15, 21], [25, 21]].forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath(); x.fill(); x.stroke(); x.restore();
}
function clickRing(x, cx, cy, t) { // t de 0 a 1
  x.save(); x.strokeStyle = `rgba(255,255,255,${1 - t})`; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 8 + t * 34, 0, 7); x.stroke(); x.restore();
}
function button(x, bx, by, bw, bh, label, { color = '#4a52c9', selected = false, pressed = false, font = 21 } = {}) {
  x.save();
  const oy = pressed ? 3 : 0;
  x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.roundRect(bx, by + 4, bw, bh, 9); x.fill();
  x.fillStyle = selected ? '#7a82ff' : color; x.beginPath(); x.roundRect(bx, by + oy, bw, bh, 9); x.fill();
  if (selected) { x.strokeStyle = GOLD; x.lineWidth = 4; x.stroke(); }
  x.fillStyle = '#fff'; x.font = `bold ${font}px ${BODY}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(label, bx + bw / 2, by + oy + bh / 2 + 1); x.textBaseline = 'alphabetic';
  x.restore();
}
// Etiqueta de passo: bolinha com o número + texto
function caption(x, n, textLine, cx, cy, size = 26) {
  x.save(); x.textAlign = 'left';
  x.font = `bold ${size}px ${BODY}`;
  const w = x.measureText(textLine).width;
  x.fillStyle = 'rgba(10,8,25,.78)'; x.beginPath(); x.roundRect(cx - 8, cy - size - 4, w + size + 38, size + 18, 16); x.fill();
  x.strokeStyle = 'rgba(242,201,76,.7)'; x.lineWidth = 2; x.stroke();
  x.fillStyle = GOLD; x.beginPath(); x.arc(cx + size / 2 + 2, cy - size / 2 + 5, size / 2 + 2, 0, 7); x.fill();
  x.fillStyle = '#1a1030'; x.textAlign = 'center'; x.fillText(String(n), cx + size / 2 + 2, cy - size / 2 + 5 + size * 0.35);
  x.textAlign = 'left'; x.fillStyle = '#fff'; x.fillText(textLine, cx + size + 18, cy - 3);
  x.restore();
}
function sparkle(x, cx, cy, r, alpha) {
  x.save(); x.globalAlpha = alpha; x.fillStyle = '#fff3b0'; x.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, rr = i % 2 ? r * 0.35 : r; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  x.closePath(); x.fill(); x.restore();
}
const shrink = (big, w, h) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.drawImage(big, 0, 0, w, h); return new Uint8ClampedArray(x.getImageData(0, 0, w, h).data); };

// ---------------------------------------------------------------- tiro ao alvo
async function tiroGif() {
  const { W, H, MID } = tiroArt, OUTW = 640, OUTH = Math.round((640 * H) / W);
  const n = 6, step = 100 / n, frames = [];
  const BTN = { x: W / 2 - 120, y: 270, w: 240, h: 48 };
  const btnCenter = { x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h / 2 };
  const DT = 100, TOTAL = 4800;
  const targetJ = t => (t < 500 ? -3 : t < 1000 ? -2 : t < 1500 ? -1 : t < 3000 ? 0 : 1); // casas depois da mira
  for (let t = 0; t < TOTAL; t += DT) {
    const c = createCanvas(W, H), x = c.getContext('2d');
    const j = targetJ(t), pos = 50 + j * step;
    const trail = j === -3 ? [] : j === 0 && t >= 1600 ? [] : [50 + (j - 1) * step];
    const locked = j === 0;
    await tiroArt.drawScene(x, { n, pos, trail, locked, title: 'Como jogar: o tiro', hint: '', showLabel: false });
    const step3 = t >= 3000, step2 = t >= 1500 && !step3;
    caption(x, step3 ? 3 : step2 ? 2 : 1, step3 ? 'Na mosca! Quanto mais longe da mira, menos pontos' : step2 ? 'Encaixou na mira? Aperte DISPARAR!' : 'O alvo anda pelo trilho, casa por casa', 28, 104, 24);
    const press = t >= 1900 && t < 2100;
    button(x, BTN.x, BTN.y, BTN.w, BTN.h, 'Disparar!', { color: '#d83a3a', pressed: press, font: 26 });
    tiroArt.drawTarget(x, BTN.x + 34, BTN.y + 24, 13, 1);
    // o cursor vem da direita até o botão e clica
    const cp = ease((t - 1000) / 800);
    const cx = lerp(660, btnCenter.x + 40, cp), cy = lerp(130, btnCenter.y + 6, cp);
    if (t >= 1000) cursor(x, cx, cy);
    if (t >= 1900 && t < 2300) clickRing(x, btnCenter.x + 40, btnCenter.y + 6, (t - 1900) / 400);
    if (step3) { // resultado
      const k = Math.min(1, (t - 3000) / 400);
      x.save(); x.textAlign = 'center'; x.font = `${54 + 10 * (1 - k)}px ${TITLE}`; x.lineWidth = 7; x.strokeStyle = 'rgba(60,20,0,.95)';
      x.strokeText('+40', W - 120, MID - 78); x.fillStyle = GOLD; x.fillText('+40', W - 120, MID - 78); x.restore();
      [[-130, -40], [120, -50], [-80, 40], [150, 30]].forEach(([dx, dy], i) => sparkle(x, W / 2 + dx, MID + dy, 16 - i * 2, k * (0.5 + 0.5 * Math.sin(t / 120 + i))));
    }
    frames.push({ data: shrink(c, OUTW, OUTH), delay: t === 0 ? 400 : t >= TOTAL - DT ? 1800 : DT });
  }
  return { gif: encodeLoop(frames, OUTW, OUTH), name: 'como-tiro.gif' };
}

// ---------------------------------------------------------------- vassoura
async function vassouraGif() {
  const { W, H, TOP, BOTTOM } = broom, OUTW = 720, OUTH = Math.round((720 * H) / W);
  const frames = [];
  const DT = 120, TOTAL = 11400;
  const altY = a => BOTTOM - (a / 100) * (BOTTOM - TOP);
  const bx = 600;
  const leanBtns = Object.values(V.LEANS).map(l => `Inclinar: ${l.name}`);
  const powerBtns = Object.values(V.POWERS).map(p => p.short[0].toUpperCase() + p.short.slice(1));
  const L = { y: 462, h: 40, w: 250, gap: 14 }, M = { y: 510, h: 40, w: 150, gap: 14 };
  const rowX = (count, w, gap) => (W - (count * w + (count - 1) * gap)) / 2;
  const lx = i => rowX(3, L.w, L.gap) + i * (L.w + L.gap), mx = i => rowX(5, M.w, M.gap) + i * (M.w + M.gap);
  const leanTarget = { x: lx(0) + L.w / 2, y: L.y + L.h / 2 }, powerTarget = { x: mx(2) + M.w / 2, y: M.y + M.h / 2 };
  for (let t = 0; t < TOTAL; t += DT) {
    const c = createCanvas(W, H), x = c.getContext('2d');
    await broom.drawBackdrop(x);
    x.font = `16px ${BODY}`; x.textAlign = 'left'; x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 1; x.setLineDash([6, 9]);
    for (const a of [0, 25, 50, 75, 100]) { const y = altY(a); x.beginPath(); x.moveTo(52, y); x.lineTo(W - 10, y); x.stroke(); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText(`${a}`, 14, y + 5); }
    x.setLineDash([]);
    broom.drawWind(x, 'esquerda', 3, false);
    // a vassoura: balança no vento e, no fim, sobe
    const rise = ease((t - 7400) / 1600);
    const alt = lerp(35, 62, rise) + Math.sin(t / 380) * (t >= 7400 ? 1 : 3);
    const tilt = t >= 4000 ? 1 : 0; // depois de escolher a inclinação ela se ajeita
    broom.drawBroom(x, bx + Math.sin(t / 500) * (tilt ? 4 : 14), altY(alt), 130, '#3b8fe0', null, 'V', 34);
        // botões de mentira
    const leanPicked = t >= 4300, powerPicked = t >= 6200, dim = t >= 7400;
    x.save(); if (dim) x.globalAlpha = 0.45;
    leanBtns.forEach((l, i) => button(x, lx(i), L.y, L.w, L.h, l, { selected: leanPicked && i === 0, pressed: t >= 4200 && t < 4400 && i === 0, font: 21 }));
    powerBtns.forEach((m, i) => button(x, mx(i), M.y, M.w, M.h, m, { color: '#555b6e', selected: powerPicked && i === 2, pressed: t >= 6100 && t < 6300 && i === 2, font: 20 }));
    x.restore();
    // cursor
    if (t >= 2600 && t < 7400) {
      const toLean = ease((t - 2600) / 1500), toPower = ease((t - 4600) / 1400);
      let cx = lerp(1050, leanTarget.x, toLean), cy = lerp(300, leanTarget.y, toLean);
      if (t >= 4600) { cx = lerp(leanTarget.x, powerTarget.x, toPower); cy = lerp(leanTarget.y, powerTarget.y, toPower); }
      cursor(x, cx + 30, cy + 6);
      if (t >= 4200 && t < 4600) clickRing(x, leanTarget.x + 30, leanTarget.y + 6, (t - 4200) / 400);
      if (t >= 6100 && t < 6500) clickRing(x, powerTarget.x + 30, powerTarget.y + 6, (t - 6100) / 400);
    }
    // legendas
    const s = t < 2600 ? 1 : t < 7400 ? 2 : 3;
    const lines = ['Veja de onde o vento vem e a força dele', 'Incline contra o vento (para o lado de onde ele vem) e escolha a mana', 'Acertou: a vassoura sobe e você ganha pontos!'];
    caption(x, s, lines[s - 1], 40, 118, 34);
    if (s === 2) { x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `bold 24px ${BODY}`; x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 6; x.fillText('Vento fraco pede pouca mana, vendaval pede muita', 48, 178); x.shadowBlur = 0; }
    if (s === 3) {
      const k = Math.min(1, (t - 7400) / 500);
      x.save(); x.textAlign = 'center'; x.font = `${64 + 14 * (1 - k)}px ${TITLE}`; x.lineWidth = 8; x.strokeStyle = 'rgba(40,20,0,.95)';
      x.strokeText('+25', bx + 190, altY(alt) - 40); x.fillStyle = GOLD; x.fillText('+25', bx + 190, altY(alt) - 40); x.restore();
      sparkle(x, bx - 130, altY(alt) + 10, 22, k * 0.9); sparkle(x, bx + 230, altY(alt) + 50, 16, k * 0.7);
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `bold 24px ${BODY}`; x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 6;
      x.fillText('Mana a menos faz afundar, a mais faz tremer', 48, 178); x.shadowBlur = 0;
    }
    frames.push({ data: shrink(c, OUTW, OUTH), delay: t === 0 ? 500 : t >= TOTAL - DT ? 2000 : DT });
  }
  return { gif: encodeLoop(frames, OUTW, OUTH), name: 'como-vassoura.gif' };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const make of [tiroGif, vassouraGif]) {
    const { gif, name } = await make();
    fs.writeFileSync(path.join(OUT, name), gif);
    console.log(`${name}: ${(gif.length / 1024).toFixed(0)} KB`);
  }
})().catch(err => { console.error(err); process.exit(1); });
