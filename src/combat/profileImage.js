// Imagem do /perfil: fundo escuro liso e um quadro para cada coisa (nome, foto, atributos, grimório, linhagem e traço).
// Mesmas cores e letras do perfil do site.
const { createCanvas } = require('@napi-rs/canvas');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES } = require('./progression');
const { ATTRIBUTE_CAP } = require('./config');
const { loadCloverArt, drawCover } = require('./art');

const W = 1000;
const H = 620;
const TITLE = 'Cinzel, Georgia, serif';
const FONT = 'Inter, "Alegreya Sans", sans-serif';

const BG = '#0d0d0f';
const PANEL = '#181619';
const GOLD = '#c5a66b';
const GOLD_LIGHT = '#e8d3a0';
const TEXT = '#e8dfce';
const MUTED = '#8f877a';
const LINE = 'rgba(197,166,107,0.24)';
const TRACK = '#29262b';

// Atributos de cada página: físicos no perfil do personagem, mágicos no perfil do grimório
const PHYSICAL_GROUP = { title: 'ATRIBUTOS FÍSICOS', keys: Object.keys(PHYSICAL_ATTRIBUTES), light: '#c0303f', dark: '#7a1a25' };
const MAGIC_GROUP = { title: 'ATRIBUTOS MÁGICOS', keys: Object.keys(MAGIC_ATTRIBUTES), light: '#9362c7', dark: '#553a7d' };

