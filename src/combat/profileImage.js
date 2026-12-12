// Imagem do /perfil: uma "página de grimório" (arte de fundo em assets/ui, com moldura dourada) com a foto do personagem, o grimório, nome, idade, nível e atributos.
const { createCanvas } = require('@napi-rs/canvas');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES } = require('./progression');
const { ATTRIBUTE_CAP } = require('./config');

const W = 1000;
const H = 620;
const { TITLE, BODY: FONT, loadArt, loadCloverArt, drawCover, slashPath } = require('./art');

const GOLD = '#d9b45a';
const GOLD_LIGHT = '#f3dc9a';
const GOLD_DARK = '#8a6a22';
const TEXT = '#efe6d2';
const MUTED = '#a89c82';

// Atributos de cada página: físicos no perfil do personagem, mágicos no perfil do grimório
const PHYSICAL_GROUP = { title: 'ATRIBUTOS FÍSICOS', keys: Object.keys(PHYSICAL_ATTRIBUTES), light: '#ff5a36', dark: '#8c0f16' };
const MAGIC_GROUP = { title: 'ATRIBUTOS MÁGICOS', keys: Object.keys(MAGIC_ATTRIBUTES), light: '#a98bff', dark: '#4a3aa8' };

function goldGradient(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, GOLD_LIGHT);
  g.addColorStop(0.5, GOLD);
  g.addColorStop(1, GOLD_DARK);
  return g;
}

// Trevo de `leaves` folhas (o de cinco é o símbolo do anti-magia) com a ponta de cada folha no centro
function cloverPath(ctx, cx, cy, r, leaves = 5) {
  ctx.beginPath();
  for (let i = 0; i < leaves; i++) {
    const a = (i * (360 / leaves) - 90) * (Math.PI / 180);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + Math.PI / 2);
    const k = 0.7; // largura da folha (menor = folhas mais separadas)
    ctx.moveTo(0, -0.14 * r);
    ctx.bezierCurveTo(-0.1 * k * r, -0.35 * r, -0.95 * k * r, -0.55 * r, -0.55 * k * r, -0.93 * r);
    ctx.bezierCurveTo(-0.3 * k * r, -1.1 * r, -0.04 * k * r, -0.95 * r, 0, -0.74 * r);
    ctx.bezierCurveTo(0.04 * k * r, -0.95 * r, 0.3 * k * r, -1.1 * r, 0.55 * k * r, -0.93 * r);
    ctx.bezierCurveTo(0.95 * k * r, -0.55 * r, 0.1 * k * r, -0.35 * r, 0, -0.14 * r);
    ctx.restore();
  }
}

