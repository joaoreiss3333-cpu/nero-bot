// Cerimônia dos Grimórios (/cerimonia): sorteia o grimório (pela chance da raridade) e o trevo de uma vez, e desenha
// a roleta animada (GIF) que mostra o sorteio, mais a imagem final com o resultado.
const { createCanvas } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
require('./image'); // registra a fonte Lilita One
const C = require('./config');
const { grimoires, RARITIES } = require('./grimoires');

const FONT = 'Lilita One';
const W = 480;
const H = 270;

// Cor de cada raridade (roleta, imagem final e borda do container)
const RARITY_COLORS = { comum: '#b8c0cc', raro: '#4aa3ff', epico: '#b56cff', lendario: '#ffb020', mitico: '#ff4d6d' };
const rarityHex = rarity => parseInt(RARITY_COLORS[rarity].slice(1), 16);

const chanceOf = rarity => parseFloat(RARITIES[rarity].chance.replace(',', '.')) / 100;

// Sorteio ponderado: { chave: peso } -> chave
function pickWeighted(weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (const [key, weight] of Object.entries(weights)) {
    if ((roll -= weight) < 0) return key;
  }
  return Object.keys(weights).at(-1);
}

// Raridade pela chance dela; dentro da raridade, todos os grimórios têm a mesma chance
// `exclude`: id que não pode sair (o spin nunca devolve o grimório que o jogador já tem)
function rollGrimoire(exclude) {
  const rarity = pickWeighted(Object.fromEntries(Object.keys(RARITIES).map(r => [r, chanceOf(r)])));
  const pool = Object.values(grimoires).filter(g => g.rarity === rarity && g.id !== exclude);
  if (!pool.length) return rollGrimoire(exclude);
  return pool[Math.floor(Math.random() * pool.length)];
}

const rollClovers = () => Number(pickWeighted(C.CLOVER_CHANCES));

// Frase de cada trevo no resultado da cerimônia e do spin de trevo
const CLOVER_LINES = {
  3: 'Um trevo de três folhas: fé, esperança e amor, como a maioria dos magos.',
  4: 'Um trevo de **quatro folhas**! A quarta folha traz sorte, e as magias do seu grimório ficam mais fortes.',
  5: 'Um trevo de **cinco folhas**... *dizem que nos grimórios de cinco folhas habita um demônio.* As magias do seu grimório ficam mais fortes.',
};

// ---- Desenho ----

const LEFT = { x: 20, y: 74, w: 300, h: 140 };   // roleta do grimório
const WIDE = { x: 60, y: 74, w: 360, h: 140 };   // roleta do grimório sozinha (spin de grimório)
const SOLO = { x: 150, y: 74, w: 180, h: 140 };  // roleta do trevo sozinha (spin de trevo)
const RIGHT = { x: 336, y: 74, w: 124, h: 140 }; // roleta do trevo
const ITEM = 46;                                  // altura de cada item das roletas
const CLOVER_COLORS = { 3: '#3fbf5a', 4: '#2fd08a', 5: '#3a3a48' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Trevo de `n` folhas desenhado com corações (o de 5 é escuro, com brilho vermelho)
function drawClover(ctx, cx, cy, size, n) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = n === 5 ? '#1a1a1f' : '#2a7a3a';
  ctx.lineWidth = size * 0.12;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(size * 0.25, size * 0.6, size * 0.1, size * 0.95);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate((Math.PI * 2 * i) / n - Math.PI / 2);
    ctx.translate(size * 0.5, 0);
    ctx.rotate(Math.PI / 2);
    const s = size * 0.68;
    ctx.beginPath(); // coração apontando para o centro
    ctx.moveTo(0, s * 0.45);
    ctx.bezierCurveTo(-s * 0.9, -s * 0.1, -s * 0.45, -s * 0.85, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.45, -s * 0.85, s * 0.9, -s * 0.1, 0, s * 0.45);
    ctx.fillStyle = CLOVER_COLORS[n];
    ctx.fill();
    if (n === 5) { ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.restore();
  }
  ctx.restore();
}

