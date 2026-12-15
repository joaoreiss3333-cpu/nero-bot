// Desenha a moldura dos itens (a mesma das peças de roupa: fundo branco e borda na cor da raridade) em volta do desenho
// de cada item. Para cada item gera:
//   assets/itens/<id>.png    256x256, para o site
//   assets/emojis/<id>.png   128x128, o emoji do aplicativo que o bot usa no lugar do emoji comum (ver emojiSkin.js)
// Uso: node ferramentas/molduras-itens.js   (pode rodar de novo à vontade: só refaz os arquivos)
// O desenho que vai dentro é o do emoji do item (assets/emojis/<códigos do emoji>.png).
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..');
const { ITEMS } = require('../src/combat/items');

// Cores das bordas, como nas roupas (o incomum é verde)
const BORDER = {
  comum: '#545454',
  incomum: '#2fbf4f',
  raro: '#1e7aff',
  epico: '#9a30e8',
  lendario: '#fed200',
  mitico: '#f50f1e',
};

const keyOf = emoji => [...emoji].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');

// Octógono de cantos cortados dentro do quadrado (tudo em unidades de 512)
function octagon(ctx, inset, cut, size) {
  const k = size / 512, a = inset * k, b = size - a, c = cut * k;
  ctx.beginPath();
  ctx.moveTo(a + c, a); ctx.lineTo(b - c, a); ctx.lineTo(b, a + c); ctx.lineTo(b, b - c);
  ctx.lineTo(b - c, b); ctx.lineTo(a + c, b); ctx.lineTo(a, b - c); ctx.lineTo(a, a + c);
  ctx.closePath();
}

async function framed(item, size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BORDER[item.rarity ?? 'comum'];
  octagon(ctx, 2, 34, size); ctx.fill();
  ctx.fillStyle = '#ffffff';
  octagon(ctx, 21, 20, size); ctx.fill();
  const art = path.join(ROOT, 'assets', 'emojis', `${keyOf(item.emoji)}.png`);
  const image = await loadImage(art);
  const inner = size * 0.64; // o desenho ocupa a maior parte do quadro branco
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (size - inner) / 2, (size - inner) / 2, inner, inner);
  return canvas.toBuffer('image/png');
}

(async () => {
  fs.mkdirSync(path.join(ROOT, 'assets', 'itens'), { recursive: true });
  let done = 0;
  for (const [id, item] of Object.entries(ITEMS)) {
    if (item.outfit || item.box || !item.emoji) continue; // roupas e caixas já têm a arte com moldura
    fs.writeFileSync(path.join(ROOT, 'assets', 'itens', `${id}.png`), await framed(item, 256));
    fs.writeFileSync(path.join(ROOT, 'assets', 'emojis', `${id}.png`), await framed(item, 128));
    done++;
  }
  console.log(`${done} itens com moldura.`);
})();
