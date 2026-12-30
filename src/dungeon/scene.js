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

// Uma faixa de quadros lado a lado. items: [{ file, caption, number }]. Retorna { name, buffer }.
async function strip(name, items, { width = 1200, height = 640, captionSize = 30 } = {}) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#15110f';
  ctx.fillRect(0, 0, width, height);
  const w = width / items.length;

  for (const [i, item] of items.entries()) {
    const x = i * w;
    const img = item.file && await load(item.file);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, 0, w, height); ctx.clip();
    if (img) {
      const z = item.zoom ?? 1; // um leve zoom esconde os cantos escuros de artes redondas
      drawCover(ctx, img, x - (w * (z - 1)) / 2, -(height * (z - 1)) / 2, w * z, height * z);
    }
    else { ctx.fillStyle = '#241c1e'; ctx.fillRect(x, 0, w, height); }

    if (item.caption) {
      ctx.font = `bold ${captionSize}px ${BODY}`;
      const lines = wrap(ctx, item.caption, w - 56);
      const boxH = lines.length * (captionSize + 6) + 44;
      const g = ctx.createLinearGradient(0, height - boxH - 40, 0, height);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,0.82)'); g.addColorStop(1, 'rgba(0,0,0,0.92)');
      ctx.fillStyle = g;
      ctx.fillRect(x, height - boxH - 40, w, boxH + 40);
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
      lines.forEach((l, k) => {
        const y = height - boxH + 14 + k * (captionSize + 6);
        ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.strokeText(l, x + w / 2, y);
        ctx.fillStyle = PAPER; ctx.fillText(l, x + w / 2, y);
      });
    }
    if (item.number) {
      ctx.beginPath(); ctx.arc(x + 54, 54, 36, 0, Math.PI * 2);
      ctx.fillStyle = GOLD; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke();
      ctx.font = `44px ${TITLE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK;
      ctx.fillText(String(item.number), x + 54, 57);
    }
    ctx.restore();
    if (i) { ctx.fillStyle = INK; ctx.fillRect(x - 3, 0, 6, height); }
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.strokeRect(0, 0, width, height);
  return { name, buffer: await canvas.encode('jpeg', 88) };
}

// As portas de uma etapa. doors: [{ type, hint }]
const doorFile = (dungeon, { type, art }) => {
  const own = path.join(ASSETS, dungeon.id, `porta_${type}_${art}.jpg`);
  return fs.existsSync(own) ? own : path.join(ASSETS, dungeon.id, `porta_${type}.jpg`);
};
const doorsImage = (dungeon, doors) => strip('portas.jpg', doors.map((d, i) => ({
  file: doorFile(dungeon, d), number: i + 1, caption: d.hint,
})));

// As criaturas de uma luta (uma de cada tipo, até 4). ids: ids de dungeon.enemies
// `books`: id -> nome do grimório que os daquele tipo estão usando
function foesImage(dungeon, ids, books = {}) {
  const unique = [...new Set(ids)].slice(0, 4);
  return strip('criaturas.jpg', unique.map(id => ({
    file: path.join(ASSETS, dungeon.id, `${id}.png`), caption: `${dungeon.enemies[id].name}${books[id] ? ` · ${books[id]}` : ''}${ids.filter(x => x === id).length > 1 ? ` ×${ids.filter(x => x === id).length}` : ''}`,
  })), { width: Math.min(1200, unique.length * 480), height: unique.length > 2 ? 360 : 440, captionSize: 28 }); // cada retrato é quadrado: a faixa acompanha o número deles para não cortar o rosto
}

module.exports = { doorsImage, foesImage, strip };