function background(ctx, glow, gBox, cBox) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d0906');
  g.addColorStop(1, '#2a1a0e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Estantes ao fundo (linhas e lombadas apagadas)
  ctx.globalAlpha = 0.12;
  for (let row = 0; row < 6; row++) {
    const y = 18 + row * 46;
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(0, y + 38, W, 3);
    for (let x = (row * 13) % 17; x < W; x += 11 + ((x * 7 + row) % 9)) {
      ctx.fillStyle = ['#7a3b22', '#5b3a1e', '#8a6a3a', '#3e2a18'][(x + row) % 4];
      ctx.fillRect(x, y + 6 + ((x + row) % 7), 8, 32 - ((x + row) % 7));
    }
  }
  ctx.globalAlpha = 1;
  if (glow) {
    const r = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.6);
    r.addColorStop(0, `${glow}55`);
    r.addColorStop(1, `${glow}00`);
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `22px "${FONT}"`;
  ctx.fillStyle = '#e8c97a';
  ctx.fillText('TORRE DOS GRIMÓRIOS', W / 2, 26);
  ctx.font = `13px "${FONT}"`;
  ctx.fillStyle = '#b59a68';
  if (gBox) ctx.fillText('GRIMÓRIO', gBox.x + gBox.w / 2, gBox.y - 12);
  if (cBox) ctx.fillText('TREVO', cBox.x + cBox.w / 2, cBox.y - 12);
}

// Uma roleta: `items` desenhados por `drawItem`, rolada até `offset` (em pixels); `stopped` acende a moldura
function reel(ctx, box, items, offset, drawItem, highlight) {
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.fillStyle = 'rgba(8,5,3,0.82)';
  ctx.fill();
  ctx.clip();
  const center = box.y + box.h / 2;
  const first = Math.max(0, Math.floor(offset / ITEM) - 2);
  for (let i = first; i < Math.min(items.length, first + 6); i++) {
    const y = center + i * ITEM - offset;
    drawItem(items[i], box.x + box.w / 2, y);
  }
  // Sombra em cima e embaixo
  for (const [y0, y1] of [[box.y, box.y + 40], [box.y + box.h, box.y + box.h - 40]]) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(8,5,3,1)');
    g.addColorStop(1, 'rgba(8,5,3,0)');
    ctx.fillStyle = g;
    ctx.fillRect(box.x, Math.min(y0, y1), box.w, 40);
  }
  ctx.restore();
  // Janela do centro
  roundRect(ctx, box.x + 4, center - ITEM / 2, box.w - 8, ITEM, 8);
  ctx.lineWidth = highlight ? 3 : 2;
  ctx.strokeStyle = highlight ?? '#e8c97a';
  ctx.stroke();
  roundRect(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#6b4a2a';
  ctx.stroke();
}

const drawName = ctx => (g, x, y) => {
  ctx.font = `${g.name.length > 14 ? 20 : 24}px "${FONT}"`;
  ctx.fillStyle = RARITY_COLORS[g.rarity];
  ctx.fillText(g.name, x, y);
};
const drawLeaves = ctx => (n, x, y) => {
  drawClover(ctx, x - 26, y - 3, 17, n);
  ctx.font = `20px "${FONT}"`;
  ctx.fillStyle = n === 5 ? '#ff6b5b' : '#d8f5d0';
  ctx.fillText(`${n}`, x + 18, y);
};

const easeOut = t => 1 - (1 - t) ** 4;
const shuffle = arr => arr.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// Sequência da roleta: `count` itens aleatórios terminando no resultado
function strip(pool, result, count) {
  const out = [];
  while (out.length < count - 1) out.push(...shuffle(pool));
  return [...out.slice(0, count - 1), result];
}

