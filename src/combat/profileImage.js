// Imagem do /perfil: o mesmo grimório aberto do painel de batalha (moldura.js). Na página do personagem, a pessoa na
// esquerda e os atributos físicos na direita; na do grimório, o livro dela na esquerda e os atributos mágicos na direita.
const { createCanvas } = require('@napi-rs/canvas');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES } = require('./progression');
const { ATTRIBUTE_CAP } = require('./config');
const { TITLE, BODY, loadArt, loadCloverArt, drawCover } = require('./art');
const { W, TOP, HEAD, PAGE, INK, TEXT, FADED, GOLD, PAPER, DANGER, rounded, write, drawBook, pageHead } = require('./moldura');

// Altura: a mínima cabe a página do personagem; com muitos atributos (8 mágicos), a imagem cresce para cada linha ter espaço
const MIN_H = 734, ROW_H = 64, MARGIN = 38;
const heightFor = group => Math.max(MIN_H, TOP + HEAD + 2 + group.keys.length * ROW_H + 78 + MARGIN);
const PHYSICAL = { title: 'Atributos Físicos', keys: Object.keys(PHYSICAL_ATTRIBUTES), color: '#cf3640' };
const MAGIC = { title: 'Atributos Mágicos', keys: Object.keys(MAGIC_ATTRIBUTES), color: '#7a45d6' };
const BONUS = '#e0a92a';
const BLOOD = '#9c1d24';

// Barra arredondada com contorno de tinta. parts: [[fração, cor]], uma depois da outra
function bar(ctx, x, y, w, h, parts) {
  rounded(ctx, x, y, w, h, 9); ctx.fillStyle = '#3a2b25'; ctx.fill();
  ctx.save();
  ctx.clip();
  let from = x;
  for (const [frac, color] of parts) {
    const width = Math.min(x + w - from, w * Math.max(0, frac));
    ctx.fillStyle = color; ctx.fillRect(from, y, width, h);
    from += width;
  }
  ctx.restore();
  rounded(ctx, x, y, w, h, 9); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
}

// Imagem num quadro de moldura dourada; sem imagem, fundo escuro com um "?"
function picture(ctx, img, x, y, w, h, color = GOLD) {
  ctx.save();
  rounded(ctx, x, y, w, h, 14); ctx.clip();
  ctx.fillStyle = '#2a1d22'; ctx.fillRect(x, y, w, h);
  if (img) drawCover(ctx, img, x, y, w, h);
  else write(ctx, '?', x + w / 2, y + h / 2 + 4, { size: Math.round(h * 0.55), font: TITLE, color: 'rgba(214,171,78,0.7)', align: 'center' });
  ctx.restore();
  rounded(ctx, x, y, w, h, 14); ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.stroke();
}

// Selo escuro com a raridade na cor dela, alinhado pela direita em x. Retorna a largura
function badge(ctx, text, x, y, color) {
  ctx.font = `bold 24px ${BODY}`;
  const w = ctx.measureText(text).width + 26;
  rounded(ctx, x - w, y - 18, w, 36, 18); ctx.fillStyle = INK; ctx.fill();
  write(ctx, text, x - w / 2, y + 1, { size: 24, color: color ?? PAPER, align: 'center' });
  return w;
}

// Grimório, linhagem ou traço numa linha: desenho, nome, raridade e uma nota
function bond(ctx, y, label, item) {
  const { x0, x1 } = PAGE[0], tx = x0 + 96;
  picture(ctx, item?.image, x0 + 4, y + 8, 72, 72, item?.color);
  const used = item?.rarity ? badge(ctx, item.rarity, x1, y + 24, item.color) + 10 : 0;
  write(ctx, label, tx, y + 24, { size: 24, color: FADED, max: x1 - tx - used });
  write(ctx, item?.name ?? 'Ainda não tem', tx, y + 60, { size: 34, color: item ? TEXT : FADED, max: x1 - tx, min: 24 });
}

