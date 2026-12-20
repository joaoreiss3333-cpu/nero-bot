// Gera os GIFs que ensinam a jogar as fases do Exame de Admissão (aparecem junto com a explicação de cada fase):
//   assets/exame/como-vassoura.gif, assets/exame/como-tiro.gif, assets/exame/como-parede.gif e assets/exame/como-semente.gif
// Uso: node ferramentas/gerar-gifs-exame.js   (precisa rodar de novo só se mudar o visual ou as regras das fases)
const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { TITLE, BODY } = require('../src/combat/art');
const tiroArt = require('../src/exame/tiroArt');
const broom = require('../src/exame/vassouraRun').art;
const V = require('../src/exame/vassoura');
const P = require('../src/exame/parede');
const paredeArt = require('../src/exame/paredeArt');
const { loadImage } = require('@napi-rs/canvas');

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

// ---------------------------------------------------------------- parede rúnica
async function paredeGif() {
  const W = 960, H = 520, OUTW = 720, OUTH = Math.round((720 * H) / W), TILE = 96;
  const WX = 40, WY = 172; // canto da parede
  const sp = await paredeArt.loadSprites(), bg = await paredeArt.loadArena();
  const layout = { mark: 7, armored: [1, 13] };
  const stage = amount => { const w = P.newWall(layout); if (amount) P.hitWall(w, amount); return w; };
  const walls = [stage(0), stage(55), stage(170)];
  const BTN = { x: 40, y: 470, w: 250, h: 44 }, btnC = { x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h / 2 };
  const OPTS = [['Corte Dimensional', '52 mana · dano 90 · fura armadura'], ['Corte Selvagem', '38 mana · dano 60 · área'], ['Respirar', 'devolve 20% da mana']];
  const MENU = { x: 600, y: 150, w: 330, h: 270 }, optY = i => MENU.y + 78 + i * 62;
  const frames = [], DT = 100, TOTAL = 10600;
  for (let t = 0; t < TOTAL; t += DT) {
    const c = createCanvas(W, H), x = c.getContext('2d');
    if (bg) x.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H); else { x.fillStyle = '#2a2140'; x.fillRect(0, 0, W, H); }
    x.fillStyle = 'rgba(12,8,24,.72)'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `38px ${TITLE}`; x.fillText('Como jogar: a parede', 40, 58);
    const hit1 = t >= 6200, hit2 = t >= 7000;
    const wall = hit2 ? walls[2] : hit1 ? walls[1] : walls[0];
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(WX - 8, WY - 8, TILE * 5 + 16, TILE * 3 + 16, 10); x.fill();
    paredeArt.drawBlocks(x, wall, WX, WY, TILE, sp);
    // etiquetas do passo 1
    const step = t < 2400 ? 1 : t < 6200 ? 2 : 3;
    if (step === 1) {
      const tag = (label, bx, by, color) => { x.font = `bold 20px ${BODY}`; const w = x.measureText(label).width + 20; x.fillStyle = 'rgba(10,8,25,.85)'; x.beginPath(); x.roundRect(bx, by, w, 32, 10); x.fill(); x.strokeStyle = color; x.lineWidth = 2; x.stroke(); x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(label, bx + 10, by + 22); };
      tag('Estrela: ponto fraco', 560, 230, GOLD); x.font = `18px ${BODY}`; x.fillStyle = '#e8e8f4'; x.fillText('o golpe cai nele primeiro', 570, 284); x.fillText('quebrou: a parede racha e leva mais dano', 570, 308);
      tag('Azul: armadura', 560, 340, '#7fb8ff'); x.font = `18px ${BODY}`; x.fillStyle = '#e8e8f4'; x.fillText('leva só metade do dano', 570, 394); x.fillText('(menos magia que fura bloqueio)', 570, 418);
    }
    // botões e menu
    const clicked = t >= 2800 && t < 3000;
    button(x, BTN.x, BTN.y, BTN.w, BTN.h, 'Escolher magia', { color: '#d83a3a', pressed: clicked, font: 22 });
    button(x, BTN.x + BTN.w + 16, BTN.y, 170, BTN.h, 'Respirar', { color: '#555b6e', font: 20 });
    const menuOpen = t >= 3000 && t < 6000, picked = t >= 4900;
    if (menuOpen) {
      x.fillStyle = 'rgba(14,12,32,.96)'; x.beginPath(); x.roundRect(MENU.x, MENU.y, MENU.w, MENU.h, 14); x.fill(); x.strokeStyle = 'rgba(242,201,76,.7)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `bold 22px ${BODY}`; x.fillText('Rodada 1 · Mana: 200', MENU.x + 18, MENU.y + 36);
      x.fillStyle = '#aab'; x.font = `16px ${BODY}`; x.fillText('Só aparecem as magias que servem na parede', MENU.x + 18, MENU.y + 58);
      OPTS.forEach(([n, d], i) => {
        const y = optY(i), on = picked && i === 0;
        x.fillStyle = on ? 'rgba(122,130,255,.5)' : 'rgba(255,255,255,.07)'; x.beginPath(); x.roundRect(MENU.x + 12, y, MENU.w - 24, 54, 10); x.fill();
        if (on) { x.strokeStyle = GOLD; x.lineWidth = 3; x.stroke(); }
        x.fillStyle = '#fff'; x.font = `bold 20px ${BODY}`; x.fillText(n, MENU.x + 24, y + 24); x.fillStyle = '#c9cbe8'; x.font = `15px ${BODY}`; x.fillText(d, MENU.x + 24, y + 44);
      });
    }
    // cursor: vem da direita, clica no botão, depois escolhe a 1ª magia
    const target = { x: MENU.x + 150, y: optY(0) + 27 };
    const mark = { x: WX + (7 % 5) * TILE + TILE / 2, y: WY + Math.floor(7 / 5) * TILE + TILE / 2 };
    // depois da magia, a pessoa clica no bloco que quer atacar (aqui, a estrela): ele ganha uma moldura dourada
    if (t >= 5700 && t < 6200) { x.strokeStyle = GOLD; x.lineWidth = 6; x.beginPath(); x.roundRect(mark.x - TILE / 2 + 2, mark.y - TILE / 2 + 2, TILE - 4, TILE - 4, 10); x.stroke(); }
    if (t >= 1600 && t < 6100) {
      let cx, cy;
      if (t < 3200) { const k = ease((t - 1600) / 1200); cx = lerp(900, btnC.x + 20, k); cy = lerp(300, btnC.y + 6, k); }
      else if (t < 5100) { const k = ease((t - 3300) / 1300); cx = lerp(btnC.x + 20, target.x, k); cy = lerp(btnC.y + 6, target.y, k); }
      else { const k = ease((t - 5100) / 600); cx = lerp(target.x, mark.x + 10, k); cy = lerp(target.y, mark.y + 10, k); }
      cursor(x, cx, cy);
      if (t >= 2800 && t < 3200) clickRing(x, btnC.x + 20, btnC.y + 6, (t - 2800) / 400);
      if (t >= 4700 && t < 5100) clickRing(x, target.x, target.y, (t - 4700) / 400);
      if (t >= 5700 && t < 6100) clickRing(x, mark.x + 10, mark.y + 10, (t - 5700) / 400);
    }
    // golpe: brilho no ponto fraco e o resultado
    if (t >= 6000 && t < 6600) sparkle(x, mark.x, mark.y, 60 * (1 - (t - 6000) / 900), 0.95);
    if (step === 3) {
      const k = Math.min(1, (t - 6200) / 500);
      x.save(); x.textAlign = 'center'; x.font = `${56 + 12 * (1 - k)}px ${TITLE}`; x.lineWidth = 8; x.strokeStyle = 'rgba(40,20,0,.95)';
      x.strokeText('-170', MENU.x + MENU.w / 2, 250); x.fillStyle = GOLD; x.fillText('-170', MENU.x + MENU.w / 2, 250);
      if (hit2) { x.font = `bold 24px ${BODY}`; x.fillStyle = '#fff'; x.lineWidth = 5; x.strokeText('Ponto fraco quebrado!', MENU.x + MENU.w / 2, 296); x.fillText('Ponto fraco quebrado!', MENU.x + MENU.w / 2, 296); x.fillText('A parede racha e leva mais dano', MENU.x + MENU.w / 2, 328); }
      x.restore();
    }
    const lines = ['Cada candidato tem a própria parede de blocos', 'Escolha UMA magia e o bloco que vai atacar', 'O golpe cai no bloco mirado: mire na estrela!'];
    caption(x, step, lines[step - 1], 40, 112, 30);
    x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `bold 22px ${BODY}`; x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 6;
    const sub = ['5 rodadas: derrube o máximo que puder', 'Mana e recarga contam. Sem magia boa, é só Respirar', 'Invocação bate sozinha · Maldição racha depois · Restrição trava a parede'][step - 1];
    x.fillText(sub, 48, 152); x.shadowBlur = 0;
    if (process.env.QUADROS && [1000, 4000, 5800, 7600].includes(t)) fs.writeFileSync(path.join(process.env.QUADROS, `parede-${t}.png`), c.toBuffer('image/png')); // para conferir o visual
    frames.push({ data: shrink(c, OUTW, OUTH), delay: t === 0 ? 500 : t >= TOTAL - DT ? 2000 : DT });
  }
  return { gif: encodeLoop(frames, OUTW, OUTH), name: 'como-parede.gif' };
}