function frame(ctx, state) {
  const { grimoire, clovers, names, leaves, gOff, cOff, done } = state;
  const cloverColor = clovers === 5 ? '#c0392b' : CLOVER_COLORS[clovers];
  const color = done ? (grimoire ? RARITY_COLORS[grimoire.rarity] : cloverColor) : null;
  const box = !grimoire ? null : clovers ? LEFT : WIDE; // roleta do grimório (nenhuma no spin de trevo)
  const cBox = !clovers ? null : grimoire ? RIGHT : SOLO; // roleta do trevo (nenhuma no spin de grimório)
  background(ctx, color, box, cBox);
  if (box) reel(ctx, box, names, gOff, drawName(ctx), state.gDone ? RARITY_COLORS[grimoire.rarity] : null);
  if (cBox) reel(ctx, cBox, leaves, cOff, drawLeaves(ctx), state.cDone ? cloverColor : null);
  if (box && state.gDone) {
    ctx.font = `18px "${FONT}"`;
    ctx.fillStyle = RARITY_COLORS[grimoire.rarity];
    ctx.fillText(`${RARITIES[grimoire.rarity].name.toUpperCase()} · ${RARITIES[grimoire.rarity].chance}`, box.x + box.w / 2, box.y + box.h + 22);
  }
  if (cBox && state.cDone) {
    ctx.font = `${grimoire ? 15 : 18}px "${FONT}"`;
    ctx.fillStyle = clovers === 5 ? '#ff6b5b' : '#9fe0a8';
    ctx.fillText(`${clovers} FOLHAS`, cBox.x + cBox.w / 2, cBox.y + cBox.h + 22);
  }
}

// Renderiza a roleta (sem `clovers`, só a do grimório: spin de grimório; sem `grimoire`, só a do trevo: spin de trevo). Retorna { gif: Buffer (animação, roda uma vez), png: Buffer (o quadro final) }.
function renderCeremony(grimoire, clovers) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const names = grimoire ? strip(Object.values(grimoires), grimoire, 34) : [];
  const leaves = clovers ? strip([3, 3, 3, 4, 4, 5], clovers, 22) : [];
  const G_FRAMES = grimoire ? 60 : 0;
  const C_FRAMES = !clovers ? G_FRAMES : grimoire ? 78 : 60;
  const gif = GIFEncoder();
  const frames = [];
  for (let f = 0; f <= C_FRAMES; f++) {
    const gt = G_FRAMES ? Math.min(1, f / G_FRAMES) : 1;
    const ct = Math.min(1, f / C_FRAMES);
    frame(ctx, {
      grimoire, clovers, names, leaves,
      gOff: easeOut(gt) * (names.length - 1) * ITEM,
      cOff: easeOut(ct) * (leaves.length - 1) * ITEM,
      gDone: gt >= 1, cDone: ct >= 1, done: ct >= 1 && gt >= 1,
    });
    frames.push({ data: new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data), delay: f === C_FRAMES ? 6000 : G_FRAMES && f === G_FRAMES ? 500 : 50 });
  }
  // Paleta única tirada de alguns quadros (inclui o final, com as cores do resultado)
  const sample = [frames[0], frames[G_FRAMES], frames[frames.length - 1]];
  const all = new Uint8ClampedArray(sample.length * W * H * 4);
  sample.forEach((s, i) => all.set(s.data, i * W * H * 4));
  const palette = quantize(all, 256);
  frames.forEach((s, i) => gif.writeFrame(applyPalette(s.data, palette), W, H, i ? { delay: s.delay } : { palette, delay: s.delay, repeat: -1 }));
  gif.finish();
  return { gif: Buffer.from(gif.bytes()), png: canvas.toBuffer('image/png') };
}

module.exports = { rollGrimoire, rollClovers, renderCeremony, rarityHex, RARITY_COLORS, CLOVER_LINES };
