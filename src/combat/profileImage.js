// Imagem do /perfil no estilo de Black Clover: fundo de mangá com chamas de anti-magia (assets/ui/profile_bg),
// páginas de grimório em pergaminho, contorno de nanquim grosso, pinceladas e letra gótica.
const { createCanvas } = require('@napi-rs/canvas');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES } = require('./progression');
const { ATTRIBUTE_CAP } = require('./config');
const { TITLE, BODY, loadArt, loadCloverArt, drawCover } = require('./art');

const W = 1000;
const H = 620;

const INK = '#0c0708';
const PAPER = '#ecd9ae';
const BROWN = '#2a170f'; // texto no pergaminho
const FADED = '#7d6446';
const CREAM = '#f7ead0';
const GOLD = '#d3a94f';
const BLOOD = '#a8101f';

// Atributos de cada página: físicos no perfil do personagem, mágicos no perfil do grimório
const PHYSICAL_GROUP = { title: 'Atributos Físicos', keys: Object.keys(PHYSICAL_ATTRIBUTES), light: '#d3182a', dark: '#6e0712' };
const MAGIC_GROUP = { title: 'Atributos Mágicos', keys: Object.keys(MAGIC_ATTRIBUTES), light: '#7b3fc4', dark: '#32145e' };

// Sorteio sempre igual para a mesma semente: os rasgos e pinceladas não mudam de um /perfil para o outro
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Escreve um texto; `max` encolhe a letra até caber (e corta com "…" se nem assim der).
// `outline` é o contorno de nanquim dos títulos de mangá; `shadow`, a sombra deslocada.
function write(ctx, text, x, y, {
  size = 16, weight = 700, family = BODY, color = BROWN, align = 'left', max = null, min = 13,
  outline = 0, outlineColor = INK, shadow = null,
} = {}) {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const font = s => { ctx.font = `${weight} ${s}px ${family}`; };
  font(size);
  if (max) {
    while (size > min && ctx.measureText(text).width > max) font(--size);
    if (ctx.measureText(text).width > max) {
      while (text.length > 1 && ctx.measureText(`${text}…`).width > max) text = text.slice(0, -1);
      text = `${text}…`;
    }
  }
  ctx.lineJoin = 'round';
  if (shadow) {
    ctx.fillStyle = shadow;
    ctx.strokeStyle = shadow;
    ctx.lineWidth = outline;
    if (outline) ctx.strokeText(text, x + 4, y + 4);
    ctx.fillText(text, x + 4, y + 4);
  }
  if (outline) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = outline;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
}

// Contorno de folha rasgada: pontos ao longo das quatro bordas, tremidos
function tornPoints(x, y, w, h, seed, jag = 2.6) {
  const r = seeded(seed);
  const points = [];
  const edge = (x0, y0, x1, y1) => {
    const steps = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 17));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const k = i ? jag : 0;
      points.push([x0 + (x1 - x0) * t + (r() - 0.5) * 2 * k, y0 + (y1 - y0) * t + (r() - 0.5) * 2 * k]);
    }
  };
  edge(x, y, x + w, y);
  edge(x + w, y, x + w, y + h);
  edge(x + w, y + h, x, y + h);
  edge(x, y + h, x, y);
  return points;
}

