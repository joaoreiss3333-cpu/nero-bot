// Gera os ícones próprios da fase da Parede do exame (assets/emojis/parede_*.png, 128x128). O bot envia os que faltam ao ligar.
// Eles não são emoji padrão: o código chama pelo nome (src/exame/paredeIcons.js). Sai também uma folha para conferir.
// Uso: node ferramentas/gerar-icones-parede.js [pasta-da-folha]   (só precisa rodar de novo se mudar a arte dos blocos ou dos atributos)
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'emojis');
const SIZE = 128;
const perfil = n => path.join(ROOT, 'site', 'img', 'perfil', `${n}.png`);
const bloco = n => path.join(ROOT, 'assets', 'exame', 'parede', `${n}.png`);

// chave -> arquivo de origem (ou uma função que desenha)
const FROM = {
  parede_bloco: bloco('bloco'),
  parede_fraco: bloco('bloco-fraco'),
  parede_armadura: bloco('bloco-armadura'),
  parede_golpe: perfil('magiaAtaque'),
  parede_criacao: perfil('magiaCriacao'),
  parede_maldicao: perfil('magiaMaldicao'),
  parede_restricao: perfil('magiaRestricao'),
  parede_reforco: perfil('magiaReforco'),
  parede_cura: perfil('magiaCura'),
  parede_mana: path.join(ROOT, 'assets', 'exame', 'mana.png'),
};

async function fit(file) {
  const img = await loadImage(file), c = createCanvas(SIZE, SIZE), x = c.getContext('2d');
  const s = Math.min(SIZE / img.width, SIZE / img.height), w = img.width * s, h = img.height * s;
  x.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  return c;
}

// Bloco ferido: o bloco inteiro mais escuro e com rachaduras
async function ferido() {
  const c = await fit(FROM.parede_bloco), x = c.getContext('2d');
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = 'rgba(20,8,8,.38)'; x.fillRect(0, 0, SIZE, SIZE);
  x.globalCompositeOperation = 'source-over';
  x.strokeStyle = 'rgba(10,5,5,.95)'; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
  for (const pts of [[[44, 26], [58, 52], [48, 70], [66, 98]], [[84, 40], [74, 62], [90, 82]], [[30, 84], [48, 90], [52, 106]]]) {
    x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke();
  }
  return c;
}

// Bloco caído: pedrinhas e poeira no chão
function caido() {
  const c = createCanvas(SIZE, SIZE), x = c.getContext('2d');
  x.fillStyle = 'rgba(200,180,150,.35)'; x.beginPath(); x.ellipse(64, 98, 50, 16, 0, 0, 7); x.fill();
  for (const [px, py, r, col] of [[40, 92, 17, '#8a7260'], [72, 98, 21, '#9a826c'], [98, 90, 13, '#7a6554'], [58, 74, 12, '#a38b75'], [86, 70, 9, '#8a7260'], [30, 66, 7, '#a38b75']]) {
    x.fillStyle = col; x.strokeStyle = '#111'; x.lineWidth = 4;
    x.beginPath(); x.moveTo(px - r, py); x.lineTo(px - r * 0.4, py - r * 0.9); x.lineTo(px + r * 0.7, py - r * 0.8); x.lineTo(px + r, py + r * 0.1); x.lineTo(px + r * 0.2, py + r * 0.8); x.lineTo(px - r * 0.7, py + r * 0.7); x.closePath(); x.fill(); x.stroke();
  }
  return c;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const icons = {};
  for (const [key, file] of Object.entries(FROM)) icons[key] = await fit(file);
  icons.parede_ferido = await ferido();
  icons.parede_caido = caido();
  for (const [key, c] of Object.entries(icons)) fs.writeFileSync(path.join(OUT, `${key}.png`), c.toBuffer('image/png'));
  console.log(`${Object.keys(icons).length} ícones em assets/emojis`);
  if (process.argv[2]) { // folha de conferência, no fundo escuro do Discord
    const keys = Object.keys(icons), sheet = createCanvas(keys.length * 150, 150), s = sheet.getContext('2d');
    s.fillStyle = '#2b2d31'; s.fillRect(0, 0, sheet.width, 150);
    keys.forEach((k, i) => s.drawImage(icons[k], i * 150 + 11, 11));
    fs.writeFileSync(path.join(process.argv[2], 'icones-parede.png'), sheet.toBuffer('image/png'));
  }
})().catch(e => { console.error(e); process.exit(1); });
