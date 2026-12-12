// Artes (assets/ui) e fontes usadas pelas imagens desenhadas no bot (perfil, batalha e Torre dos Grimórios).
const path = require('path');
const { loadImage, GlobalFonts } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..', '..', 'assets');
for (const [file, family] of [
  ['PirataOne-Regular.ttf', 'Pirata One'],
  ['AlegreyaSans-Medium.ttf', 'Alegreya Sans'],
  ['AlegreyaSans-Bold.ttf', 'Alegreya Sans'],
  ['Cinzel.ttf', 'Cinzel'], // as duas do perfil do site, também no card do /perfil
  ['Inter.ttf', 'Inter'],
]) GlobalFonts.registerFromPath(path.join(ROOT, 'fonts', file), family);

const TITLE = '"Pirata One", Georgia, serif';
const BODY = '"Alegreya Sans", Georgia, sans-serif';

const cache = new Map(); // nome -> Promise<Image | null>
function loadArt(name) {
  if (!cache.has(name)) cache.set(name, loadImage(path.join(ROOT, 'ui', `${name}.jpg`)).catch(() => null)); // sem a arte: cai no fundo liso
  return cache.get(name);
}

// Emblemas dos trevos (assets/trevos/<folhas>.png): capas dos grimórios e Torre dos Grimórios. -> { 3, 4, 5: Image }
let clovers = null;
const loadCloverArt = () => (clovers ??= Promise.all([3, 4, 5].map(async n => [n, await loadImage(path.join(ROOT, 'trevos', `${n}.png`))])).then(Object.fromEntries));

// Desenha `img` preenchendo o retângulo (como object-fit: cover), centralizada
function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

// Retângulo com as pontas cortadas na diagonal (o mesmo corte dos botões do site)
function slashPath(ctx, x, y, w, h, cut = 10) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

module.exports = { TITLE, BODY, loadArt, loadCloverArt, drawCover, slashPath };
