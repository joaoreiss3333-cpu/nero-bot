// Cerimônia dos Grimórios (/cerimonia): sorteia o grimório (pela chance da raridade) e o trevo de uma vez, e desenha
// a roleta animada (GIF) que mostra o sorteio, mais a imagem final com o resultado.
const { createCanvas } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { loadImage } = require('@napi-rs/canvas');
const { loadArt, drawCover } = require('./art');
const lineage = require('./lineages');
const C = require('./config');
const { grimoires, grimoireImagePath, RARITIES } = require('./grimoires');

const FONT = 'Pirata One';

// A arte da torre é carregada quando o bot liga (a animação é desenhada de forma síncrona)
let towerArt = null;
loadArt('tower').then(img => { towerArt = img; });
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
const CLOVER_COLORS = { 3: '#3fbf5a', 4: '#f2cf4a', 5: '#3a3a48' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Cores de cada trevo: 3 folhas verde, 4 folhas verde com borda dourada, 5 folhas (o do demônio) preto com borda vermelha
const LEAF_STYLE = {
  3: { fill: '#3fae4a', edge: '#226b2b' },
  4: { fill: '#45b552', edge: '#f2cf4a' },
  5: { fill: '#0d0d10', edge: '#d0302a' },
};

// Folha em coração com a ponta no centro do trevo e os dois lobos para fora (para cima; quem chama gira o contexto).
// `w`: meia-largura da folha; `notch`: fundura do recorte entre os lobos (fração do comprimento).
// `belly`: onde fica a parte mais larga (0,42 = perto do centro, como no de 4; mais alto = coração gordinho na ponta, como no de 5).
function leafPath(ctx, L, w, notch, belly = 0.42) {
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-w * 0.25, -L * 0.2, -w * 1.1, -L * belly, -w * 0.92, -L * 0.82);
  ctx.bezierCurveTo(-w * 0.75, -L * 1.1, -w * 0.15, -L * 1.1, 0, -L * (1 - notch));
  ctx.bezierCurveTo(w * 0.15, -L * 1.1, w * 0.75, -L * 1.1, w * 0.92, -L * 0.82);
  ctx.bezierCurveTo(w * 1.1, -L * belly, w * 0.25, -L * 0.2, 0, 0);
  ctx.closePath();
}