// Retícula de mangá: bolinhas que somem conforme se afastam do canto (cx, cy)
function screentone(ctx, cx, cy, radius, color) {
  ctx.fillStyle = color;
  const step = 9;
  for (let j = -radius; j <= radius; j += step) {
    for (let i = -radius; i <= radius; i += step) {
      const px = cx + i + (Math.round(j / step) % 2 ? step / 2 : 0);
      const d = Math.hypot(px - cx, j) / radius;
      if (d >= 1) continue;
      ctx.beginPath(); ctx.arc(px, cy + j, 2.7 * (1 - d), 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Trevo desenhado (marca d'água e lugares vazios); o emblema pintado fica em assets/trevos
function cloverShape(ctx, cx, cy, r, color, leaves = 3) {
  ctx.fillStyle = color;
  for (let i = 0; i < leaves; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i * Math.PI * 2) / leaves);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-0.2 * r, -0.25 * r, -0.8 * r, -0.55 * r, -0.42 * r, -0.93 * r);
    ctx.bezierCurveTo(-0.22 * r, -1.1 * r, -0.03 * r, -0.98 * r, 0, -0.78 * r);
    ctx.bezierCurveTo(0.03 * r, -0.98 * r, 0.22 * r, -1.1 * r, 0.42 * r, -0.93 * r);
    ctx.bezierCurveTo(0.8 * r, -0.55 * r, 0.2 * r, -0.25 * r, 0, 0);
    ctx.fill();
    ctx.restore();
  }
}

// Página de grimório: pergaminho rasgado, contorno de nanquim, sombra dura e fio dourado por dentro
function page(ctx, paper, x, y, w, h, { seed = 7, tone = true } = {}) {
  const points = tornPoints(x, y, w, h, seed);
  ctx.save();
  ctx.translate(7, 8);
  polygon(ctx, points);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  polygon(ctx, points);
  ctx.clip();
  ctx.fillStyle = PAPER;
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  if (paper) drawCover(ctx, paper, x - 4, y - 4, w + 8, h + 8);
  const age = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.25, x + w / 2, y + h / 2, Math.hypot(w, h) * 0.6);
  age.addColorStop(0, 'rgba(120,70,20,0)');
  age.addColorStop(1, 'rgba(110,62,18,0.42)');
  ctx.fillStyle = age;
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  if (tone) screentone(ctx, x + w, y + h, 90, 'rgba(60,28,10,0.3)');
  ctx.restore();

  ctx.lineJoin = 'miter';
  polygon(ctx, points);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(122,72,24,0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 9, y + 9, w - 18, h - 18);
}

// Pincelada: começo grosso, ponta que afina e fiapos de tinta seca
function brush(ctx, x, y, w, h, color, seed) {
  if (w <= 0) return;
  const r = seeded(seed);
  const top = [];
  const bottom = [];
  const steps = Math.max(3, Math.round(w / 14));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const thin = t > 0.82 ? 1 - (t - 0.82) * 2.6 : 1;
    top.push([x + w * t, y - (h / 2) * thin + (r() - 0.5) * h * 0.28]);
    bottom.unshift([x + w * t, y + (h / 2) * thin + (r() - 0.5) * h * 0.28]);
  }
  ctx.fillStyle = color;
  polygon(ctx, [...top, ...bottom]);
  ctx.fill();
  for (let i = 0; i < 4; i++) { // fiapos na ponta
    const fy = y + (i - 1.5) * h * 0.24;
    ctx.fillRect(x + w - 4, fy, 6 + r() * Math.min(20, w * 0.18), 1.4);
  }
}

// Etiqueta preta inclinada, com o texto em letra gótica
function tag(ctx, text, x, y, { size = 26, color = CREAM, fill = INK, center = false } = {}) {
  ctx.font = `400 ${size}px ${TITLE}`;
  const w = ctx.measureText(text).width + 34;
  const h = size + 10;
  const left = center ? x - w / 2 : x;
  polygon(ctx, [[left + 8, y - h / 2], [left + w, y - h / 2 - 2], [left + w - 8, y + h / 2], [left, y + h / 2 + 2]]);
  ctx.fillStyle = fill;
  ctx.fill();
  write(ctx, text, left + w / 2, y + 1, { size, weight: 400, family: TITLE, color, align: 'center' });
  return w;
}

function background(ctx, art) {
  if (art) {
    drawCover(ctx, art, 0, 0, W, H);
    return;
  }
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.7);
  bg.addColorStop(0, '#2a1a1c'); bg.addColorStop(1, '#070506');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
}

// Repinta o emblema verde de 4 folhas (assets/trevos/4.png) em ouro, pelo claro e escuro de cada ponto
const GOLD_RAMP = [[0, [18, 10, 4]], [0.3, [40, 24, 6]], [0.6, [205, 160, 66]], [1, [255, 238, 184]]];
let goldClover = null;
function gildedClover(img) {
  if (goldClover) return goldClover;
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, img.width, img.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const light = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const k = GOLD_RAMP.findIndex(([at], n) => n && light <= at);
    const [[a, from], [b, to]] = k > 0 ? [GOLD_RAMP[k - 1], GOLD_RAMP[k]] : GOLD_RAMP.slice(-2);
    const t = Math.min(1, (light - a) / (b - a));
    for (let c = 0; c < 3; c++) d[i + c] = from[c] + (to[c] - from[c]) * t;
  }
  ctx.putImageData(pixels, 0, 0);
  goldClover = canvas;
  return canvas;
}