// ---------------------------------------------------------------- semente
async function sementeGif() {
  const W = 960, H = 520, OUTW = 720, OUTH = Math.round((720 * H) / W), TILE = 270, PX = 50, PY = 172;
  const bg = await paredeArt.loadArena();
  const stages = await Promise.all([1, 2, 3].map(n => loadImage(path.join(OUT, 'semente', `estagio${n}.png`))));
  const BTN = { x: 50, y: 478, w: 250, h: 40 }, btnC = { x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h / 2 };
  const MENU = { x: 520, y: 175, w: 420, h: 300 };
  const PARTS = ['Raízes', 'Caule', 'Folhas'], DOSES = ['Mínima (6)', 'Fraca (11)', 'Média (17)', 'Forte (24)', 'Máxima (32)'];
  const partB = i => ({ x: MENU.x + 18 + i * 130, y: MENU.y + 130, w: 122, h: 40 }), doseB = i => ({ x: MENU.x + 14 + i * 80, y: MENU.y + 196, w: 76, h: 40 });
  const frames = [], DT = 100, TOTAL = 13200;
  for (let t = 0; t < TOTAL; t += DT) {
    const c = createCanvas(W, H), x = c.getContext('2d');
    if (bg) x.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H); else { x.fillStyle = '#2a2140'; x.fillRect(0, 0, W, H); }
    x.fillStyle = 'rgba(12,8,24,.72)'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `38px ${TITLE}`; x.fillText('Como jogar: a semente', 40, 58);
    const step = t < 3200 ? 1 : t < 8200 ? 2 : 3, solved = t >= 8800;
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(PX - 8, PY - 8, TILE + 16, TILE + 16, 12); x.fill();
    x.strokeStyle = '#3b8fe0'; x.lineWidth = 3; x.stroke();
    x.drawImage(stages[solved ? 1 : 0], PX, PY, TILE, TILE);
    if (!solved) { // etiqueta do sinal da parte fraca
      x.font = `bold 20px ${BODY}`; const label = 'Dobrada', w = x.measureText(label).width + 20;
      x.fillStyle = 'rgba(160,40,30,.95)'; x.beginPath(); x.roundRect(PX + 6, PY + 6, w, 30, 9); x.fill(); x.fillStyle = '#fff'; x.fillText(label, PX + 16, PY + 27);
    }
    x.fillStyle = '#fff'; x.font = `bold 20px ${BODY}`; x.textAlign = 'left'; x.fillText('Você', PX, PY + TILE + 32);
    x.textAlign = 'right'; x.fillStyle = '#3b8fe0'; x.fillText(solved ? 'Germinando' : 'Semente', PX + TILE, PY + TILE + 32);
    if (step === 1) {
      x.fillStyle = 'rgba(10,8,25,.88)'; x.beginPath(); x.roundRect(400, 200, 530, 190, 14); x.fill(); x.strokeStyle = '#d83a3a'; x.lineWidth = 3; x.stroke();
      x.textAlign = 'left'; x.fillStyle = '#ffb3a8'; x.font = `bold 24px ${BODY}`; x.fillText('A planta se dobra no meio, sem se erguer.', 424, 240);
      x.fillStyle = '#fff'; x.font = `21px ${BODY}`; x.fillText('O ar está abafado e o chão queima, e', 424, 282); x.fillText('a terra esfarela e racha entre os dedos.', 424, 312);
      x.fillStyle = '#c9cbe8'; x.font = `18px ${BODY}`; x.fillText('Cada canteiro sente a sua luz e a sua terra.', 424, 352);
    }
    button(x, BTN.x, BTN.y, BTN.w, BTN.h, 'Cuidar da planta', { color: '#2f8a4a', pressed: t >= 3500 && t < 3700, font: 21 });
    const menuOpen = t >= 3700 && t < 8200, partPicked = t >= 5300, dosePicked = t >= 7000;
    if (menuOpen) {
      x.fillStyle = 'rgba(14,12,32,.96)'; x.beginPath(); x.roundRect(MENU.x, MENU.y, MENU.w, MENU.h, 14); x.fill(); x.strokeStyle = 'rgba(242,201,76,.7)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `bold 19px ${BODY}`; x.fillText('Rodada 1 · Mana: 100/100 · Planta: Semente', MENU.x + 18, MENU.y + 30);
      x.fillStyle = '#ffb3a8'; x.font = `17px ${BODY}`; x.fillText('A planta se dobra no meio. Ar abafado, terra que esfarela.', MENU.x + 18, MENU.y + 56);
      x.fillStyle = '#aab'; x.font = `bold 16px ${BODY}`; x.fillText('1. Para onde mandar a mana?', MENU.x + 18, MENU.y + 116); x.fillText('2. Quanta mana?', MENU.x + 18, MENU.y + 184);
      PARTS.forEach((n, i) => { const b = partB(i); button(x, b.x, b.y, b.w, b.h, n, { color: '#4a52c9', selected: partPicked && i === 1, font: 18 }); });
      DOSES.forEach((n, i) => { const b = doseB(i); button(x, b.x, b.y, b.w, b.h, n, { color: '#555b6e', selected: dosePicked && i === 3, font: 13 }); });
      x.fillStyle = '#c9cbe8'; x.font = `15px ${BODY}`; x.fillText('O bot não diz a parte nem a quantidade: pense no sintoma,', MENU.x + 18, MENU.y + 262); x.fillText('no tamanho da planta, na luz e na terra.', MENU.x + 18, MENU.y + 282);
    }
    if (t >= 2200 && t < 7600) {
      const pt = { x: partB(1).x + 60, y: partB(1).y + 20 }, dt = { x: doseB(3).x + 38, y: doseB(3).y + 20 };
      let cx, cy;
      if (t < 3600) { const k = ease((t - 2200) / 1300); cx = lerp(880, btnC.x + 20, k); cy = lerp(420, btnC.y + 6, k); }
      else if (t < 5500) { const k = ease((t - 3900) / 1400); cx = lerp(btnC.x + 20, pt.x, k); cy = lerp(btnC.y + 6, pt.y, k); }
      else { const k = ease((t - 5600) / 1200); cx = lerp(pt.x, dt.x, k); cy = lerp(pt.y, dt.y, k); }
      cursor(x, cx, cy);
      if (t >= 3400 && t < 3800) clickRing(x, btnC.x + 20, btnC.y + 6, (t - 3400) / 400);
      if (t >= 5200 && t < 5600) clickRing(x, pt.x, pt.y, (t - 5200) / 400);
      if (t >= 6900 && t < 7300) clickRing(x, dt.x, dt.y, (t - 6900) / 400);
    }
    if (t >= 8200 && t < 9300) sparkle(x, PX + TILE / 2, PY + TILE / 2, 110 * (1 - (t - 8200) / 1400), 0.95);
    if (step === 3) {
      const k = Math.min(1, (t - 8400) / 500);
      x.save(); x.textAlign = 'center'; x.lineWidth = 8; x.strokeStyle = 'rgba(0,30,0,.95)';
      x.font = `${54 + 12 * (1 - k)}px ${TITLE}`; x.strokeText('+17', 700, 235); x.fillStyle = '#7be07b'; x.fillText('+17', 700, 235);
      x.font = `bold 26px ${BODY}`; x.lineWidth = 5; x.strokeText('Parte certa e dose certa!', 700, 282); x.fillStyle = '#fff'; x.fillText('Dose certa e parte certa!', 700, 282);
      x.font = `bold 20px ${BODY}`; x.fillStyle = '#e8e8f4'; x.fillText('A quantidade certa muda a cada rodada', 700, 324);
      x.fillStyle = '#ffb3a8'; x.fillText('Mana demais queima a semente. De menos, cresce pouco', 700, 354); x.restore();
    }
    const lines = ['Cada canteiro tem a sua luz, a sua terra e um sintoma', 'Duas escolhas: a parte da planta e a quantidade de mana', 'Acertou: a planta cresce e muda de estágio!'];
    caption(x, step, lines[step - 1], 40, 112, 28);
    x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `bold 22px ${BODY}`; x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 6;
    const sub = ['6 rodadas: só a sua mana, e ela não volta', 'Descubra qual parte o sintoma mostra', 'Planta maior pede mais mana. Luz e terra também pesam'][step - 1];
    x.fillText(sub, 48, 152); x.shadowBlur = 0;
    if (process.env.QUADROS && [1000, 5000, 7500, 10000].includes(t)) fs.writeFileSync(path.join(process.env.QUADROS, `semente-${t}.png`), c.toBuffer('image/png'));
    frames.push({ data: shrink(c, OUTW, OUTH), delay: t === 0 ? 500 : t >= TOTAL - DT ? 2000 : DT });
  }
  return { gif: encodeLoop(frames, OUTW, OUTH), name: 'como-semente.gif' };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // só a da semente: as outras já estão prontas (volte a listar as outras para refazê-las)
  for (const make of [sementeGif]) {
    const { gif, name } = await make();
    fs.writeFileSync(path.join(OUT, name), gif);
    console.log(`${name}: ${(gif.length / 1024).toFixed(0)} KB`);
  }
})().catch(err => { console.error(err); process.exit(1); });