// Trevo de `n` folhas no formato das capas dos grimórios:
//   3 -> naipe de paus: três lobos redondos e um pezinho que abre embaixo;
//   4 -> quatro folhas largas em cruz, separadas por fendas finas na diagonal;
//   5 -> cinco folhas em coração com a ponta no centro.
function drawClover(ctx, cx, cy, size, n) {
  const st = LEAF_STYLE[n];
  const L = size;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  const edge = Math.max(1.4, L * 0.09);
  if (n === 3) {
    ctx.beginPath();
    const r = L * 0.42;
    for (const [x, y] of [[0, -L * 0.42], [-L * 0.42, L * 0.12], [L * 0.42, L * 0.12]]) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.moveTo(-L * 0.2, 0); // miolo, para os lobos ficarem unidos
    ctx.arc(0, 0, L * 0.22, 0, Math.PI * 2);
    ctx.moveTo(-L * 0.06, L * 0.2); // pezinho
    ctx.quadraticCurveTo(-L * 0.08, L * 0.7, -L * 0.3, L * 0.95);
    ctx.lineTo(L * 0.3, L * 0.95);
    ctx.quadraticCurveTo(L * 0.08, L * 0.7, L * 0.06, L * 0.2);
    ctx.closePath();
    // Contorno só por fora: borda grossa primeiro e o recheio por cima (some a linha onde os lobos se juntam)
    ctx.strokeStyle = st.edge;
    ctx.lineWidth = edge * 1.4;
    ctx.stroke();
    ctx.fillStyle = st.fill;
    ctx.fill('nonzero');
  } else {
    // Cada folha separada das vizinhas por uma fenda fina (a ponta não chega no centro)
    const w = n === 4 ? L * 0.6 : L * 0.5;
    const belly = n === 4 ? 0.42 : 0.62;
    const notch = n === 4 ? 0.07 : 0.16;
    const gap = n === 4 ? L * 0.02 : L * 0.05;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / n);
      ctx.translate(0, -gap);
      ctx.beginPath();
      leafPath(ctx, L - gap, w, notch, belly);
      ctx.fillStyle = st.fill;
      ctx.fill();
      ctx.strokeStyle = st.edge;
      ctx.lineWidth = edge;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function background(ctx, glow, gBox, cBox, title = 'TORRE DOS GRIMÓRIOS', gLabel = 'GRIMÓRIO') {
  ctx.fillStyle = '#0d0906';
  ctx.fillRect(0, 0, W, H);
  if (towerArt) {
    drawCover(ctx, towerArt, 0, 0, W, H);
    ctx.fillStyle = 'rgba(8,5,4,0.42)';
    ctx.fillRect(0, 0, W, H);
  }
  if (glow) {
    const r = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.6);
    r.addColorStop(0, `${glow}55`);
    r.addColorStop(1, `${glow}00`);
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `28px "${FONT}"`;
  ctx.fillStyle = '#f2d58b';
  ctx.fillText(title, W / 2, 26);
  ctx.font = `13px "${FONT}"`;
  ctx.fillStyle = '#b59a68';
  if (gBox) ctx.fillText(gLabel, gBox.x + gBox.w / 2, gBox.y - 12);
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
  drawClover(ctx, x - 28, n === 3 ? y - 3 : y, 18, n);
  ctx.font = `20px "${FONT}"`;
  ctx.fillStyle = n === 5 ? '#ff6b5b' : '#d8f5d0';
  ctx.fillText(`${n}`, x + 18, y);
};

const easeOut = t => 1 - (1 - t) ** 4;
const shuffle = arr => arr.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// Sequência da roleta: `count` itens aleatórios com o resultado na posição `count - 1 - PAD`. Sobram PAD itens antes do
// primeiro e depois do resultado, para a roleta estar sempre cheia (começa e para com itens em cima e embaixo do centro).
const PAD = 3;
function strip(pool, result, count) {
  const out = [];
  while (out.length < count) out.push(...shuffle(pool));
  const items = out.slice(0, count);
  const at = count - 1 - PAD;
  // Nada igual ao resultado colado nele, para a parada ficar clara
  for (const i of [at - 1, at + 1]) if (items[i] === result) items[i] = pool.find(p => p !== result) ?? result;
  items[at] = result;
  return items;
}
const startOffset = () => PAD * ITEM;
const endOffset = items => (items.length - 1 - PAD) * ITEM;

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

// Imagem final de quando sai um grimório: a capa grande com o nome (e o trevo ao lado, na cerimônia)
function reveal(ctx, grimoire, clovers, cover) {
  const color = RARITY_COLORS[grimoire.rarity];
  background(ctx, color, null, null, 'GRIMÓRIO');
  const h = 162;
  const w = Math.min(150, Math.round((cover.width / cover.height) * h));
  const cx = clovers ? W / 2 - 62 : W / 2;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#0d0906';
  roundRect(ctx, cx - w / 2, 46, w, h, 8);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cx - w / 2, 46, w, h, 8);
  ctx.clip();
  drawCover(ctx, cover, cx - w / 2, 46, w, h);
  ctx.restore();
  roundRect(ctx, cx - w / 2, 46, w, h, 8);
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (clovers) {
    const x = W / 2 + 100;
    drawClover(ctx, x, clovers === 3 ? 108 : 116, 38, clovers);
    ctx.font = `19px "${FONT}"`;
    ctx.fillStyle = clovers === 5 ? '#ff6b5b' : '#9fe0a8';
    ctx.fillText(`${clovers} FOLHAS`, x, 178);
  }
  ctx.font = `32px "${FONT}"`;
  ctx.fillStyle = color;
  ctx.fillText(grimoire.name, W / 2, 230);
  ctx.font = `16px "${FONT}"`;
  ctx.fillStyle = '#e8dcc0';
  ctx.fillText(`${RARITIES[grimoire.rarity].name.toUpperCase()} · ${RARITIES[grimoire.rarity].chance}`, W / 2, 254);
}

// Renderiza a roleta (sem `clovers`, só a do grimório: spin de grimório; sem `grimoire`, só a do trevo: spin de trevo). Retorna { gif: Buffer (animação, roda uma vez), png: Buffer (a imagem final: a capa do grimório que saiu ou, sem grimório, o último quadro) }.
async function renderCeremony(grimoire, clovers) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const names = grimoire ? strip(Object.values(grimoires), grimoire, 40) : [];
  const leaves = clovers ? strip([3, 3, 3, 4, 4, 5], clovers, 28) : [];
  const G_FRAMES = grimoire ? 60 : 0;
  const C_FRAMES = !clovers ? G_FRAMES : grimoire ? 78 : 60;
  const frames = [];
  for (let f = 0; f <= C_FRAMES; f++) {
    const gt = G_FRAMES ? Math.min(1, f / G_FRAMES) : 1;
    const ct = Math.min(1, f / C_FRAMES);
    frame(ctx, {
      grimoire, clovers, names, leaves,
      gOff: startOffset() + easeOut(gt) * (endOffset(names) - startOffset()),
      cOff: startOffset() + easeOut(ct) * (endOffset(leaves) - startOffset()),
      gDone: gt >= 1, cDone: ct >= 1, done: ct >= 1 && gt >= 1,
    });
    frames.push({ data: new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data), delay: f === C_FRAMES ? 6000 : G_FRAMES && f === G_FRAMES ? 500 : 50 });
  }
  const gif = encodeGif(frames, [frames[0], frames[G_FRAMES], frames[frames.length - 1]]);
  const file = grimoire && grimoireImagePath(grimoire.id);
  const cover = file ? await loadImage(file).catch(() => null) : null;
  if (cover) reveal(ctx, grimoire, clovers, cover); // sem capa, fica o quadro final da roleta
  return { gif, png: canvas.toBuffer('image/png') };
}