function personPage(ctx, data) {
  const { x0, x1 } = PAGE[0], y = TOP + HEAD + 6, tx = x0 + 206;
  pageHead(ctx, 0, data.name);
  picture(ctx, data.portrait, x0 + 4, y + 4, 180, 218);

  write(ctx, data.squad ?? 'Sem esquadrão', tx, y + 20, { size: 30, color: data.squad ? DANGER : FADED, max: x1 - tx, min: 22 });
  write(ctx, data.age == null ? 'Idade desconhecida' : `${data.age} anos`, tx, y + 58, { size: 28, color: FADED, max: x1 - tx });
  write(ctx, 'Nível', tx, y + 122, { size: 44, font: TITLE });
  write(ctx, String(data.level), x1, y + 118, { size: 72, font: TITLE, color: DANGER, align: 'right' });
  const frac = data.xpNext ? Math.min(1, (data.xp ?? 0) / data.xpNext) : 1;
  bar(ctx, tx + 2, y + 162, x1 - tx - 2, 24, [[frac, BONUS]]);
  write(ctx, data.xpNext ? `${data.xp ?? 0} / ${data.xpNext} XP` : 'Nível máximo', x1, y + 208, { size: 25, color: FADED, align: 'right', max: x1 - tx });

  const top = y + 244;
  const clovers = data.clovers ? ` · ${data.clovers} folhas` : '';
  bond(ctx, top, `Grimório${clovers}`, data.grimoireName && { name: data.grimoireName, rarity: data.grimoireRarity, color: data.grimoireColor, image: data.grimoire });
  bond(ctx, top + 100, 'Linhagem', data.lineage && { ...data.lineage, image: data.lineage.crest });
  bond(ctx, top + 200, 'Traço', data.trait && { ...data.trait, image: data.trait.icon });
}

function grimoirePage(ctx, data) {
  const { x0, x1 } = PAGE[0], cx = (x0 + x1) / 2, y = TOP + HEAD + 14, has = !!data.grimoireName;
  pageHead(ctx, 0, has ? data.grimoireName : 'Sem grimório');
  const w = 290, h = 388;
  ctx.save();
  if (has) { ctx.shadowColor = data.grimoireColor; ctx.shadowBlur = 46; }
  rounded(ctx, cx - w / 2, y, w, h, 14); ctx.fillStyle = INK; ctx.fill();
  ctx.restore();
  picture(ctx, data.grimoire, cx - w / 2, y, w, h, data.grimoireColor);
  if (!has) return write(ctx, 'Recebido na Cerimônia', cx, y + h + 50, { size: 30, color: FADED, align: 'center' });
  badge(ctx, data.grimoireRarity, cx + badgeHalf(ctx, data.grimoireRarity), y + h + 40, data.grimoireColor);
  if (!data.clovers) return;
  const label = `Trevo de ${data.clovers} folhas`, size = 62, ly = y + h + 98;
  write(ctx, label, cx + size / 2, ly, { size: 32, color: data.clovers === 5 ? DANGER : TEXT, align: 'center' });
  const left = cx + size / 2 - ctx.measureText(label).width / 2 - size - 4;
  ctx.drawImage(data.emblem, left, ly - size / 2, size, size);
}

function badgeHalf(ctx, text) {
  ctx.font = `bold 24px ${BODY}`;
  return (ctx.measureText(text).width + 26) / 2;
}

// Um atributo por linha: nome, total e a barra até o limite. O pedaço dourado é o que vem da linhagem e do traço
function attributesPage(ctx, data, group, points, locked, BOTTOM) {
  const { x0, x1 } = PAGE[1];
  pageHead(ctx, 1, group.title);
  const top = TOP + HEAD + 2, end = BOTTOM - 78, gap = (end - top) / group.keys.length;
  group.keys.forEach((key, i) => {
    const own = data.attrs[key] ?? 0, bonus = data.lineageBonus?.[key] ?? 0, y = top + gap * i + gap / 2;
    write(ctx, ATTRIBUTES[key], x0, y - 16, { size: 30 });
    const after = x0 + ctx.measureText(ATTRIBUTES[key]).width + 10;
    if (bonus) write(ctx, `+${bonus}`, after, y - 16, { size: 25, color: '#8a5a00' });
    write(ctx, String(own + bonus), x1, y + 2, { size: 50, font: TITLE, color: own + bonus ? TEXT : FADED, align: 'right' });
    bar(ctx, x0 + 2, y + 8, x1 - x0 - 84, 20, [[own / ATTRIBUTE_CAP, group.color], [bonus / ATTRIBUTE_CAP, BONUS]]);
  });
  ctx.fillStyle = 'rgba(26,18,16,0.28)';
  ctx.fillRect(x0, BOTTOM - 66, x1 - x0, 2);
  const spare = [];
  if (points) spare.push(`${points} ${points === 1 ? 'ponto livre' : 'pontos livres'}`);
  if (data.skillPoints) spare.push(`${data.skillPoints} de habilidade`); // para comprar magias na árvore do site
  const note = locked ? 'Liberados na Cerimônia' : spare.join(' · ') || 'Nenhum ponto livre';
  write(ctx, note, (x0 + x1) / 2, BOTTOM - 34, { size: 28, align: 'center', color: !locked && spare.length ? DANGER : FADED, max: x1 - x0 });
}

