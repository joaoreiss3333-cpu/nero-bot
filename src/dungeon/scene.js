// Imagens montadas na hora para as salas da masmorra: as portas lado a lado (com número e pista) e as criaturas que surgem.
// A arte de cada porta e criatura fica em assets/dungeons/<id>/. Sem a arte, o quadro sai num fundo liso (nada quebra).
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, drawCover } = require('../combat/art');

const ASSETS = path.join(__dirname, '..', '..', 'assets', 'dungeons');
const cache = new Map(); // arquivo -> Promise<Image | null>
const load = file => {
  if (!cache.has(file)) cache.set(file, loadImage(file).catch(() => null));
  return cache.get(file);
};

const INK = '#0b090a', GOLD = '#d6ab4e', PAPER = '#eadfc4';

// Quebra o texto em linhas que cabem em `width`
function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

const DARK = '#12100f', PAD = 14, GAP = 16;
const frame = (ctx, x, y, w, h, r = 18) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

// Quadros lado a lado, cada um num cartão de moldura dourada. items: [{ file, caption, number, zoom }]. Retorna { name, buffer }.
async function strip(name, items, { width = 1200, height = 640, captionSize = 42 } = {}) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, width, height);
  const w = (width - PAD * 2 - GAP * (items.length - 1)) / items.length, h = height - PAD * 2, y = PAD;

  for (const [i, item] of items.entries()) {
    const x = PAD + i * (w + GAP);
    const img = item.file && await load(item.file);
    ctx.save();
    frame(ctx, x, y, w, h); ctx.clip();
    ctx.fillStyle = '#241c1e'; ctx.fillRect(x, y, w, h);
    if (img) {
      const z = item.zoom ?? 1; // um leve zoom esconde as bordas da arte
      drawCover(ctx, img, x - (w * (z - 1)) / 2, y - (h * (z - 1)) / 2, w * z, h * z);
    }
    if (item.caption) {
      ctx.font = `bold ${captionSize}px ${BODY}`;
      const lines = wrap(ctx, item.caption, w - 44), step = captionSize + 4;
      const boxH = lines.length * step + 30, bottom = y + h;
      const g = ctx.createLinearGradient(0, bottom - boxH - 80, 0, bottom);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.45, 'rgba(0,0,0,0.78)'); g.addColorStop(1, 'rgba(0,0,0,0.94)');
      ctx.fillStyle = g;
      ctx.fillRect(x, bottom - boxH - 80, w, boxH + 80);
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = PAPER;
      lines.forEach((l, k) => ctx.fillText(l, x + w / 2, bottom - boxH + 8 + k * step));
    }
    ctx.restore();
    frame(ctx, x, y, w, h); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = GOLD; ctx.stroke();
    if (item.number) {
      ctx.beginPath(); ctx.arc(x + 52, y + 52, 36, 0, Math.PI * 2);
      ctx.fillStyle = GOLD; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke();
      ctx.font = `52px ${TITLE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK;
      ctx.fillText(String(item.number), x + 52, y + 55);
    }
  }
  return { name, buffer: await canvas.encode('jpeg', 90) };
}

// Cena de impacto, só para os momentos grandes: a arte na direita e o título enorme na esquerda.
// `people` ([{ name, avatar, note, fell }]): uma fileira de retratos embaixo, com uma nota curta (ex.: "+120 XP")
async function splash(name, { file, kicker, title, color = PAPER, people = [], gray = false }) {
  const width = 1200, height = 600;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, width, height);
  const img = file && await load(file);
  if (img) {
    const wide = img.width / img.height > 1.25; // paisagem cobre tudo; retrato fica inteiro na direita
    if (gray) ctx.filter = 'grayscale(1) brightness(0.6)';
    if (wide) drawCover(ctx, img, 0, 0, width, height);
    else drawCover(ctx, img, width - height * 1.1, 0, height * 1.1, height);
    ctx.filter = 'none';
    const from = wide ? 0 : width - height * 1.1;
    const g = ctx.createLinearGradient(from, 0, width, 0);
    g.addColorStop(0, wide ? 'rgba(18,16,15,0.92)' : 'rgba(18,16,15,1)'); g.addColorStop(wide ? 0.75 : 0.5, 'rgba(18,16,15,0)');
    ctx.fillStyle = g; ctx.fillRect(from, 0, width - from, height);
  }
  if (people.length) {
    const g = ctx.createLinearGradient(0, height - 270, 0, height);
    g.addColorStop(0, 'rgba(10,8,8,0)'); g.addColorStop(0.5, 'rgba(10,8,8,0.8)'); g.addColorStop(1, 'rgba(10,8,8,0.92)');
    ctx.fillStyle = g; ctx.fillRect(0, height - 270, width, 270);
  }

  // o título encolhe até caber em 3 linhas
  let size = 118, lines;
  const room = people.length ? 2 : 3;
  do { size -= 6; ctx.font = `${size}px ${TITLE}`; lines = wrap(ctx, title, 640); }
  while (size > 54 && (lines.length > room || lines.some(l => ctx.measureText(l).width > 640)));
  const block = lines.length * size, middle = people.length ? 205 : height / 2 + 20, top = middle - block / 2;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (kicker) {
    ctx.font = `bold 34px ${BODY}`; ctx.fillStyle = GOLD;
    ctx.fillText(kicker, 62, top - 22);
    ctx.fillRect(62, top + 2, 90, 4);
  }
  ctx.font = `${size}px ${TITLE}`;
  lines.forEach((l, i) => {
    const y = top + 20 + (i + 0.5) * size;
    ctx.lineWidth = 14; ctx.strokeStyle = INK; ctx.strokeText(l, 58, y);
    ctx.fillStyle = color; ctx.fillText(l, 58, y);
  });

  const slot = (width - 80) / Math.max(people.length, 3);
  people.forEach((p, i) => {
    const x = 60 + i * slot, cy = height - 92, r = 52;
    ctx.save();
    if (p.fell) ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.arc(x + r, cy, r + 4, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
    ctx.beginPath(); ctx.arc(x + r, cy, r, 0, Math.PI * 2); ctx.fillStyle = GOLD; ctx.fill();
    ctx.beginPath(); ctx.arc(x + r, cy, r - 5, 0, Math.PI * 2); ctx.clip();
    if (p.avatar) ctx.drawImage(p.avatar, x + 5, cy - r + 5, r * 2 - 10, r * 2 - 10);
    else {
      ctx.fillStyle = '#4a3f55'; ctx.fillRect(x, cy - r, r * 2, r * 2);
      ctx.font = `56px ${TITLE}`; ctx.textAlign = 'center'; ctx.fillStyle = PAPER; ctx.fillText(p.name.charAt(0).toUpperCase(), x + r, cy + 3);
    }
    ctx.restore();
    const tx = x + r * 2 + 16, max = slot - r * 2 - 28;
    let label = p.name, px = 36;
    ctx.textAlign = 'left';
    const set = () => { ctx.font = `bold ${px}px ${BODY}`; };
    set();
    while (ctx.measureText(label).width > max && px > 26) { px--; set(); }
    while (ctx.measureText(label).width > max && label.length > 2) label = `${label.replace(/…$/, '').slice(0, -1)}…`;
    ctx.fillStyle = PAPER; ctx.fillText(label, tx, p.note ? cy - 20 : cy);
    if (p.note) { ctx.font = `bold 32px ${BODY}`; ctx.fillStyle = GOLD; ctx.fillText(p.note, tx, cy + 22); }
  });
  ctx.lineWidth = 12; ctx.strokeStyle = INK; ctx.strokeRect(0, 0, width, height);
  frame(ctx, 14, 14, width - 28, height - 28, 12); ctx.lineWidth = 3; ctx.strokeStyle = GOLD; ctx.stroke();
  return { name, buffer: await canvas.encode('jpeg', 90) };
}

const bossImage = (dungeon, bossId) => splash('chefe.jpg', {
  file: path.join(ASSETS, dungeon.id, `${bossId}.png`), kicker: 'CHEFE DA MASMORRA', title: dungeon.enemies[bossId].name, color: '#e5484f',
});

const ENDINGS = {
  vitoria: { title: 'Masmorra vencida!', color: '#f2cf7a' },
  derrota: { title: 'A expedição fracassou', color: '#e5484f', gray: true },
  abandono: { title: 'Expedição abandonada', gray: true },
  fuga: { title: 'O grupo fugiu!' },
};
const endImage = (dungeon, outcome, people) => splash('fim.jpg', {
  file: path.join(ASSETS, dungeon.id, 'capa.jpg'), kicker: dungeon.name.toUpperCase(), people, ...ENDINGS[outcome],
});

// As portas de uma etapa. doors: [{ type, hint }]
const doorFile = (dungeon, { type, art }) => {
  const own = path.join(ASSETS, dungeon.id, `porta_${type}_${art}.jpg`);
  return fs.existsSync(own) ? own : path.join(ASSETS, dungeon.id, `porta_${type}.jpg`);
};
const doorsImage = (dungeon, doors) => strip('portas.jpg', doors.map((d, i) => ({
  file: doorFile(dungeon, d), number: i + 1, caption: d.hint, zoom: 1.08,
})));

// As criaturas de uma luta (uma de cada tipo, até 4). ids: ids de dungeon.enemies
// `books`: id -> nome do grimório que os daquele tipo estão usando
function foesImage(dungeon, ids, books = {}) {
  const unique = [...new Set(ids)].slice(0, 4);
  return strip('criaturas.jpg', unique.map(id => ({
    file: path.join(ASSETS, dungeon.id, `${id}.png`), caption: `${dungeon.enemies[id].name}${books[id] ? ` · ${books[id]}` : ''}${ids.filter(x => x === id).length > 1 ? ` ×${ids.filter(x => x === id).length}` : ''}`,
  })), { width: Math.min(1200, unique.length * 480), height: unique.length > 2 ? 420 : 480, captionSize: unique.length > 3 ? 32 : 38 }); // cada retrato é quadrado: a faixa acompanha o número deles para não cortar o rosto
}

module.exports = { doorsImage, foesImage, bossImage, endImage };