// Selo do nível: o trevo de quatro folhas em ouro com o número no meio
function levelSeal(ctx, clover, level, cx, cy) {
  const size = 205; // a imagem tem um brilho em volta; o trevo em si ocupa pouco mais da metade
  ctx.drawImage(gildedClover(clover), cx - size / 2, cy - size / 2, size, size);
  write(ctx, String(level), cx, cy + 2, { size: 46, weight: 400, family: TITLE, color: CREAM, align: 'center', outline: 8 });
}

// Faixa de cima: nome, idade, esquadrão, XP e nível (igual nas duas páginas)
function drawHeader(ctx, data) {
  brush(ctx, 30, 72, 720, 70, 'rgba(8,4,5,0.82)', 11);
  write(ctx, data.name, 58, 66, {
    size: 66, weight: 400, family: TITLE, color: CREAM, max: 505, min: 28, outline: 9, shadow: BLOOD,
  });

  const age = data.age == null ? 'Idade desconhecida' : `${data.age} anos`;
  const w = write(ctx, age, 60, 120, { size: 22, color: CREAM, outline: 5 });
  if (data.squad) tag(ctx, data.squad, 60 + w + 16, 119, { size: 23, fill: BLOOD });
  else write(ctx, 'Sem esquadrão', 60 + w + 20, 120, { size: 22, weight: 500, color: '#c9b795', outline: 5 });

  const x = 590, width = 200;
  write(ctx, 'XP', x, 99, { size: 27, weight: 400, family: TITLE, color: GOLD, outline: 5 });
  write(ctx, data.xpNext ? `${data.xp ?? 0} / ${data.xpNext}` : 'MÁXIMO', x + width, 100, { size: 19, color: CREAM, align: 'right', outline: 5 });
  const frac = data.xpNext ? Math.max(0, Math.min(1, (data.xp ?? 0) / data.xpNext)) : 1;
  polygon(ctx, [[x + 6, 113], [x + width + 6, 113], [x + width, 127], [x, 127]]);
  ctx.fillStyle = 'rgba(12,7,8,0.9)'; ctx.fill();
  brush(ctx, x + 6, 120, (width - 8) * frac, 9, GOLD, 23);
  polygon(ctx, [[x + 6, 113], [x + width + 6, 113], [x + width, 127], [x, 127]]);
  ctx.strokeStyle = 'rgba(211,169,79,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();

  write(ctx, 'NÍVEL', 815, 56, { size: 27, weight: 400, family: TITLE, color: GOLD, align: 'right', outline: 5 });
  levelSeal(ctx, data.levelClover, data.level, 888, 84);
}

// Retrato como um quadro de mangá, um pouco torto; sem imagem, linhas de velocidade e o trevo
function drawPortrait(ctx, img, x, y, w, h) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-0.025);
  const [l, t] = [-w / 2, -h / 2];
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(l + 8, t + 9, w, h);
  ctx.fillStyle = CREAM;
  ctx.fillRect(l, t, w, h);

  const [ix, iy, iw, ih] = [l + 9, t + 9, w - 18, h - 18];
  ctx.save();
  ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
  ctx.fillStyle = '#1a0f12';
  ctx.fillRect(ix, iy, iw, ih);
  if (img) {
    drawCover(ctx, img, ix, iy, iw, ih);
  } else {
    const r = seeded(31);
    ctx.fillStyle = 'rgba(247,234,208,0.2)';
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + r() * 0.08;
      const from = 75 + r() * 55;
      polygon(ctx, [
        [Math.cos(a) * from, Math.sin(a) * from],
        [Math.cos(a - 0.022) * 260, Math.sin(a - 0.022) * 260],
        [Math.cos(a + 0.022) * 260, Math.sin(a + 0.022) * 260],
      ]);
      ctx.fill();
    }
    cloverShape(ctx, 0, 0, 62, 'rgba(211,169,79,0.6)');
  }
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(ix, iy, iw, ih);
  ctx.lineWidth = 5;
  ctx.strokeRect(l, t, w, h);
  ctx.restore();
}