// Número pseudoaleatório fixo: a mancha sai sempre igual para o mesmo atributo
function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

// Anti Magia: quem tem esse grimório não usa magia, então os atributos mágicos aparecem corrompidos. Mesmas linhas
// da página normal, com o nome riscado, a barra tomada por uma mancha negra rachada e um X de sangue no lugar do número.
function corruptedPage(ctx, group, BOTTOM) {
  const { x0, x1 } = PAGE[1];
  pageHead(ctx, 1, group.title);
  const top = TOP + HEAD + 2, end = BOTTOM - 78, gap = (end - top) / group.keys.length;
  group.keys.forEach((key, i) => {
    const y = top + gap * i + gap / 2, r = seeded(900 + i * 37);
    const lw = write(ctx, ATTRIBUTES[key], x0, y - 16, { size: 30, color: FADED });
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0 - 4, y - 14 + (r() - 0.5) * 4); ctx.lineTo(x0 + lw + 6, y - 18 + (r() - 0.5) * 4); ctx.stroke();
    write(ctx, 'X', x1 - 16, y + 2, { size: 50, font: TITLE, color: BLOOD, align: 'center' });

    const bx = x0 + 2, bw = x1 - x0 - 84, len = bw * (0.55 + r() * 0.4);
    bar(ctx, bx, y + 8, bw, 20, [[len / bw, INK]]);
    ctx.strokeStyle = BLOOD; ctx.lineWidth = 2;
    for (let c = 0; c < 3; c++) { // rachaduras vermelhas na mancha
      let px = bx + 14 + r() * (len - 50), py = y + 18;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let s = 0; s < 3; s++) { px += 7 + r() * 10; py = y + 18 + (r() - 0.5) * 14; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  });
  ctx.fillStyle = 'rgba(26,18,16,0.28)';
  ctx.fillRect(x0, BOTTOM - 66, x1 - x0, 2);
  write(ctx, 'Corrompidos pela Anti Magia', (x0 + x1) / 2, BOTTOM - 34, { size: 28, align: 'center', color: BLOOD, max: x1 - x0 });
}

// data: { view, name, age, level, xp, xpNext, points, magicPoints, skillPoints, attrs, portrait, grimoire, grimoireName,
//         grimoireRarity, grimoireColor, clovers, squad, lineage: { name, rarity, color, crest } | null,
//         trait: { name, rarity, color, icon } | null, lineageBonus: { atributo: pontos } }  (portrait/grimoire: imagens já carregadas, ou null). view: 'personagem' (padrão) ou 'grimorio'.
async function renderProfileImage(data) {
  const group = data.view === 'grimorio' ? MAGIC : PHYSICAL, H = heightFor(group), BOTTOM = H - MARGIN;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const [paper, clovers] = await Promise.all([loadArt('parchment'), loadCloverArt()]);
  drawBook(ctx, H, BOTTOM, paper);
  if (data.view === 'grimorio') {
    grimoirePage(ctx, { ...data, emblem: clovers[data.clovers] });
    if (data.grimoireId === 'antimagia') corruptedPage(ctx, MAGIC, BOTTOM);
    else attributesPage(ctx, data, MAGIC, data.magicPoints, !data.grimoireName, BOTTOM);
  } else {
    personPage(ctx, data);
    attributesPage(ctx, data, PHYSICAL, data.points, false, BOTTOM);
  }
  return canvas.toBuffer('image/png');
}

module.exports = { renderProfileImage };
