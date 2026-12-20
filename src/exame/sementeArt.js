// Imagem da 4ª fase do exame: o painel de cada candidato com a semente no estágio em que ela está (assets/exame/semente/estagioN.png).
// Se alguma imagem não existir, desenha um montinho com uma planta simples no lugar.
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const { BODY, TITLE } = require('../combat/art');
const S = require('./semente');
const { loadArena } = require('./paredeArt');

const DIR = path.join(__dirname, '..', '..', 'assets', 'exame', 'semente');
const sprites = {};
const sprite = n => (sprites[n] ??= loadImage(path.join(DIR, `estagio${n + 1}.png`)).catch(() => null));
const COLORS = ['#3b8fe0', '#e0453b', '#3fb950', '#e3b341', '#a371f7', '#f778ba', '#39c5cf', '#ff9248'];

// Reserva: um montinho de terra e uma plantinha que cresce com o estágio
function plain(x, left, top, s, stage) {
  x.fillStyle = '#6b4a2b'; x.beginPath(); x.ellipse(left + s / 2, top + s * 0.82, s * 0.36, s * 0.13, 0, 0, 7); x.fill();
  const h = s * (0.06 + stage * 0.12);
  x.strokeStyle = '#3f9a3f'; x.lineWidth = Math.max(3, s / 30); x.lineCap = 'round';
  x.beginPath(); x.moveTo(left + s / 2, top + s * 0.82); x.lineTo(left + s / 2, top + s * 0.82 - h); x.stroke();
  if (stage > 0) { x.fillStyle = '#4fbf4f'; x.beginPath(); x.arc(left + s / 2, top + s * 0.82 - h, s * (0.04 + stage * 0.025), 0, 7); x.fill(); }
}

// `players`: [{ name, growth, round }] (round = o que a rodada sorteou para a planta, ou nada: vira a etiqueta com a parte fraca), `label`: título no canto. Devolve um AttachmentBuilder (semente.png)
async function renderBoard(players, label) {
  const n = players.length, cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
  const rows = Math.ceil(n / cols), WIDTH = 1200, PAD = 24, TOP = 80;
  const cellW = (WIDTH - PAD * 2) / cols, tile = Math.min(220, Math.floor(cellW - 24)), cellH = tile + 60;
  const height = TOP + rows * cellH + PAD;
  const c = createCanvas(WIDTH, height), x = c.getContext('2d');
  const bg = await loadArena();
  if (bg) x.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, WIDTH, height);
  else { x.fillStyle = '#2a2140'; x.fillRect(0, 0, WIDTH, height); }
  x.fillStyle = 'rgba(12,8,24,.72)'; x.fillRect(0, 0, WIDTH, height);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `38px ${TITLE}`; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8; x.fillText(label, PAD, 54); x.shadowBlur = 0;
  const imgs = await Promise.all(S.STAGES.map((_, i) => sprite(i)));

  players.forEach((p, i) => {
    const left = PAD + (i % cols) * cellW + (cellW - tile) / 2, top = TOP + Math.floor(i / cols) * cellH;
    const color = COLORS[i % COLORS.length], stage = S.stageOf(p.growth);
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(left - 6, top - 6, tile + 12, tile + 12, 10); x.fill();
    x.strokeStyle = color; x.lineWidth = 3; x.beginPath(); x.roundRect(left - 6, top - 6, tile + 12, tile + 12, 10); x.stroke();
    if (imgs[stage]) x.drawImage(imgs[stage], left, top, tile, tile); else plain(x, left, top, tile, stage);
    if (p.round && !p.done) { // a etiqueta com o sinal da parte fraca, em cima da planta
      const t = p.round.tag; x.font = `${Math.max(14, Math.min(20, tile * 0.09))}px ${BODY}`;
      const w = x.measureText(t).width + 16; x.fillStyle = 'rgba(160,40,30,.92)'; x.beginPath(); x.roundRect(left + 4, top + 4, w, 26, 8); x.fill();
      x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(t, left + 12, top + 22);
    }
    const name = p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name, pct = Math.round(p.growth / S.GROWTH_MAX * 100);
    x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `${Math.max(16, Math.min(22, tile * 0.1))}px ${BODY}`;
    x.fillText(name, left, top + tile + 28);
    x.textAlign = 'right'; x.fillStyle = pct >= 100 ? '#7be07b' : color; x.fillText(S.STAGES[stage].name, left + tile, top + tile + 28);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(left, top + tile + 36, tile, 6);
    x.fillStyle = color; x.fillRect(left, top + tile + 36, tile * Math.min(1, pct / 100), 6);
  });
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'semente.png' });
}

module.exports = { renderBoard };