// Grimório flutuando: brilho na cor da raridade, capa inclinada e páginas presas na lombada
function drawBook(ctx, img, x, y, w, h, color, tilt = -0.05) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(tilt);
  const [l, t] = [-w / 2, -h / 2];
  ctx.shadowColor = color ?? 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = color ? 30 : 12;
  ctx.fillStyle = INK;
  ctx.fillRect(l - 3, t - 3, w + 6, h + 6);
  ctx.shadowBlur = 0;
  if (img) {
    drawCover(ctx, img, l, t, w, h);
  } else {
    ctx.fillStyle = '#33232c';
    ctx.fillRect(l, t, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(l, t, w * 0.13, h);
    cloverShape(ctx, w * 0.06, 0, w * 0.27, 'rgba(211,169,79,0.45)');
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(l, t, w, h);
  ctx.restore();
}

// Barras dos atributos em pincelada. `bonus`: pontos de linhagem/traço, em dourado na barra e como "+N"; o número é o total
function drawAttributes(ctx, x, y, w, h, group, data, points, locked = false) {
  page(ctx, data.paper, x, y, w, h, { seed: 5 });
  cloverShape(ctx, x + w * 0.62, y + h * 0.56, Math.min(w, h) * 0.4, 'rgba(96,52,20,0.09)');
  tag(ctx, group.title, x + 16, y + 34, { size: 31 });

  const left = [];
  if (points) left.push(`${points} ${points === 1 ? 'ponto' : 'pontos'}`);
  if (data.skillPoints) left.push(`${data.skillPoints} ${data.skillPoints === 1 ? 'habilidade' : 'habilidades'}`); // para comprar magias na árvore do site
  if (locked) left.splice(0, left.length, 'Liberados na Cerimônia');
  if (left.length) write(ctx, left.join('  ·  '), x + w - 24, y + 34, { size: 19, color: locked ? FADED : BLOOD, align: 'right' });

  const top = y + 58;
  const gap = (h - 68) / group.keys.length;
  const barX = x + 232;
  const barW = w - 232 - 92;
  const barH = Math.min(16, gap * 0.42);
  group.keys.forEach((key, i) => {
    const cy = top + gap * i + gap / 2;
    const own = data.attrs[key] ?? 0;
    const bonus = data.lineageBonus?.[key] ?? 0;
    const lw = write(ctx, ATTRIBUTES[key], x + 26, cy, { size: 23 });
    if (bonus) write(ctx, `+${bonus}`, x + 26 + lw + 6, cy, { size: 17, color: '#8a5a00' });

    const part = v => barW * Math.max(0, Math.min(1, v / ATTRIBUTE_CAP));
    brush(ctx, barX, cy, barW, barH, 'rgba(70,38,16,0.17)', 100 + i);
    const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    g.addColorStop(0, group.dark); g.addColorStop(1, group.light);
    if (bonus) brush(ctx, barX, cy, part(own + bonus), barH, '#c48a14', 200 + i);
    brush(ctx, barX, cy, part(own), barH, g, 200 + i);
    ctx.fillStyle = 'rgba(42,23,15,0.45)'; // marcas a cada décimo da barra
    for (let t = 1; t < 10; t++) ctx.fillRect(barX + (barW * t) / 10, cy + barH / 2 + 3, 1.5, 4);

    write(ctx, String(own + bonus), x + w - 26, cy, { size: 36, weight: 400, family: TITLE, color: own + bonus ? BROWN : FADED, align: 'right' });
  });
}

// Trevo do grimório com o número de folhas escrito ao lado; `center` centraliza em x
function cloverLine(ctx, data, x, y, { center = false, color = BROWN, outline = 0 } = {}) {
  if (!data.clovers) return;
  const label = `Trevo de ${data.clovers} folhas`;
  const size = 42;
  ctx.font = `700 21px ${BODY}`;
  const total = size + 8 + ctx.measureText(label).width;
  const left = center ? x - total / 2 : x;
  if (data.emblem) ctx.drawImage(data.emblem, left, y - size / 2, size, size);
  write(ctx, label, left + size + 8, y, { size: 21, color: data.clovers === 5 ? (outline ? '#ff6b73' : BLOOD) : color, outline });
}

// Quadro do grimório na página do personagem
function grimoireCard(ctx, data, x, y, w, h) {
  const has = !!data.grimoireName;
  page(ctx, data.paper, x, y, w, h, { seed: 13 });
  drawBook(ctx, data.grimoire, x + 20, y + 10, 100, h - 28, data.grimoireColor);
  const tx = x + 144;
  write(ctx, 'GRIMÓRIO', tx, y + 23, { size: 15, color: FADED });
  write(ctx, has ? data.grimoireName : 'Sem grimório', tx, y + 52, { size: 40, weight: 400, family: TITLE, color: has ? BROWN : FADED, max: w - 160, min: 20 });
  if (has) tag(ctx, data.grimoireRarity, tx, y + 85, { size: 21, color: data.grimoireColor });
  else write(ctx, 'Recebido na Cerimônia', tx, y + 85, { size: 19, weight: 500, color: FADED, max: w - 160 });
  cloverLine(ctx, data, tx - 4, y + 115);
}

// Quadro de linhagem ou traço: imagem, nome e raridade, centralizados
function bondCard(ctx, data, label, item, x, y, w, h, seed) {
  page(ctx, data.paper, x, y, w, h, { seed, tone: false });
  const cx = x + w / 2;
  write(ctx, label, cx, y + 17, { size: 15, color: FADED, align: 'center' });
  if (item?.image) ctx.drawImage(item.image, cx - 30, y + 25, 60, 60);
  else cloverShape(ctx, cx, y + 56, 28, 'rgba(96,52,20,0.25)');
  write(ctx, item?.name ?? (label === 'LINHAGEM' ? 'Sem linhagem' : 'Sem traço'), cx, y + 98,
    { size: 28, weight: 400, family: TITLE, color: item ? BROWN : FADED, align: 'center', max: w - 26, min: 16 });
  if (item) tag(ctx, item.rarity, cx, y + 120, { size: 17, color: item.color, center: true });
}

function renderCharacterPage(ctx, data) {
  drawPortrait(ctx, data.portrait, 44, 154, 262, 276);
  drawAttributes(ctx, 326, 150, 628, 284, PHYSICAL_GROUP, data, data.points);

  grimoireCard(ctx, data, 46, 450, 408, 138);
  bondCard(ctx, data, 'LINHAGEM', data.lineage && { ...data.lineage, image: data.lineage.crest }, 470, 450, 234, 138, 17);
  bondCard(ctx, data, 'TRAÇO', data.trait && { ...data.trait, image: data.trait.icon }, 720, 450, 234, 138, 19);
}

// Círculo mágico atrás do grimório
function magicCircle(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = 0.75;
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  for (const [k, lw] of [[1, 2.5], [0.91, 1], [0.66, 1]]) {
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) { // risquinhos entre os dois anéis de fora
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.91, Math.sin(a) * r * 0.91);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.stroke();
  }
  for (const turn of [0, Math.PI / 4]) {
    ctx.save(); ctx.rotate(turn);
    const s = r * 0.66 * Math.SQRT1_2;
    ctx.strokeRect(-s, -s, s * 2, s * 2);
    ctx.restore();
  }
  ctx.restore();
}

