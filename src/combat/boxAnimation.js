// Animação do /abrir: o baú treme, se abre num clarão e as peças saem voando, uma de cada vez.
// Arte dos baús em assets/caixas (<rank>.png fechado e <rank>_aberta.png) e das peças em assets/roupas.
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
require('./art'); // registra as fontes
const { encodeGif, RARITY_COLORS } = require('./ceremony');
const { BOXES, boxName } = require('./boxes');
const { getItem, RARITIES } = require('./items');

const FONT = 'Pirata One';
const W = 480;
const H = 400;
const ORDER = ['comum', 'raro', 'epico', 'lendario', 'mitico'];
const RARE = ORDER.indexOf('epico'); // daqui para cima a peça ganha mais suspense e raios

// Onde o baú fica parado e onde cada carta pousa
const CHEST = { x: W / 2, y: 318, size: 136 }; // o pé do baú fica dentro do filete dourado
const CARD = 138;
const SLOTS = [86, 240, 394].map(x => ({ x, y: 122 }));

const art = (...file) => {
  const full = path.join(__dirname, '..', '..', 'assets', ...file);
  return fs.existsSync(full) ? loadImage(full) : null;
};

const clamp = t => Math.max(0, Math.min(1, t));
const easeOut = t => 1 - (1 - t) ** 3;
const easeBack = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; // passa um pouco do ponto e volta
const hex = n => `#${n.toString(16).padStart(6, '0')}`;

function glow(ctx, x, y, radius, color, alpha = 1) {
  if (alpha <= 0 || radius <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, `${color}00`);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

// Raios de luz girando em volta de um ponto
function rays(ctx, x, y, radius, color, angle, alpha, count = 10) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.rotate(Math.PI * 2 / count);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(radius, -radius * 0.09);
    ctx.lineTo(radius, radius * 0.09);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function sparks(ctx, x, y, spread, color, t, count = 14) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = clamp(1 - t);
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const d = spread * easeOut(t) * (0.55 + (i % 4) * 0.15);
    const s = 5 * (1 - t) + 1;
    ctx.save();
    ctx.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + 24 * t * t);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  }
  ctx.restore();
}

function background(ctx, key) {
  const color = hex(BOXES[key].color);
  ctx.fillStyle = '#100b0a';
  ctx.fillRect(0, 0, W, H);
  glow(ctx, W / 2, H, H, color, 0.3);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `26px "${FONT}"`;
  ctx.fillStyle = '#f2d58b';
  ctx.fillText(boxName(key).toUpperCase(), W / 2, 24);
  // o mesmo filete dourado das outras imagens do bot
  ctx.beginPath(); ctx.roundRect(3, 3, W - 6, H - 6, 8);
  ctx.lineWidth = 2; ctx.strokeStyle = '#d6ab4e'; ctx.stroke();
}

// Baú com a base em `y + size/2`; `tilt` em radianos; `squash` achata (antes de abrir)
function chest(ctx, image, { x = CHEST.x, y = CHEST.y, size = CHEST.size, tilt = 0, squash = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y + size / 2);
  ctx.rotate(tilt);
  ctx.scale(1 + squash, 1 - squash);
  if (image) ctx.drawImage(image, -size / 2, -size, size, size);
  ctx.restore();
}

// Quebra o nome em até 2 linhas que caibam na largura
function wrap(ctx, label, width) {
  const lines = [''];
  for (const word of label.split(' ')) {
    const test = `${lines.at(-1)} ${word}`.trim();
    if (ctx.measureText(test).width <= width || !lines.at(-1)) lines[lines.length - 1] = test;
    else lines.push(word);
  }
  return lines.slice(0, 2);
}

// Uma peça no centro (x, y): a arte (que já tem a moldura da raridade)
function card(ctx, piece, x, y, scale = 1, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.shadowColor = RARITY_COLORS[piece.item.rarity];
  ctx.shadowBlur = 18;
  if (piece.image) ctx.drawImage(piece.image, -CARD / 2, -CARD / 2, CARD, CARD);
  ctx.restore();
}

function caption(ctx, piece, slot) {
  const color = RARITY_COLORS[piece.item.rarity];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 14px "Alegreya Sans"';
  ctx.fillStyle = '#f4ead2';
  const lines = wrap(ctx, piece.item.name, CARD + 8);
  lines.forEach((line, i) => ctx.fillText(line, slot.x, slot.y + CARD / 2 + 16 + i * 17));
  ctx.font = `16px "${FONT}"`;
  ctx.fillStyle = color;
  ctx.fillText(RARITIES[piece.item.rarity].name.toUpperCase(), slot.x, slot.y + CARD / 2 + 20 + lines.length * 17);
}

// As peças que já pousaram
function landed(ctx, pieces, count, time) {
  for (let i = 0; i < count; i++) {
    const p = pieces[i];
    const slot = SLOTS[i];
    const rank = ORDER.indexOf(p.item.rarity);
    if (rank >= RARE) rays(ctx, slot.x, slot.y, 100, RARITY_COLORS[p.item.rarity], time * 0.05, 0.2 + 0.06 * (rank - RARE));
    card(ctx, p, slot.x, slot.y);
    caption(ctx, p, slot);
  }
}