function drawClover(ctx, cx, cy, r, { fill, stroke, lineWidth = 1, leaves = 5 }) {
  cloverPath(ctx, cx, cy, r, leaves);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

// Fundo ilustrado da página; sem o arquivo, um degradê escuro
function background(ctx, art) {
  if (art) {
    drawCover(ctx, art, 0, 0, W, H);
    ctx.fillStyle = 'rgba(8,5,8,0.22)';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const bg = ctx.createRadialGradient(W * 0.4, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, '#241a1c'); bg.addColorStop(1, '#070506');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
}

function framePath(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
}

// Retrato do personagem numa moldura reta, com a sombra vermelha deslocada (como no site)
function drawPortrait(ctx, img, x, y, w, h) {
  ctx.fillStyle = '#6d0a10';
  ctx.fillRect(x + 9, y + 9, w, h);
  ctx.save();
  framePath(ctx, x, y, w, h);
  ctx.clip();
  if (img) {
    ctx.fillStyle = '#0b0712';
    ctx.fillRect(x, y, w, h);
    drawCover(ctx, img, x, y, w, h);
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#2a2040'); g.addColorStop(1, '#0d0816');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    drawClover(ctx, x + w / 2, y + h / 2, 90, { fill: 'rgba(217,180,90,0.18)' });
  }
  // sombra suave embaixo para a moldura "afundar" a foto
  const shade = ctx.createLinearGradient(x, y + h * 0.7, x, y + h);
  shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = shade; ctx.fillRect(x, y, w, h);
  ctx.restore();

  framePath(ctx, x, y, w, h);
  ctx.strokeStyle = goldGradient(ctx, x, y, x + w, y + h);
  ctx.lineWidth = 6; ctx.stroke();
  framePath(ctx, x + 8, y + 8, w - 16, h - 16);
  ctx.strokeStyle = 'rgba(217,180,90,0.45)';
  ctx.lineWidth = 1.5; ctx.stroke();
}

// Grimório: um livro de lado (lombada à esquerda). Com imagem, ela vira a capa; sem imagem, capa de couro lisa.
function drawGrimoire(ctx, img, x, y, w, h) {
  const spine = 14;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.clip();
  if (img) {
    ctx.fillStyle = '#0b0712'; ctx.fillRect(x, y, w, h);
    drawCover(ctx, img, x, y, w, h);
  } else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#3a2a55'); g.addColorStop(1, '#170f26');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(217,180,90,0.55)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(x + spine + 8, y + 8, w - spine - 16, h - 16);
  }
  if (!img) { // lombada
    const sg = ctx.createLinearGradient(x, 0, x + spine, 0);
    sg.addColorStop(0, 'rgba(0,0,0,0.65)'); sg.addColorStop(0.6, 'rgba(255,255,255,0.10)'); sg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = sg; ctx.fillRect(x, y, spine, h);
  }
  ctx.restore();

  ctx.beginPath(); ctx.roundRect(x, y, w, h, 3);
  ctx.strokeStyle = goldGradient(ctx, x, y, x + w, y + h);
  ctx.lineWidth = 4; ctx.stroke();
  for (const cy of img ? [] : [y + h * 0.22, y + h * 0.78]) { // tiras douradas da lombada
    ctx.fillStyle = GOLD;
    ctx.fillRect(x, cy - 2, spine, 4);
  }
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
  return `${text}…`;
}

// Linha com texto no centro e filetes dourados dos lados
function ornamentLine(ctx, x0, x1, y, label) {
  ctx.font = `24px ${TITLE}`;
  ctx.letterSpacing = '3px';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width;
  const cx = (x0 + x1) / 2;
  ctx.strokeStyle = 'rgba(217,180,90,0.6)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(cx - tw / 2 - 18, y); ctx.moveTo(cx + tw / 2 + 18, y); ctx.lineTo(x1, y); ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fillText(label, cx + 2, y + 1);
  ctx.letterSpacing = '0px';
}

// `bonus`: pontos da linhagem, desenhados em dourado na barra e como "+N" ao lado do nome; o número é o total
function drawAttributeRow(ctx, label, value, y, group, bonus = 0) {
  const x = 392;
  const barX = 620;
  const barW = 290;
  const barH = 15;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(label, x, y);
  if (bonus) {
    const lw = ctx.measureText(label).width;
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`+${bonus}`, x + lw + 7, y + 1);
  }

  const seg = barW / 10; // 10 gomos inclinados, cada um vale um décimo do limite
  const total = value + bonus;
  const filled = Math.max(0, Math.min(1, total / ATTRIBUTE_CAP)) * 10;
  const own = Math.max(0, Math.min(1, value / ATTRIBUTE_CAP)) * 10; // daqui para a frente, o pedaço é da linhagem
  for (let i = 0; i < 10; i++) {
    const sx = barX + i * seg;
    slashPath(ctx, sx, y - barH / 2, seg + 2, barH, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fill();
    const part = Math.max(0, Math.min(1, filled - i));
    if (part > 0) {
      ctx.save();
      ctx.clip();
      const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      g.addColorStop(0, group.dark); g.addColorStop(1, group.light);
      ctx.fillStyle = g;
      ctx.fillRect(sx, y - barH / 2, (seg + 2) * part, barH);
      const mine = Math.max(0, Math.min(1, own - i));
      if (part > mine) {
        ctx.fillStyle = goldGradient(ctx, sx, 0, sx + seg, 0);
        ctx.fillRect(sx + (seg + 2) * mine, y - barH / 2, (seg + 2) * (part - mine), barH);
      }
      ctx.restore();
    }
    slashPath(ctx, sx, y - barH / 2, seg + 2, barH, 5);
    ctx.strokeStyle = 'rgba(217,180,90,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  }

  ctx.textAlign = 'right';
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillStyle = GOLD_LIGHT;
  ctx.fillText(String(total), 962 - 4, y + 1);
}

function drawLevelBadge(ctx, cx, cy, level) {
  const r = 56;
  const rg = ctx.createRadialGradient(cx, cy, 6, cx, cy, r);
  rg.addColorStop(0, '#2c2046'); rg.addColorStop(1, '#0d0816');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  drawClover(ctx, cx, cy + 6, 46, { fill: 'rgba(217,180,90,0.14)' });
  ctx.strokeStyle = goldGradient(ctx, cx - r, cy - r, cx + r, cy + r); ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(217,180,90,0.55)';
  ctx.beginPath(); ctx.arc(cx, cy, r - 8, 0, Math.PI * 2); ctx.stroke();

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold 14px ${FONT}`; ctx.letterSpacing = '3px';
  ctx.fillStyle = MUTED;
  ctx.fillText('NÍVEL', cx + 1, cy - 25);
  ctx.letterSpacing = '0px';
  ctx.font = `50px ${TITLE}`;
  ctx.fillStyle = goldGradient(ctx, cx, cy - 20, cx, cy + 30);
  ctx.fillText(String(level), cx, cy + 8);
}

// Barra de XP do nível atual; sem `xpNext` (nível máximo) ela aparece cheia
function drawXpBar(ctx, x, y, w, xp, xpNext) {
  const h = 12;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = `bold 16px ${FONT}`; ctx.letterSpacing = '2px';
  ctx.fillStyle = GOLD;
  ctx.fillText('XP', x, y);
  ctx.letterSpacing = '0px';
  const bx = x + 36;
  const bw = w - 36 - 130;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.roundRect(bx, y - h / 2, bw, h, 6); ctx.fill();
  const frac = xpNext ? Math.max(0, Math.min(1, xp / xpNext)) : 1;
  if (frac > 0) {
    ctx.fillStyle = goldGradient(ctx, bx, 0, bx + bw, 0);
    ctx.beginPath(); ctx.roundRect(bx, y - h / 2, Math.max(h, bw * frac), h, 6); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(217,180,90,0.5)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(bx, y - h / 2, bw, h, 6); ctx.stroke();
  ctx.font = `16px ${FONT}`; ctx.fillStyle = MUTED;
  ctx.fillText(xpNext ? `${xp} / ${xpNext}` : 'MÁXIMO', bx + bw + 12, y + 1);
}

// Selo com os pontos de atributo que ainda dá para gastar (destacado quando há pontos)
function drawPointsTag(ctx, cx, y, points, singular = 'PONTO', plural = 'PONTOS', w = 156) {
  const h = 30;
  const x = cx - w / 2;
  const has = points > 0;
  slashPath(ctx, x, y - h / 2, w, h, 10);
  ctx.fillStyle = has ? 'rgba(179,20,28,0.85)' : 'rgba(0,0,0,0.55)';
  ctx.fill();
  ctx.strokeStyle = has ? GOLD : 'rgba(217,180,90,0.35)'; ctx.lineWidth = has ? 2 : 1.5;
  ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold 17px ${FONT}`; ctx.letterSpacing = '1px';
  ctx.fillStyle = has ? GOLD_LIGHT : MUTED;
  ctx.fillText(`${points} ${points === 1 ? singular : plural}`, cx, y + 1);
  ctx.letterSpacing = '0px';
}

// Trevo do grimório (3, 4 ou 5 folhas), centrado em (cx, cy)
const CLOVER_SIZE = 64;
const drawGrimoireClover = (ctx, image, cx, cy) => ctx.drawImage(image, cx - CLOVER_SIZE / 2, cy - CLOVER_SIZE / 2, CLOVER_SIZE, CLOVER_SIZE);

// Cabeçalho da direita (igual nas duas páginas): nome, subtítulo, nível, pontos e XP
function drawHeader(ctx, data, subtitle, points) {
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let nameSize = 62;
  ctx.font = `${nameSize}px ${TITLE}`;
  while (nameSize > 34 && ctx.measureText(data.name).width > 410) {
    nameSize -= 2;
    ctx.font = `${nameSize}px ${TITLE}`;
  }
  ctx.fillStyle = goldGradient(ctx, 0, 60, 0, 130);
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.fillText(fitText(ctx, data.name, 410), 392, 110);
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.font = `26px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(fitText(ctx, subtitle, 290), 394, 150);
  if (data.trait) { // traço logo acima da linhagem
    ctx.font = `bold 15px ${FONT}`; ctx.letterSpacing = '3px';
    ctx.fillStyle = data.trait.color;
    ctx.fillText(fitText(ctx, `TRAÇO ${data.trait.name.toUpperCase()}`, 410), 394, 37);
    ctx.letterSpacing = '0px';
  }
  if (data.lineage) { // linhagem acima do nome, na cor da raridade dela
    ctx.font = `bold 17px ${FONT}`; ctx.letterSpacing = '3px';
    ctx.fillStyle = data.lineage.color;
    ctx.fillText(fitText(ctx, `LINHAGEM ${data.lineage.name.toUpperCase()}`, 410), 394, 56);
    ctx.letterSpacing = '0px';
  }

  drawLevelBadge(ctx, 880, 100, data.level);
  drawPointsTag(ctx, 880, 178, points ?? 0, 'ATRIBUTO', 'ATRIBUTOS');
  drawPointsTag(ctx, 700, 142, data.skillPoints ?? 0, 'HABILIDADE', 'HABILIDADES', 184); // pontos para comprar magias (árvore do site)
  drawXpBar(ctx, 392, 180, 400, data.xp ?? 0, data.xpNext ?? null);
}

// Lista de atributos de um grupo, começando em y = 205
function drawAttributes(ctx, group, attrs, gap, title = group.title, bonus = {}) {
  let y = 210;
  ornamentLine(ctx, 392, 962, y, title);
  y += 35;
  for (const key of group.keys) {
    drawAttributeRow(ctx, ATTRIBUTES[key], attrs[key] ?? 0, y, group, bonus[key]);
    y += gap;
  }
}

// Página do grimório: capa grande, nome, raridade e trevo à esquerda; atributos mágicos e os pontos mágicos à direita
function renderGrimoirePage(ctx, data) {
  drawGrimoire(ctx, data.grimoire, 72, 58, 260, 340);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold 17px ${FONT}`; ctx.letterSpacing = '4px';
  ctx.fillStyle = GOLD;
  ctx.fillText('GRIMÓRIO', 204, 432);
  ctx.letterSpacing = '0px';
  ctx.strokeStyle = 'rgba(217,180,90,0.5)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(80, 450); ctx.lineTo(328, 450); ctx.stroke();

  let gSize = 40;
  const gName = data.grimoireName ?? 'Sem grimório';
  ctx.font = `${gSize}px ${TITLE}`;
  while (gSize > 20 && ctx.measureText(gName).width > 290) { gSize -= 2; ctx.font = `${gSize}px ${TITLE}`; }
  ctx.fillStyle = data.grimoireName ? goldGradient(ctx, 0, 470, 0, 510) : MUTED;
  ctx.fillText(gName, 204, 490);

  ctx.font = `22px ${FONT}`; ctx.fillStyle = MUTED;
  ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 6; // a linha cai sobre a arte do fundo
  ctx.fillStyle = TEXT;
  if (data.grimoireRarity) {
    const tw = ctx.measureText(data.grimoireRarity).width;
    const shift = data.emblem ? CLOVER_SIZE / 2 + 4 : 0; // abre espaço para o trevo ao lado da raridade
    ctx.fillText(data.grimoireRarity, 204 - shift, 540);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    if (data.emblem) drawGrimoireClover(ctx, data.emblem, 204 - shift + tw / 2 + CLOVER_SIZE / 2 + 8, 540);
  } else {
    ctx.fillText('Recebido na Cerimônia', 204, 540);
  }
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;

  drawHeader(ctx, data, 'Página do Grimório', data.magicPoints);
  drawAttributes(ctx, MAGIC_GROUP, data.attrs, 47, data.grimoireName ? MAGIC_GROUP.title : 'BLOQUEADOS ATÉ A CERIMÔNIA', data.lineageBonus);
}

// data: { view, name, age, level, xp, xpNext, points, magicPoints, skillPoints, attrs, portrait, grimoire, grimoireName,
//         grimoireRarity, clovers, lineage: { name, color, crest } | null, trait: { name, color, icon } | null, lineageBonus: { atributo: pontos } }  (portrait/grimoire: imagens já carregadas, ou null). view: 'personagem' (padrão) ou 'grimorio'.
async function renderProfileImage(data) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const art = await loadArt(data.view === 'grimorio' ? 'grimoire_bg' : 'profile_bg');
  background(ctx, art);
  if (!art) border(ctx);

  data = { ...data, emblem: data.clovers ? (await loadCloverArt())[data.clovers] : null };

  if (data.view === 'grimorio') {
    renderGrimoirePage(ctx, data);
    return canvas.toBuffer('image/png');
  }

  // Coluna esquerda: retrato e grimório
  drawPortrait(ctx, data.portrait, 50, 52, 304, 372);
  if (data.lineage?.crest) ctx.drawImage(data.lineage.crest, 264, 332, 100, 100); // brasão no canto do retrato
  if (data.trait?.icon) ctx.drawImage(data.trait.icon, 40, 332, 100, 100); // ícone do traço no outro canto
  drawGrimoire(ctx, data.grimoire, 50, 446, 104, 126);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = `bold 17px ${FONT}`; ctx.letterSpacing = '4px';
  ctx.fillStyle = GOLD;
  ctx.fillText('GRIMÓRIO', 176, 468);
  ctx.letterSpacing = '0px';
  ctx.strokeStyle = 'rgba(217,180,90,0.5)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(176, 486); ctx.lineTo(354, 486); ctx.stroke();
  // tipo da magia (nome do grimório) e raridade, ao lado da foto
  let gSize = 34;
  const gName = data.grimoireName ?? 'Sem grimório';
  ctx.font = `${gSize}px ${TITLE}`;
  while (gSize > 18 && ctx.measureText(gName).width > 178) { gSize -= 2; ctx.font = `${gSize}px ${TITLE}`; }
  ctx.fillStyle = data.grimoireName ? goldGradient(ctx, 0, 500, 0, 540) : MUTED;
  ctx.fillText(gName, 176, 510);
  if (data.grimoireRarity) {
    ctx.font = `20px ${FONT}`; ctx.fillStyle = MUTED;
    ctx.fillText(data.grimoireRarity, 177, 540);
    // Trevo do grimório logo depois da raridade
    if (data.emblem) drawGrimoireClover(ctx, data.emblem, 177 + ctx.measureText(data.grimoireRarity).width + CLOVER_SIZE / 2 + 4, 543);
  }

  if (data.squad) { // esquadrão, embaixo do grimório
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `bold 15px ${FONT}`; ctx.letterSpacing = '2px'; ctx.fillStyle = GOLD;
    ctx.fillText(fitText(ctx, data.squad.toUpperCase(), 210), 176, 580);
    ctx.letterSpacing = '0px';
  }

  drawHeader(ctx, data, data.age == null ? 'Idade desconhecida' : `${data.age} anos`, data.points);
  drawAttributes(ctx, PHYSICAL_GROUP, data.attrs, 56, PHYSICAL_GROUP.title, data.lineageBonus);

  return canvas.toBuffer('image/png');
}

module.exports = { renderProfileImage };
