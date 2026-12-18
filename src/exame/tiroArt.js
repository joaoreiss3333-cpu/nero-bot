// A imagem do tiro ao alvo (2ª fase do exame): a arena, o trilho de runas com as casas onde o alvo pode parar,
// a mira dourada (que "trava" em verde quando o alvo encaixa) e o alvo de tiro. Usada ao vivo (tiroRun.js) e no GIF
// explicativo (ferramentas/gerar-gifs-exame.js).
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, drawCover } = require('../combat/art');
const T = require('./tiro');

const W = 800, H = 340, LEFT = 80, RIGHT = W - 80, MID = 190;
const xOf = pos => LEFT + (pos / 100) * (RIGHT - LEFT);
const GOLD = '#f2c94c', LOCK = '#7dff8f';

let arenaImage;
const loadArena = () => (arenaImage ??= loadImage(path.join(__dirname, '..', '..', 'assets', 'exame', 'arena.jpg')).catch(() => null));

const bolt = (x, cx, cy, s, color) => {
  x.fillStyle = color; x.beginPath();
  [[1, -10], [-6, 2], [-1, 2], [-4, 11], [6, -3], [1, -3]].forEach(([px, py], i) => (i ? x.lineTo(cx + px * s, cy + py * s) : x.moveTo(cx + px * s, cy + py * s)));
  x.closePath(); x.fill();
};

function glow(x, cx, cy, r, color, alpha) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.save(); x.globalAlpha = alpha; x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.restore();
}

// O alvo: anéis vermelhos e creme, centro dourado, com um brilho e uma sombra no chão do trilho
function drawTarget(x, cx, cy, r, alpha = 1) {
  x.save(); x.globalAlpha = alpha;
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(cx + 4, cy + r + 6, r * 0.85, 7, 0, 0, 7); x.fill();
  const rings = ['#f6efe0', '#c0392b', '#f6efe0', '#c0392b', GOLD];
  rings.forEach((col, i) => {
    x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r * (1 - i * 0.2), 0, 7); x.fill();
    x.strokeStyle = 'rgba(40,18,10,.8)'; x.lineWidth = i === 0 ? 3 : 1.5; x.stroke();
  });
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.22, r * 0.12, -0.6, 0, 7); x.fill();
  x.restore();
}

// A mira: círculo mágico dourado com marcas; travada, fica verde, brilha e solta raios
function drawCrosshair(x, cx, cy, locked) {
  const col = locked ? LOCK : GOLD;
  if (locked) {
    glow(x, cx, cy, 120, LOCK, 0.55);
    x.save(); x.translate(cx, cy); x.strokeStyle = 'rgba(125,255,143,.55)'; x.lineWidth = 3;
    for (let i = 0; i < 12; i++) { x.rotate(Math.PI / 6); x.beginPath(); x.moveTo(62, 0); x.lineTo(92, 0); x.stroke(); }
    x.restore();
  }
  x.save(); x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 7; x.strokeStyle = col;
  x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 52, 0, 7); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, 60, 0, 7); x.stroke();
  x.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    x.save(); x.translate(cx, cy); x.rotate(i * Math.PI / 2);
    x.beginPath(); x.moveTo(36, 0); x.lineTo(78, 0); x.stroke(); // traço da cruz
    x.restore();
  }
  x.lineWidth = 2;
  for (let i = 0; i < 16; i++) { // marquinhas em volta, como uma régua
    const a = i * Math.PI / 8 + Math.PI / 16;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52); x.lineTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60); x.stroke();
  }
  x.restore();
  x.fillStyle = locked ? LOCK : '#ff4a4a'; x.beginPath(); x.arc(cx, cy, 4, 0, 7); x.fill();
}

