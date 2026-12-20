// Gera os ícones próprios do Exame de Admissão (assets/emojis/exame_*.png, 128x128). O bot envia os que faltam ao ligar.
//   - exame_posicao_1 ... exame_posicao_25: o escudo numerado da classificação (ouro, prata e bronze nos 3 primeiros; azul nos outros)
//   - exame_vassoura e exame_inclinacao: a arte vem do Codex (passe os arquivos: --vassoura <png> --inclinacao <png>)
// Uso: node ferramentas/gerar-icones-exame.js [--vassoura arq.png] [--inclinacao arq.png] [--folha pasta]
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE } = require('../src/combat/art');

const OUT = path.join(__dirname, '..', 'assets', 'emojis');
const SIZE = 128, MAX = 25;
const arg = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };

// cores: [claro, escuro, enfeite]
const PALETTE = {
  1: ['#ffe27a', '#d8a520', '#fff4b8'],
  2: ['#f2f4f8', '#9aa3b5', '#ffffff'],
  3: ['#f0b27a', '#b0662c', '#ffd9b0'],
  other: ['#5e7fe0', '#2f3f94', '#d9b44a'],
};

function shield(x, w, h, top, bottom) { // o contorno do escudo
  x.beginPath();
  x.moveTo(w / 2, top);
  x.bezierCurveTo(w * 0.8, top + 6, w * 0.92, top + 12, w * 0.92, top + 26);
  x.lineTo(w * 0.92, h * 0.55);
  x.bezierCurveTo(w * 0.92, h * 0.8, w * 0.68, bottom - 8, w / 2, bottom);
  x.bezierCurveTo(w * 0.32, bottom - 8, w * 0.08, h * 0.8, w * 0.08, h * 0.55);
  x.lineTo(w * 0.08, top + 26);
  x.bezierCurveTo(w * 0.08, top + 12, w * 0.2, top + 6, w / 2, top);
  x.closePath();
}

function badge(n) {
  const c = createCanvas(SIZE, SIZE), x = c.getContext('2d');
  const [light, dark, trim] = PALETTE[n] ?? PALETTE.other;
  // asas/louros dourados atrás (só nos 3 primeiros), para destacar o pódio
  if (n <= 3) {
    x.fillStyle = trim; x.strokeStyle = '#111'; x.lineWidth = 4;
    for (const s of [-1, 1]) {
      x.beginPath(); x.moveTo(64 + s * 36, 34); x.quadraticCurveTo(64 + s * 62, 40, 64 + s * 56, 70); x.quadraticCurveTo(64 + s * 46, 56, 64 + s * 38, 58); x.closePath(); x.fill(); x.stroke();
    }
  }
  // corpo do escudo: borda preta grossa, metal, filete de ouro
  shield(x, SIZE, SIZE, 8, 122); x.fillStyle = '#111'; x.fill(); x.lineWidth = 10; x.strokeStyle = '#111'; x.stroke();
  const g = x.createLinearGradient(0, 8, 0, 122); g.addColorStop(0, light); g.addColorStop(1, dark);
  shield(x, SIZE, SIZE, 12, 117); x.fillStyle = g; x.fill();
  shield(x, SIZE, SIZE, 20, 106); x.lineWidth = 4; x.strokeStyle = n <= 3 ? 'rgba(80,50,0,.55)' : '#e8c65a'; x.stroke();
  // brilho
  x.save(); shield(x, SIZE, SIZE, 12, 117); x.clip();
  x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.ellipse(40, 34, 40, 18, -0.5, 0, 7); x.fill(); x.restore();
  // o número
  const label = String(n), size = label.length > 1 ? 58 : 72;
  x.font = `${size}px ${TITLE}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = '#111'; x.strokeText(label, 64, 62);
  x.fillStyle = n <= 3 ? '#fff' : '#fff7d6'; x.fillText(label, 64, 62);
  return c;
}

async function fit(file) {
  const img = await loadImage(file), c = createCanvas(SIZE, SIZE), x = c.getContext('2d');
  const s = Math.min(SIZE / img.width, SIZE / img.height);
  x.drawImage(img, (SIZE - img.width * s) / 2, (SIZE - img.height * s) / 2, img.width * s, img.height * s);
  return c;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const icons = {};
  for (let n = 1; n <= MAX; n++) icons[`exame_posicao_${n}`] = badge(n);
  if (arg('vassoura')) icons.exame_vassoura = await fit(arg('vassoura'));
  if (arg('inclinacao')) icons.exame_inclinacao = await fit(arg('inclinacao'));
  for (const [key, c] of Object.entries(icons)) fs.writeFileSync(path.join(OUT, `${key}.png`), c.toBuffer('image/png'));
  console.log(`${Object.keys(icons).length} ícones em assets/emojis`);
  if (arg('folha')) { // folha de conferência no fundo escuro do Discord
    const keys = Object.keys(icons), cols = 13, rows = Math.ceil(keys.length / cols);
    const sheet = createCanvas(cols * 100, rows * 100), s = sheet.getContext('2d');
    s.fillStyle = '#2b2d31'; s.fillRect(0, 0, sheet.width, sheet.height);
    keys.forEach((k, i) => s.drawImage(icons[k], (i % cols) * 100 + 4, Math.floor(i / cols) * 100 + 4, 92, 92));
    fs.writeFileSync(path.join(arg('folha'), 'icones-exame.png'), sheet.toBuffer('image/png'));
  }
})().catch(e => { console.error(e); process.exit(1); });