// Página do grimório: o livro flutuando sobre o círculo mágico à esquerda; atributos mágicos à direita
function renderGrimoirePage(ctx, data) {
  const has = !!data.grimoireName;
  const color = data.grimoireColor ?? GOLD;
  magicCircle(ctx, 206, 322, 160, color);
  drawBook(ctx, data.grimoire, 108, 182, 196, 264, data.grimoireColor, -0.07);

  write(ctx, has ? data.grimoireName : 'Sem grimório', 206, 497, {
    size: 52, weight: 400, family: TITLE, color: CREAM, align: 'center', max: 300, min: 22, outline: 8, shadow: BLOOD,
  });
  if (has) tag(ctx, data.grimoireRarity, 206, 537, { size: 24, color, center: true });
  else write(ctx, 'Recebido na Cerimônia', 206, 537, { size: 21, color: CREAM, align: 'center', outline: 5 });
  cloverLine(ctx, data, 206, 575, { center: true, color: CREAM, outline: 5 });

  if (data.grimoireId === 'antimagia') drawCorruptedAttributes(ctx, 390, 152, 564, 436, MAGIC_GROUP, data);
  else drawAttributes(ctx, 390, 152, 564, 436, MAGIC_GROUP, data, data.magicPoints, !has);
}

// Anti Magia: quem tem esse grimório não usa magia, então os atributos mágicos aparecem corrompidos. Nome rasurado e
// tremido, a barra tomada por uma mancha negra rachada de anti-magia, e no lugar do número um X de sangue.
function drawCorruptedAttributes(ctx, x, y, w, h, group, data) {
  page(ctx, data.paper, x, y, w, h, { seed: 5 });
  // Manchas de anti-magia escorrendo pela página
  const r = seeded(666);
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const cx = x + 20 + r() * (w - 40), cy = y + 50 + r() * (h - 70), rad = 6 + r() * 26;
    ctx.fillStyle = `rgba(12,7,8,${0.08 + r() * 0.14})`;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2, rr = rad * (0.6 + r() * 0.6);
      k ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.fill();
  }
  ctx.restore();
  cloverShape(ctx, x + w * 0.62, y + h * 0.56, Math.min(w, h) * 0.4, 'rgba(12,7,8,0.06)', 5);
  tag(ctx, group.title, x + 16, y + 34, { size: 31, fill: '#1a0a0c', color: '#c9b9a0' });
  write(ctx, 'Corrompidos pela Anti Magia', x + w - 24, y + 34, { size: 19, color: BLOOD, align: 'right' });

  const top = y + 58;
  const gap = (h - 68) / group.keys.length;
  const barX = x + 232;
  const barW = w - 232 - 92;
  const barH = Math.min(16, gap * 0.42);
  group.keys.forEach((key, i) => {
    const cy = top + gap * i + gap / 2;
    const rr = seeded(900 + i);
    // Nome tremido: uma cópia em sangue deslocada, o nome apagado por cima e um risco de nanquim atravessando
    ctx.save(); ctx.globalAlpha = 0.55;
    write(ctx, ATTRIBUTES[key], x + 26 + 3, cy - 2, { size: 23, color: BLOOD });
    ctx.restore();
    const lw = write(ctx, ATTRIBUTES[key], x + 26, cy, { size: 23, color: FADED });
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 20, cy + 1 + (rr() - 0.5) * 4); ctx.lineTo(x + 32 + lw, cy - 1 + (rr() - 0.5) * 4); ctx.stroke();

    // Barra: trilho vazio, e por cima a mancha negra que come a barra, com rachaduras vermelhas
    brush(ctx, barX, cy, barW, barH, 'rgba(70,38,16,0.17)', 100 + i);
    const len = barW * (0.55 + rr() * 0.45);
    brush(ctx, barX, cy, len, barH * 1.25, INK, 300 + i);
    ctx.strokeStyle = BLOOD; ctx.lineWidth = 1.6;
    for (let c = 0; c < 3; c++) {
      let px = barX + 10 + rr() * (len - 30), py = cy + (rr() - 0.5) * barH * 0.6;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let s = 0; s < 3; s++) { px += 6 + rr() * 10; py += (rr() - 0.5) * barH * 0.9; ctx.lineTo(px, py); }
      ctx.stroke();
    }
    for (let s = 0; s < 6; s++) { // respingos soltos depois da mancha
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(barX + len + 4 + rr() * 40, cy + (rr() - 0.5) * barH * 1.6, 1 + rr() * 2.6, 0, Math.PI * 2); ctx.fill();
    }

    write(ctx, 'X', x + w - 34, cy, { size: 36, weight: 400, family: TITLE, color: BLOOD, align: 'center' });
  });
}

// data: { view, name, age, level, xp, xpNext, points, magicPoints, skillPoints, attrs, portrait, grimoire, grimoireName,
//         grimoireRarity, grimoireColor, clovers, squad, lineage: { name, rarity, color, crest } | null,
//         trait: { name, rarity, color, icon } | null, lineageBonus: { atributo: pontos } }  (portrait/grimoire: imagens já carregadas, ou null). view: 'personagem' (padrão) ou 'grimorio'.
async function renderProfileImage(data) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const [art, paper] = await Promise.all([loadArt('profile_bg'), loadArt('parchment')]);
  const clovers = await loadCloverArt();
  data = { ...data, paper, levelClover: clovers[4], emblem: data.clovers ? clovers[data.clovers] : null };

  background(ctx, art);
  drawHeader(ctx, data);
  if (data.view === 'grimorio') renderGrimoirePage(ctx, data);
  else renderCharacterPage(ctx, data);

  return canvas.toBuffer('image/png');
}

module.exports = { renderProfileImage };