// Uma cena. `o`: { n, pos, trail: [posições antigas], locked, index, progress, hint }
async function drawScene(x, o) {
  const img = await loadArena();
  if (img) drawCover(x, img, 0, 0, W, H); else { x.fillStyle = '#3a2a6e'; x.fillRect(0, 0, W, H); }
  x.fillStyle = 'rgba(12,8,24,.5)'; x.fillRect(0, 0, W, H);
  const vg = x.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 480);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);

  // o trilho de runas
  const rail = x.createLinearGradient(0, MID - 66, 0, MID + 66);
  rail.addColorStop(0, 'rgba(46,30,80,.85)'); rail.addColorStop(1, 'rgba(14,10,32,.9)');
  x.fillStyle = rail; x.beginPath(); x.roundRect(26, MID - 66, W - 52, 132, 22); x.fill();
  x.strokeStyle = 'rgba(242,201,76,.6)'; x.lineWidth = 3; x.stroke();
  x.strokeStyle = 'rgba(242,201,76,.18)'; x.lineWidth = 1; x.beginPath(); x.roundRect(34, MID - 58, W - 68, 116, 16); x.stroke();
  // as casas onde o alvo pode parar
  for (let i = 0; i < o.n; i++) {
    const p = (50 + (i * 100) / o.n) % 100, px = xOf(p);
    x.fillStyle = 'rgba(242,201,76,.55)'; x.beginPath();
    x.moveTo(px, MID + 54); x.lineTo(px + 6, MID + 60); x.lineTo(px, MID + 66 - 2); x.lineTo(px - 6, MID + 60); x.closePath(); x.fill();
    x.beginPath(); x.moveTo(px, MID - 54); x.lineTo(px + 6, MID - 60); x.lineTo(px, MID - 64); x.lineTo(px - 6, MID - 60); x.closePath(); x.fill();
  }

  // rastro (para dar ideia de velocidade) e o alvo
  const trail = o.trail ?? [];
  trail.forEach((p, i) => {
    const a = 0.1 + 0.12 * i;
    x.save(); x.globalAlpha = a; x.strokeStyle = '#fff'; x.lineWidth = 16; x.lineCap = 'round';
    x.beginPath(); x.moveTo(xOf(p), MID); x.lineTo(xOf(o.pos), MID); x.stroke(); x.restore();
    drawTarget(x, xOf(p), MID, 28, a + 0.05);
  });
  glow(x, xOf(o.pos), MID, 80, '#ff6b4a', 0.28);
  drawTarget(x, xOf(o.pos), MID, 38, 1);
  drawCrosshair(x, xOf(50), MID, o.locked);

  // cabeçalho: título e os raios da velocidade
  x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `42px ${TITLE}`; x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 8;
  x.fillText(o.title ?? `Disparo ${o.index + 1}/${T.SHOTS.length}`, 28, 56); x.shadowBlur = 0;
  if (o.index !== undefined) {
    for (let i = 0; i < T.SHOTS.length; i++) bolt(x, W - 150 + i * 26, 40, 1.5, i <= o.index ? GOLD : 'rgba(255,255,255,.22)');
    x.fillStyle = 'rgba(255,255,255,.7)'; x.font = `bold 15px ${BODY}`; x.textAlign = 'right'; x.fillText('velocidade', W - 150 - 20, 45);
  }
  if (o.locked && o.showLabel !== false) {
    x.textAlign = 'center'; x.font = `44px ${TITLE}`; x.lineWidth = 6; x.strokeStyle = 'rgba(10,30,12,.9)'; x.strokeText('NA MIRA!', W / 2, MID - 84);
    x.fillStyle = LOCK; x.fillText('NA MIRA!', W / 2, MID - 84);
  }
  x.textAlign = 'center'; x.font = `bold 20px ${BODY}`; x.fillStyle = 'rgba(255,255,255,.9)'; x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 5;
  x.fillText(o.hint ?? 'Aperte DISPARAR quando o alvo encaixar na mira', W / 2, H - 22); x.shadowBlur = 0;
  if (o.progress != null) { // quanto falta para o alvo ir embora
    x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(26, H - 9, W - 52, 5);
    x.fillStyle = GOLD; x.fillRect(26, H - 9, (W - 52) * Math.max(0, 1 - o.progress), 5);
  }
}

// Um quadro do disparo `index` (0 a 4), no quadro `k` da volta do alvo
async function renderFrame(shot, k, index) {
  const c = createCanvas(W, H), x = c.getContext('2d');
  const pos = T.position(shot, k);
  const trail = [k - 2, k - 1].filter(i => i >= 0).map(i => T.position(shot, i)).filter(p => Math.abs(pos - p) < 60);
  await drawScene(x, { n: shot.n, pos, trail, locked: T.distance(shot, k) === 0, index, progress: k / (shot.frames - 1) });
  return new AttachmentBuilder(c.toBuffer('image/jpeg', 84), { name: 'alvo.jpg' });
}

module.exports = { renderFrame, drawScene, drawTarget, W, H, MID, xOf, GOLD, LOCK };