// GIF que roda uma vez. `sample`: quadros de onde sai a paleta única (inclui o final, com as cores do resultado)
function encodeGif(frames, sample) {
  const gif = GIFEncoder();
  // Paleta única tirada de alguns quadros (inclui o final, com as cores do resultado)
  const all = new Uint8ClampedArray(sample.length * W * H * 4);
  sample.forEach((s, i) => all.set(s.data, i * W * H * 4));
  const palette = quantize(all, 255);
  const SAME = palette.length; // cor extra, transparente: "este pixel não mudou" (a arte parada ao fundo quase não pesa)
  palette.push([0, 0, 0]);
  let previous = null;
  for (const s of frames) {
    const index = applyPalette(s.data, palette.slice(0, SAME));
    const out = previous ? index.map((v, p) => (v === previous[p] ? SAME : v)) : index;
    gif.writeFrame(out, W, H, previous
      ? { delay: s.delay, transparent: true, transparentIndex: SAME, dispose: 1 }
      : { palette, delay: s.delay, repeat: -1, dispose: 1 });
    previous = index;
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// ---- Linhagem (/linhagem) ----
const drawLineageName = ctx => (l, x, y) => {
  ctx.font = `${l.name.length > 14 ? 21 : 25}px "${FONT}"`;
  ctx.fillStyle = RARITY_COLORS[l.rarity];
  ctx.fillText(l.name, x, y);
};

// Roleta das linhagens (GIF) e a imagem final com o brasão. Retorna { gif, png }.
async function renderLineage(result) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const items = strip(Object.values(lineage.lineages), result, 40);
  const color = RARITY_COLORS[result.rarity];
  const caption = () => {
    const r = lineage.RARITIES[result.rarity];
    ctx.font = `18px "${FONT}"`;
    ctx.fillStyle = color;
    ctx.fillText(`${r.name.toUpperCase()} · ${lineage.chanceText(result.rarity)}`, W / 2, WIDE.y + WIDE.h + 24);
  };
  const frames = [];
  const N = 62;
  for (let f = 0; f <= N; f++) {
    const done = f === N;
    background(ctx, done ? color : null, WIDE, null, 'O SANGUE DO MAGO', 'LINHAGEM');
    reel(ctx, WIDE, items, startOffset() + easeOut(f / N) * (endOffset(items) - startOffset()), drawLineageName(ctx), done ? color : null);
    if (done) caption();
    frames.push({ data: new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data), delay: done ? 6000 : 50 });
  }
  const gif = encodeGif(frames, [frames[0], frames[N >> 1], frames[N]]);

  // Imagem final: o brasão grande e o nome
  background(ctx, color, null, null, 'LINHAGEM');
  const file = lineage.crestPath(result.id);
  const crest = file ? await loadImage(file).catch(() => null) : null;
  if (crest) ctx.drawImage(crest, W / 2 - 80, 44, 160, 160);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `34px "${FONT}"`;
  ctx.fillStyle = color;
  ctx.fillText(result.name, W / 2, crest ? 224 : H / 2);
  ctx.font = `17px "${FONT}"`;
  ctx.fillStyle = '#e8dcc0';
  ctx.fillText(lineage.RARITIES[result.rarity].name.toUpperCase(), W / 2, crest ? 252 : H / 2 + 34);
  return { gif, png: canvas.toBuffer('image/png') };
}

// Trava por jogador: enquanto a animação da cerimônia ou de um spin dele roda, nenhum desses comandos pode ser usado de novo
const animating = new Set();
const isAnimating = userId => animating.has(userId);
const lockAnimation = userId => animating.add(userId);
const releaseAnimation = userId => animating.delete(userId);
const BUSY_TEXT = '⏳ Espere a animação da Torre dos Grimórios terminar antes de usar outro comando de lá.';

module.exports = {
  rollGrimoire, rollClovers, renderCeremony, renderLineage, rarityHex, RARITY_COLORS, CLOVER_LINES, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT,
};
