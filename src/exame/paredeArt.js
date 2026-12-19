// Imagem da 3ª fase do exame: a parede de cada candidato, feita de blocos (assets/exame/parede/*.png). O bloco ferido
// escurece e racha, o que caiu vira poeira e pedrinhas. Se alguma peça não existir, desenha um bloco simples no lugar.
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const { BODY, TITLE } = require('../combat/art');
const W = require('./parede');

const DIR = path.join(__dirname, '..', '..', 'assets', 'exame');
const sprites = {};
const sprite = name => (sprites[name] ??= loadImage(path.join(DIR, 'parede', `${name}.png`)).catch(() => null));
let arena;
const loadArena = () => (arena ??= loadImage(path.join(DIR, 'arena.jpg')).catch(() => null));
const COLORS = ['#3b8fe0', '#e0453b', '#3fb950', '#e3b341', '#a371f7', '#f778ba', '#39c5cf', '#ff9248'];

// Desenho de reserva de um bloco (sem arte)
function plainBlock(x, px, py, s, kind) {
  const fill = { bloco: '#8a7a68', armadura: '#6d7f99', fraco: '#c98f3a' }[kind];
  x.fillStyle = fill; x.strokeStyle = '#111'; x.lineWidth = Math.max(2, s / 18);
  x.beginPath(); x.roundRect(px + 2, py + 2, s - 4, s - 4, s / 10); x.fill(); x.stroke();
  if (kind === 'fraco') { x.fillStyle = '#ffe27a'; x.font = `${s * 0.5}px ${BODY}`; x.textAlign = 'center'; x.fillText('★', px + s / 2, py + s * 0.65); }
  if (kind === 'armadura') { x.strokeStyle = '#9fd0ff'; x.strokeRect(px + s * 0.2, py + s * 0.2, s * 0.6, s * 0.6); }
}

// Rachaduras de um bloco ferido: mais linhas quanto mais dano (sempre as mesmas para o mesmo bloco, sem tremer entre imagens)
function cracks(x, px, py, s, damage, seed) {
  const n = Math.ceil(damage * 4);
  x.strokeStyle = 'rgba(10,5,5,.85)'; x.lineWidth = Math.max(1.5, s / 30); x.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    let cx = px + s * (0.3 + ((seed * 7 + k * 31) % 40) / 100), cy = py + s * (0.25 + ((seed * 11 + k * 17) % 40) / 100);
    x.beginPath(); x.moveTo(cx, cy);
    for (let j = 0; j < 3; j++) { cx += s * (((seed + k * 5 + j * 13) % 21) - 10) / 70; cy += s * (0.1 + ((seed + k + j * 7) % 8) / 80); x.lineTo(cx, cy); }
    x.stroke();
  }
}

function rubble(x, px, py, s, seed) {
  x.fillStyle = 'rgba(190,170,140,.55)';
  for (let k = 0; k < 5; k++) {
    const rx = px + s * (0.15 + ((seed * 13 + k * 23) % 70) / 100), ry = py + s * (0.7 + ((seed + k * 9) % 22) / 100), r = s * (0.04 + (k % 3) * 0.015);
    x.beginPath(); x.arc(rx, ry, r, 0, 7); x.fill();
  }
}

// Desenha os blocos de UMA parede com o canto de cima à esquerda em (left, top). `sp`: as peças carregadas (loadSprites)
function drawBlocks(x, wall, left, top, tile, sp) {
  wall.blocks.forEach((b, k) => {
    const px = left + (k % W.COLS) * tile, py = top + Math.floor(k / W.COLS) * tile;
    if (b.hp <= 0) { rubble(x, px, py, tile, k); return; }
    const kind = k === wall.mark ? 'fraco' : b.armored ? 'armadura' : 'bloco';
    const img = { fraco: sp.fraco, armadura: sp.armadura, bloco: sp.bloco }[kind];
    if (img) x.drawImage(img, px + 1, py + 1, tile - 2, tile - 2); else plainBlock(x, px, py, tile, kind);
    const damage = 1 - b.hp / W.BLOCK_HP;
    if (damage > 0) {
      x.fillStyle = `rgba(20,8,8,${(damage * 0.45).toFixed(2)})`; x.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      cracks(x, px, py, tile, damage, k + 1);
    }
  });
}
const loadSprites = async () => { const [bloco, armadura, fraco] = await Promise.all([sprite('bloco'), sprite('bloco-armadura'), sprite('bloco-fraco')]); return { bloco, armadura, fraco }; };

// `players`: [{ name, wall }], `label`: título no canto. Devolve um AttachmentBuilder (parede.png)
async function renderBoard(players, label) {
  const n = players.length, cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
  const rows = Math.ceil(n / cols), WIDTH = 1200, PAD = 24, TOP = 80;
  const cellW = (WIDTH - PAD * 2) / cols, tile = Math.min(110, Math.floor((cellW - 24) / W.COLS));
  const wallW = tile * W.COLS, wallH = tile * W.ROWS, cellH = wallH + 56;
  const height = TOP + rows * cellH + PAD;
  const c = createCanvas(WIDTH, height), x = c.getContext('2d');
  const bg = await loadArena();
  if (bg) x.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, WIDTH, height);
  else { x.fillStyle = '#2a2140'; x.fillRect(0, 0, WIDTH, height); }
  x.fillStyle = 'rgba(12,8,24,.72)'; x.fillRect(0, 0, WIDTH, height);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `38px ${TITLE}`; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8; x.fillText(label, PAD, 54); x.shadowBlur = 0;
  const sp = await loadSprites();

  players.forEach((p, i) => {
    const left = PAD + (i % cols) * cellW + (cellW - wallW) / 2, top = TOP + Math.floor(i / cols) * cellH;
    const color = COLORS[i % COLORS.length], wall = p.wall;
    // fundo da parede (o vão por onde se vê o que caiu)
    x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(left - 6, top - 6, wallW + 12, wallH + 12, 8); x.fill();
    drawBlocks(x, wall, left, top, tile, sp);
    if (wall.hold > 0) { x.strokeStyle = 'rgba(150,200,255,.8)'; x.lineWidth = 3; x.setLineDash([8, 6]); x.strokeRect(left - 6, top - 6, wallW + 12, wallH + 12); x.setLineDash([]); }
    // nome e quanto da parede já caiu
    const pct = W.wallPercent(wall), name = p.name.length > 16 ? p.name.slice(0, 15) + '…' : p.name;
    x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `${Math.max(16, Math.min(22, tile * 0.22))}px ${BODY}`;
    x.fillText(name, left, top + wallH + 28);
    x.textAlign = 'right'; x.fillStyle = pct >= 100 ? '#7be07b' : color; x.fillText(`${pct}%`, left + wallW, top + wallH + 28);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(left, top + wallH + 36, wallW, 6);
    x.fillStyle = color; x.fillRect(left, top + wallH + 36, wallW * Math.min(1, pct / 100), 6);
  });
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'parede.png' });
}

module.exports = { renderBoard, drawBlocks, loadSprites, loadArena };