// `pieceIds`: os ids das peças sorteadas. Retorna { gif (roda uma vez), png (o quadro final), duration (ms até parar) }.
async function renderBoxOpening(key, pieceIds) {
  const [closed, open, ...images] = await Promise.all([
    art('caixas', `${key}.png`), art('caixas', `${key}_aberta.png`), ...pieceIds.map(id => art('roupas', `${id}.png`)),
  ]);
  // Da mais comum para a mais rara: a melhor fica por último
  const pieces = pieceIds.map((id, i) => ({ item: getItem(id), image: images[i] }))
    .sort((a, b) => ORDER.indexOf(a.item.rarity) - ORDER.indexOf(b.item.rarity));
  const best = RARITY_COLORS[pieces.at(-1).item.rarity];
  const color = hex(BOXES[key].color);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const frames = [];
  const shot = delay => frames.push({ data: new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data), delay });
  let time = 0;
  const draw = (delay, fn) => {
    background(ctx, key);
    fn();
    time++;
    shot(delay);
  };
  const middle = { y: 210, size: 230 }; // o baú maior, no meio, antes de abrir

  // 1. O baú cai e treme cada vez mais, com a luz escapando na cor da melhor peça
  for (let f = 0; f < 7; f++) {
    const t = f / 6;
    draw(60, () => chest(ctx, closed, { ...middle, y: -130 + (middle.y + 130) * t * t, squash: f === 6 ? 0.08 : 0 }));
  }
  for (let f = 0; f < 18; f++) {
    const t = f / 17;
    draw(60, () => {
      rays(ctx, W / 2, middle.y, 90 + 140 * t, t > 0.55 ? best : color, time * 0.07, 0.3 * t);
      glow(ctx, W / 2, middle.y, 70 + 110 * t, t > 0.55 ? best : color, t);
      chest(ctx, closed, { ...middle, tilt: Math.sin(f * 2.1) * 0.11 * t, squash: f > 14 ? 0.05 * (f - 14) : 0 });
    });
  }
  // 2. Clarão: o baú abre e desce para o lugar dele
  for (let f = 0; f < 9; f++) {
    const t = f / 8;
    draw(f === 0 ? 120 : 50, () => {
      const at = { y: middle.y + (CHEST.y - middle.y) * easeOut(t), size: middle.size + (CHEST.size - middle.size) * easeOut(t) };
      rays(ctx, W / 2, at.y - 30, 330, best, time * 0.04, 0.4 * (1 - t));
      chest(ctx, open, { ...at, squash: -0.12 * (1 - t) });
      sparks(ctx, W / 2, at.y - 30, 230, best, t, 26);
      glow(ctx, W / 2, at.y - 20, 480, '#ffffff', 1 - easeOut(t));
    });
  }
  // 3. Uma peça de cada vez: sai de dentro do baú, voa até o lugar e brilha
  pieces.forEach((piece, i) => {
    const slot = SLOTS[i];
    const rarity = RARITY_COLORS[piece.item.rarity];
    const rank = ORDER.indexOf(piece.item.rarity);
    const from = { x: CHEST.x, y: CHEST.y - 20 };
    const scene = extra => () => {
      landed(ctx, pieces, i, time);
      glow(ctx, from.x, from.y, 110, rarity, 0.8);
      chest(ctx, open);
      extra();
    };
    // Suspense das peças raras: o baú pulsa na cor da raridade antes de soltar
    const wait = rank >= RARE ? 6 + 3 * (rank - RARE) : 0;
    for (let f = 0; f < wait; f++) {
      draw(70, () => {
        scene(() => {})();
        rays(ctx, from.x, from.y, 120 + 8 * f, rarity, time * 0.12, 0.16 + 0.2 * (f / wait));
        glow(ctx, from.x, from.y, 90 + 40 * (f % 2), rarity);
      });
    }
    for (let f = 1; f <= 8; f++) {
      const t = f / 8;
      draw(50, scene(() => {
        const x = from.x + (slot.x - from.x) * easeOut(t);
        const y = from.y + (slot.y - from.y) * easeOut(t) - Math.sin(Math.PI * t) * 46;
        glow(ctx, x, y, 90, rarity, 0.7);
        card(ctx, piece, x, y, 0.2 + 0.8 * easeBack(t), (1 - t) * (i === 0 ? -0.6 : 0.6));
      }));
    }
    for (let f = 1; f <= 5; f++) {
      const t = f / 5;
      draw(f === 5 ? 320 : 60, scene(() => {
        glow(ctx, slot.x, slot.y, 140, rarity, 1 - t);
        if (rank >= RARE) rays(ctx, slot.x, slot.y, 110, rarity, time * 0.05, 0.25);
        card(ctx, piece, slot.x, slot.y, 1 + 0.08 * (1 - t));
        caption(ctx, piece, slot);
        sparks(ctx, slot.x, slot.y, 110, rarity, t);
      }));
    }
  });
  // 4. Quadro final: as três peças e o baú aberto
  draw(6000, () => {
    glow(ctx, CHEST.x, CHEST.y - 20, 110, best, 0.6);
    chest(ctx, open);
    landed(ctx, pieces, pieces.length, time);
  });

  const sample = [...frames.filter((_, i) => i % 7 === 0), frames.at(-1)];
  const gif = encodeGif(frames, sample, W, H);
  const duration = frames.slice(0, -1).reduce((ms, f) => ms + f.delay, 0);
  return { gif, png: canvas.toBuffer('image/png'), duration };
}

module.exports = { renderBoxOpening };