// Escreve um texto; `max` encolhe a letra até caber (e corta com "…" se nem assim der)
function write(ctx, text, x, y, { size = 16, weight = 500, family = FONT, color = TEXT, align = 'left', spacing = 0, max = null, min = 13 } = {}) {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = `${spacing}px`;
  const font = s => { ctx.font = `${weight} ${s}px ${family}`; };
  font(size);
  if (max) {
    while (size > min && ctx.measureText(text).width > max) font(--size);
    if (ctx.measureText(text).width > max) {
      while (text.length > 1 && ctx.measureText(`${text}…`).width > max) text = text.slice(0, -1);
      text = `${text}…`;
    }
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  const width = ctx.measureText(text).width;
  ctx.letterSpacing = '0px';
  return width;
}

// Contorno com dois cantos cortados
function cutPath(ctx, x, y, w, h, cut = 14) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

// Um quadro do cartão; `accent` pinta a borda de cima (cor da raridade)
function panel(ctx, x, y, w, h, accent = null) {
  cutPath(ctx, x, y, w, h);
  ctx.fillStyle = PANEL;
  ctx.fill();
  if (accent) {
    ctx.save();
    ctx.clip();
    const glow = ctx.createLinearGradient(x, y, x, y + 70);
    glow.addColorStop(0, `${accent}2e`); glow.addColorStop(1, `${accent}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, 70);
    ctx.fillStyle = accent;
    ctx.fillRect(x, y, w, 3);
    ctx.restore();
  }
  cutPath(ctx, x, y, w, h);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function divider(ctx, x0, y0, x1, y1) {
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
}

// Fundo liso com riscos diagonais bem fracos e um fio dourado em volta
function background(ctx) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.022)';
  ctx.lineWidth = 6;
  for (let x = -H; x < W; x += 22) {
    ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke();
  }
  cutPath(ctx, 8, 8, W - 16, H - 16, 20);
  ctx.strokeStyle = 'rgba(197,166,107,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// Lugar vazio: um losango fino no meio
function emptyMark(ctx, cx, cy, r) {
  ctx.strokeStyle = 'rgba(197,166,107,0.35)';
  ctx.lineWidth = 1.5;
  for (const k of [r, r * 0.55]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - k); ctx.lineTo(cx + k, cy); ctx.lineTo(cx, cy + k); ctx.lineTo(cx - k, cy);
    ctx.closePath();
    ctx.stroke();
  }
}

// Faixa de cima: nome, idade e esquadrão, XP e nível (igual nas duas páginas)
function drawHeader(ctx, data) {
  panel(ctx, 22, 22, 956, 108);
  write(ctx, data.name, 44, 62, { size: 50, weight: 700, family: TITLE, color: GOLD_LIGHT, max: 790, min: 28 });

  const age = data.age == null ? 'Idade desconhecida' : `${data.age} anos`;
  const w = write(ctx, age, 45, 104, { size: 21, color: MUTED });
  divider(ctx, 45 + w + 14, 92, 45 + w + 14, 116);
  write(ctx, data.squad ?? 'Sem esquadrão', 45 + w + 29, 104,
    { size: 21, weight: data.squad ? 700 : 500, color: data.squad ? GOLD : MUTED, max: 450 - w });

  const x = 540, width = 300;
  write(ctx, 'XP', x, 96, { size: 16, weight: 700, color: GOLD, spacing: 2 });
  write(ctx, data.xpNext ? `${data.xp ?? 0} / ${data.xpNext}` : 'MÁXIMO', x + width, 96, { size: 17, color: MUTED, align: 'right' });
  const frac = data.xpNext ? Math.max(0, Math.min(1, (data.xp ?? 0) / data.xpNext)) : 1;
  ctx.fillStyle = TRACK;
  ctx.fillRect(x, 109, width, 8);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, 109, width * frac, 8);

  divider(ctx, 860, 38, 860, 114);
  write(ctx, 'NÍVEL', 920, 48, { size: 15, weight: 700, color: MUTED, align: 'center', spacing: 3 });
  write(ctx, String(data.level), 919, 91, { size: 58, weight: 700, family: TITLE, color: GOLD_LIGHT, align: 'center' });
}

function drawPortrait(ctx, img, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const [ix, iy, iw, ih] = [x + 8, y + 8, w - 16, h - 16];
  ctx.save();
  cutPath(ctx, ix, iy, iw, ih, 10);
  ctx.clip();
  ctx.fillStyle = BG;
  ctx.fillRect(ix, iy, iw, ih);
  if (img) drawCover(ctx, img, ix, iy, iw, ih);
  else emptyMark(ctx, ix + iw / 2, iy + ih / 2, 46);
  ctx.restore();
}

// Capa do grimório; sem imagem, uma capa de couro lisa
function drawBook(ctx, img, x, y, w, h) {
  if (!img) {
    ctx.fillStyle = '#211b28';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(x, y, w * 0.12, h);
    emptyMark(ctx, x + w * 0.56, y + h / 2, w * 0.2);
  } else {
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.clip();
    drawCover(ctx, img, x, y, w, h);
    ctx.restore();
  }
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.stroke();
}

// Barras dos atributos. `bonus`: pontos de linhagem/traço, em dourado na barra e como "+N"; o número é o total
function drawAttributes(ctx, x, y, w, h, group, data, points, locked = false) {
  panel(ctx, x, y, w, h);
  write(ctx, group.title, x + 22, y + 27, { size: 22, weight: 700, family: TITLE, color: GOLD, spacing: 2 });

  const left = [];
  if (points) left.push(`${points} ${points === 1 ? 'ponto' : 'pontos'}`);
  if (data.skillPoints) left.push(`${data.skillPoints} ${data.skillPoints === 1 ? 'habilidade' : 'habilidades'}`); // para comprar magias na árvore do site
  if (locked) left.splice(0, left.length, 'Liberados na Cerimônia');
  if (left.length) write(ctx, left.join('  ·  '), x + w - 22, y + 27, { size: 17, weight: 700, color: locked ? MUTED : '#e2646f', align: 'right' });
  divider(ctx, x + 22, y + 50, x + w - 22, y + 50);

  const top = y + 53;
  const gap = (h - 60) / group.keys.length;
  const barX = x + 250;
  const barW = w - 250 - 88;
  group.keys.forEach((key, i) => {
    const cy = top + gap * i + gap / 2;
    const own = data.attrs[key] ?? 0;
    const bonus = data.lineageBonus?.[key] ?? 0;
    const lw = write(ctx, ATTRIBUTES[key], x + 22, cy, { size: 21, color: TEXT });
    if (bonus) write(ctx, `+${bonus}`, x + 22 + lw + 6, cy, { size: 16, weight: 700, color: GOLD });

    const part = v => barW * Math.max(0, Math.min(1, v / ATTRIBUTE_CAP));
    ctx.fillStyle = TRACK;
    ctx.fillRect(barX, cy - 6, barW, 12);
    const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    g.addColorStop(0, group.dark); g.addColorStop(1, group.light);
    ctx.fillStyle = g;
    ctx.fillRect(barX, cy - 6, part(own), 12);
    ctx.fillStyle = GOLD;
    ctx.fillRect(barX + part(own), cy - 6, part(own + bonus) - part(own), 12);
    ctx.fillStyle = PANEL; // divisões a cada décimo da barra
    for (let t = 1; t < 10; t++) ctx.fillRect(barX + (barW * t) / 10 - 1, cy - 6, 2, 12);

    write(ctx, String(own + bonus), x + w - 22, cy, { size: 29, weight: 700, color: own + bonus ? TEXT : MUTED, align: 'right' });
  });
}

// Trevo do grimório com o número de folhas escrito ao lado, centrado em cx
function cloverLine(ctx, data, x, y, center = false) {
  if (!data.clovers) return;
  const label = `Trevo de ${data.clovers} folhas`;
  const size = 46;
  ctx.font = `500 19px ${FONT}`;
  const total = size + 8 + ctx.measureText(label).width;
  const left = center ? x - total / 2 : x;
  if (data.emblem) ctx.drawImage(data.emblem, left, y - size / 2, size, size);
  write(ctx, label, left + size + 8, y, { size: 19, color: data.clovers === 5 ? '#e2646f' : TEXT });
}

// Quadro do grimório na página do personagem
function grimoireCard(ctx, data, x, y, w, h) {
  const has = !!data.grimoireName;
  panel(ctx, x, y, w, h, has ? data.grimoireColor : null);
  drawBook(ctx, data.grimoire, x + 16, y + 16, 106, h - 32);
  const tx = x + 140;
  write(ctx, 'GRIMÓRIO', tx, y + 24, { size: 15, weight: 700, color: MUTED, spacing: 3 });
  write(ctx, has ? data.grimoireName : 'Sem grimório', tx, y + 57, { size: 32, weight: 700, family: TITLE, color: has ? TEXT : MUTED, max: w - 152, min: 18 });
  write(ctx, has ? data.grimoireRarity : 'Recebido na Cerimônia', tx, y + 91, { size: 19, weight: has ? 700 : 500, color: has ? data.grimoireColor : MUTED, max: w - 152 });
  cloverLine(ctx, data, tx, y + 130);
}

// Quadro de linhagem ou traço: imagem, nome e raridade, centralizados
function bondCard(ctx, label, item, x, y, w, h) {
  panel(ctx, x, y, w, h, item?.color);
  const cx = x + w / 2;
  write(ctx, label, cx, y + 21, { size: 15, weight: 700, color: MUTED, align: 'center', spacing: 3 });
  if (item?.image) ctx.drawImage(item.image, cx - 37, y + 33, 74, 74);
  else emptyMark(ctx, cx, y + 70, 27);
  write(ctx, item?.name ?? (label === 'LINHAGEM' ? 'Sem linhagem' : 'Sem traço'), cx, y + 123,
    { size: 24, weight: 700, family: TITLE, color: item ? TEXT : MUTED, align: 'center', max: w - 20, min: 15 });
  if (item) write(ctx, item.rarity, cx, y + 147, { size: 16, weight: 700, color: item.color, align: 'center' });
}

function renderCharacterPage(ctx, data) {
  drawPortrait(ctx, data.portrait, 22, 140, 272, 292);
  drawAttributes(ctx, 304, 140, 674, 292, PHYSICAL_GROUP, data, data.points);

  grimoireCard(ctx, data, 22, 442, 424, 164);
  bondCard(ctx, 'LINHAGEM', data.lineage && { ...data.lineage, image: data.lineage.crest }, 456, 442, 256, 164);
  bondCard(ctx, 'TRAÇO', data.trait && { ...data.trait, image: data.trait.icon }, 722, 442, 256, 164);
}

// Página do grimório: capa grande, nome, raridade e trevo à esquerda; atributos mágicos à direita
function renderGrimoirePage(ctx, data) {
  const has = !!data.grimoireName;
  panel(ctx, 22, 140, 332, 466, has ? data.grimoireColor : null);
  write(ctx, 'GRIMÓRIO', 188, 164, { size: 15, weight: 700, color: MUTED, align: 'center', spacing: 3 });
  drawBook(ctx, data.grimoire, 79, 182, 218, 284);
  write(ctx, has ? data.grimoireName : 'Sem grimório', 188, 501, { size: 36, weight: 700, family: TITLE, color: has ? TEXT : MUTED, align: 'center', max: 304, min: 20 });
  write(ctx, has ? data.grimoireRarity : 'Recebido na Cerimônia', 188, 537, { size: 20, weight: has ? 700 : 500, color: has ? data.grimoireColor : MUTED, align: 'center' });
  cloverLine(ctx, data, 188, 576, true);

  drawAttributes(ctx, 364, 140, 614, 466, MAGIC_GROUP, data, data.magicPoints, !has);
}

// data: { view, name, age, level, xp, xpNext, points, magicPoints, skillPoints, attrs, portrait, grimoire, grimoireName,
//         grimoireRarity, grimoireColor, clovers, squad, lineage: { name, rarity, color, crest } | null,
//         trait: { name, rarity, color, icon } | null, lineageBonus: { atributo: pontos } }  (portrait/grimoire: imagens já carregadas, ou null). view: 'personagem' (padrão) ou 'grimorio'.
async function renderProfileImage(data) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  data = { ...data, emblem: data.clovers ? (await loadCloverArt())[data.clovers] : null };

  background(ctx);
  drawHeader(ctx, data);
  if (data.view === 'grimorio') renderGrimoirePage(ctx, data);
  else renderCharacterPage(ctx, data);

  return canvas.toBuffer('image/png');
}

module.exports = { renderProfileImage };
