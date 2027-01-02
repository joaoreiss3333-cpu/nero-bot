const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, loadArt, drawCover, slashPath } = require('./art');
const { MOVES_PER_TURN } = require('./config');
const { DIRECTIONS, formatCoord, distance, cellsOf } = require('./grid');
const { currentPlayer, checkStep } = require('./battle');
const { listStatus, hasActive } = require('./effects');
const { getAbility } = require('./abilities');
const { cenarioDoCanal } = require('./cenarios');
const { loadEffectIcon } = require('./effectIcons');
const { desenharTerreno, desenharAlto } = require('./terrenoArte');

// Medidas lógicas das imagens, convertidas para pixels reais por SCALE. O mapa e o painel são
// duas imagens separadas, largas e baixas. O Discord as exibe com ~568 px de largura; saem com o dobro
// de pixels para os ícones ficarem nítidos em telas com zoom, no celular e ao ampliar a imagem.
const SCALE = (568 * 2) / 720;
const JPEG_QUALITY = 92; // em PNG o painel passaria de 1,5 MB por jogada e os botões ficariam lentos
const px = v => Math.round(v * SCALE); // tamanho lógico -> pixels da imagem
const W = 720; // largura lógica fixa: com mais jogadores o mapa ganha mais casas, e elas ficam menores
const CELL_ASPECT = 1; // altura / largura de cada casa (1 = casas quadradas)

const PLAYER_COLORS = ['#3b8fe0', '#e0453b', '#3fb950', '#e3b341', '#a371f7', '#f778ba', '#39c5cf', '#ff9248'];
const FONT = BODY;

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Geometria do mapa de uma batalha: o número de casas vem da batalha, a largura da imagem é fixa
function layoutOf(battle) {
  const { cols, rows } = battle;
  const cellW = W / cols;
  const cellH = cellW * CELL_ASPECT;
  return { cols, rows, cellW, cellH, mapW: W, mapH: rows * cellH };
}

const cellOrigin = (L, { col, row }) => ({ x: col * L.cellW, y: row * L.cellH });
const cellCenter = (L, pos) => {
  const o = cellOrigin(L, pos);
  const n = pos.size ?? 1; // inimigo grande: o meio do quadrado dele
  return { x: o.x + (L.cellW * n) / 2, y: o.y + (L.cellH * n) / 2 };
};

// Terreno (a arte da arena; sem o arquivo, um gramado gerado) + grade, com ou sem a coordenada em cada casa.
// Cada combinação de tamanho/coordenadas é desenhada uma vez só.
const backgroundCache = new Map();
function background(L, withLabels, art, artName = '') {
  const key = `${L.cols}x${L.rows}:${withLabels}:${!!art}:${artName}`;
  if (backgroundCache.has(key)) return backgroundCache.get(key);

  const canvas = createCanvas(px(L.mapW), px(L.mapH));
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = 'high'; // reduz retratos e ícones sem serrilhar

  if (art) {
    drawCover(ctx, art, 0, 0, L.mapW, L.mapH);
  } else {
    const rng = mulberry32(7);
    for (let r = 0; r < L.rows; r++) {
      for (let c = 0; c < L.cols; c++) {
        const o = cellOrigin(L, { col: c, row: r });
        ctx.fillStyle = `hsl(${40 + rng() * 20}, ${14 + rng() * 8}%, ${22 + rng() * 7}%)`;
        ctx.fillRect(o.x, o.y, L.cellW + 1, L.cellH + 1);
      }
    }
  }

  ctx.strokeStyle = /glamour/.test(artName) ? 'rgba(84,30,92,0.45)' : 'rgba(240,226,190,0.30)'; // chão claro pede grade escura
  ctx.lineWidth = 1.5;
  for (let c = 0; c <= L.cols; c++) {
    ctx.beginPath(); ctx.moveTo(c * L.cellW, 0); ctx.lineTo(c * L.cellW, L.mapH); ctx.stroke();
  }
  for (let r = 0; r <= L.rows; r++) {
    ctx.beginPath(); ctx.moveTo(0, r * L.cellH); ctx.lineTo(L.mapW, r * L.cellH); ctx.stroke();
  }

  if (withLabels) {
    for (let r = 0; r < L.rows; r++) {
      for (let c = 0; c < L.cols; c++) drawCoordLabel(ctx, L, { col: c, row: r });
    }
  }

  backgroundCache.set(key, canvas);
  return canvas;
}

// Coordenada da casa (ex: C3) no canto superior direito; a letra encolhe junto com a casa
function drawCoordLabel(ctx, L, pos) {
  const size = Math.max(9, Math.round(L.cellH * 0.29));
  ctx.save();
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 3;
  ctx.fillText(formatCoord(pos), (pos.col + 1) * L.cellW - 4, pos.row * L.cellH + 3);
  ctx.restore();
}

// `square`: criaturas (javali) usam o quadrado do meio da imagem inteira, sem o enquadramento de retrato
async function loadAvatar(url, { square = false } = {}) {
  try {
    const img = await loadImage(url);
    // Mesmo enquadramento do /perfil: lá o retrato é cortado no centro numa moldura de 304x372; aqui pegamos
    // esse mesmo trecho central e, dele, o quadrado do meio (o token é redondo e não pode esticar a imagem)
    const frame = square ? 1 : 304 / 372;
    let w = img.width, h = img.height;
    if (w / h > frame) w = h * frame; else h = w / frame;
    const side = Math.min(w, h);
    const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
    const canvas = createCanvas(Math.round(side), Math.round(side));
    canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null; // sem avatar: o token usa a inicial do nome
  }
}

// Ícone do espírito elemental ao lado do personagem: só visual, cresce com o estágio. Um desenho por estágio
// (assets/espiritos/token_<id>_<estágio>.png, como a Salamandra pequena/média/grande) ou um só para todos (token_<id>.png)
const SPIRIT_DIR = path.join(__dirname, '..', '..', 'assets', 'espiritos');
const spiritIcons = new Map(); // id do espírito -> Promise<imagem | null>
const loadSpiritIcon = (id, stage = 1) => {
  const key = `${id}_${stage}`;
  if (!spiritIcons.has(key)) {
    spiritIcons.set(key, loadImage(path.join(SPIRIT_DIR, `token_${key}.png`)).catch(() => loadImage(path.join(SPIRIT_DIR, `token_${id}.png`)).catch(() => null)));
  }
  return spiritIcons.get(key);
};
function drawSpiritIcon(ctx, L, player, icon) {
  const spirit = require('./spirits').getSpirit(player.spirit);
  if (!icon || !spirit) return;
  const { x, y } = cellCenter(L, player.pos);
  const R = Math.min(L.cellH, L.cellW) * 0.43;
  const aspect = icon.width / icon.height;
  const h = Math.min(L.cellH, L.cellW) * require('./spirits').iconSize(spirit, player.spiritStage || 1) / Math.max(1, aspect); // o tamanho vale para o lado maior
  const w = h * aspect;
  // canto de cima, do lado de fora; se o personagem está na ponta direita do mapa, vai para a esquerda
  const side = x + R + w * 0.35 > L.mapW ? -1 : 1;
  const cx = x + side * (R * 0.8 + w * 0.15), cy = y - R * 0.55 - h * 0.1;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 6;
  if (side < 0) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); } // olhando para o personagem
  ctx.drawImage(icon, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
}

function drawToken(ctx, L, player, index, active) {
  const { x, y } = cellCenter(L, player.pos);
  const R = Math.min(L.cellH, L.cellW) * (player.size > 1 ? 0.45 * player.size : 0.43); // o token ocupa quase a casa toda e encolhe junto com ela
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + R - 2, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  if (active) {
    ctx.save();
    ctx.shadowColor = '#ff2a32';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, R + 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.clip();
  if (player.avatar) {
    ctx.drawImage(player.avatar, x - R, y - R, R * 2, R * 2);
  } else {
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(R * 1.2)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.name.charAt(0).toUpperCase(), x, y + 1);
  }
  ctx.restore();

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
}

// Carneiro de algodão (Ovelha Dorminhoca): ocupa as N×N casas da invocação. Lã em tufos, cara escura e chifres enrolados,
// com o anel tracejado na cor do time do dono
function drawSheep(ctx, L, summon, index) {
  const n = summon.size ?? 1;
  const x = summon.pos.col * L.cellW + (L.cellW * n) / 2;
  const y = summon.pos.row * L.cellH + (L.cellH * n) / 2;
  const R = Math.min(L.cellH, L.cellW) * n * 0.44;
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 3, y + R * 0.8, R * 0.95, R * 0.28, 0, 0, Math.PI * 2); ctx.fill();

  // Lã: um anel de tufos em volta de um miolo, tudo branco-creme
  ctx.fillStyle = '#f4efe6';
  ctx.strokeStyle = '#cfc6b6';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * R * 0.7, y + Math.sin(a) * R * 0.62, R * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(x, y, R * 0.78, R * 0.7, 0, 0, Math.PI * 2); ctx.fill();

  // Cara e chifres
  const hy = y - R * 0.05;
  ctx.fillStyle = '#4a3b33';
  ctx.beginPath(); ctx.ellipse(x, hy, R * 0.28, R * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d9b77a';
  ctx.lineWidth = Math.max(3, R * 0.09);
  for (const side of [-1, 1]) { // o mesmo chifre enrolado, espelhado de cada lado da cara
    ctx.save();
    ctx.translate(x, hy);
    ctx.scale(side, 1);
    ctx.beginPath(); ctx.arc(R * 0.36, -R * 0.12, R * 0.16, Math.PI * 1.1, Math.PI * 2.6); ctx.stroke();
    ctx.restore();
  }
  // Olhos fechados (dorminhoca)
  ctx.strokeStyle = '#f4efe6';
  ctx.lineWidth = Math.max(2, R * 0.04);
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(x + side * R * 0.11, hy - R * 0.02, R * 0.06, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.arc(x, y, R * 1.02, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// Ícones próprios das invocações (assets/summons): carregados uma vez e cortados num quadrado, com o rosto mais para cima
const SUMMON_DIR = path.join(__dirname, '..', '..', 'assets', 'summons');
const summonIcons = new Map(); // nome do arquivo -> Promise<canvas | null>
function loadSummonIcon(file) {
  if (!summonIcons.has(file)) {
    summonIcons.set(file, loadImage(path.join(SUMMON_DIR, file)).then(img => {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) * 0.2; // retrato: puxa o corte para cima, onde fica a cabeça
      const c = createCanvas(Math.round(side), Math.round(side));
      c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, c.width, c.height);
      return c;
    }).catch(() => null)); // sem o arquivo: cai no desenho padrão
  }
  return summonIcons.get(file);
}

// Invocação com ícone próprio: a imagem num círculo que cobre as N×N casas dela, com o anel tracejado na cor do time
function drawIconSummon(ctx, L, summon, icon, index) {
  const n = summon.size ?? 1;
  const x = summon.pos.col * L.cellW + (L.cellW * n) / 2;
  const y = summon.pos.row * L.cellH + (L.cellH * n) / 2;
  const R = Math.min(L.cellH, L.cellW) * n * (n > 1 ? 0.45 : 0.4);
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + R - 2, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(icon, x - R, y - R, R * 2, R * 2);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// Duplicata Real: um clone do dono, então usa o mesmo ícone dele, sem escurecer (só o anel tracejado mostra que é invocação)
function drawMirrorClone(ctx, L, summon, owner, index) {
  const { x, y } = cellCenter(L, summon.pos);
  const R = Math.min(L.cellH, L.cellW) * 0.4;
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + R - 2, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.clip();
  if (owner?.avatar) {
    ctx.drawImage(owner.avatar, x - R, y - R, R * 2, R * 2);
  } else {
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(R * 1.2)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((owner?.name ?? '?').charAt(0).toUpperCase(), x, y + 1);
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// Barra de vida embaixo da invocação (verde, amarela ou vermelha conforme o que sobrou), da largura das casas dela,
// com a vida atual escrita por cima
// Barrinha azul fina no pé da casa: a mana dos humanos da masmorra
function drawNpcMana(ctx, L, p) {
  const n = p.size ?? 1;
  const w = L.cellW * n * (n > 1 ? 0.6 : 0.86), h = Math.max(5, L.cellH * 0.09);
  const x = p.pos.col * L.cellW + (L.cellW * n - w) / 2, y = (p.pos.row + n) * L.cellH - h - 1;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#3f8cff';
  ctx.fillRect(x, y, w * Math.max(0, p.mana / p.maxMana), h);
}

// `lift`: sobe a barra para caber a de mana embaixo
function drawSummonHp(ctx, L, summon, lift = 0) {
  if (!summon.maxHp) return;
  const n = summon.size ?? 1;
  const w = L.cellW * n * (n > 1 ? 0.6 : 0.86);
  const h = Math.max(11, L.cellH * 0.2);
  const x = summon.pos.col * L.cellW + (L.cellW * n - w) / 2;
  const y = (summon.pos.row + n) * L.cellH - h - 2 - lift;
  const frac = Math.max(0, summon.hp / summon.maxHp);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = frac > 0.5 ? '#3fae4c' : frac > 0.25 ? '#c9a22c' : '#c43a31';
  ctx.fillRect(x, y, w * frac, h);
  ctx.font = `bold ${Math.round(h * 0.85)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.fillStyle = '#fff';
  const label = n > 1 ? `${summon.hp}/${summon.maxHp}` : `${summon.hp}`; // casa pequena: só a vida atual, para caber
  ctx.strokeText(label, x + w / 2, y + h / 2 + 1);
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

// Clone invocado: o mesmo rosto do dono, escurecido e com anel tracejado na cor dele, para parecer outra figura no mapa
function drawSummon(ctx, L, summon, owner, index, icon) {
  if (icon) return drawIconSummon(ctx, L, summon, icon, index);
  if (summon.look === 'ovelha') return drawSheep(ctx, L, summon, index);
  if (summon.look === 'espelho') return drawMirrorClone(ctx, L, summon, owner, index);
  const { x, y } = cellCenter(L, summon.pos);
  const R = Math.min(L.cellH, L.cellW) * 0.38;
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + R - 2, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.clip();
  if (owner?.avatar) {
    ctx.drawImage(owner.avatar, x - R, y - R, R * 2, R * 2);
  } else {
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
  }
  ctx.fillStyle = 'rgba(20,0,0,0.55)'; // escurece: é uma sombra, não a pessoa
  ctx.fillRect(x - R, y - R, R * 2, R * 2);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  while (text.length > 1 && ctx.measureText(text + '…').width > maxWidth) text = text.slice(0, -1);
  return text + '…';
}

// ---------- Painel de status: mesmo visual do site (tinta preta, pergaminho, cortes inclinados e vermelho anti-magia) ----------
const INK = '#0b090a';
const PARCH = '#1a1415';
const PAPER = '#eadfc4';
const GOLD = '#d6ab4e';
const RED = '#b3141c';
const DISPLAY = TITLE;

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Caixa de tinta: sombra deslocada, preenchimento (cor ou pergaminho) e contorno, com as pontas cortadas
function inkBox(ctx, x, y, w, h, { fill = PAPER, shadow = 5, line = 2.5, cut = 10, texture = null } = {}) {
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    slashPath(ctx, x + shadow, y + shadow, w, h, cut); ctx.fill();
  }
  ctx.fillStyle = fill;
  slashPath(ctx, x, y, w, h, cut); ctx.fill();
  if (texture) {
    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = 'multiply'; // a cor da caixa continua valendo, com as fibras do papel por cima
    drawCover(ctx, texture, x, y, w, h);
    ctx.restore();
  }
  slashPath(ctx, x, y, w, h, cut);
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  ctx.stroke();
}

// Texto com contorno de tinta (estilo título de jogo); width 0 = sem contorno
function inkText(ctx, text, x, y, { size = 22, fill = PAPER, stroke = INK, width = 5, align = 'left' } = {}) {
  ctx.save();
  ctx.font = `${size}px ${DISPLAY}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (width) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Ícones das barras (coração, gota, raio), desenhados em vetor num círculo de raio ~r
function iconPath(ctx, kind, cx, cy, r) {
  const s = r * 0.95;
  ctx.beginPath();
  if (kind === 'hp') {
    ctx.moveTo(cx, cy + s * 0.75);
    ctx.bezierCurveTo(cx - s * 1.2, cy - s * 0.05, cx - s * 0.6, cy - s * 0.95, cx, cy - s * 0.35);
    ctx.bezierCurveTo(cx + s * 0.6, cy - s * 0.95, cx + s * 1.2, cy - s * 0.05, cx, cy + s * 0.75);
  } else if (kind === 'mana') {
    ctx.moveTo(cx, cy - s);
    ctx.bezierCurveTo(cx + s * 0.2, cy - s * 0.5, cx + s * 0.7, cy - s * 0.05, cx + s * 0.62, cy + s * 0.35);
    ctx.arc(cx, cy + s * 0.3, s * 0.62, 0.05, Math.PI - 0.05);
    ctx.bezierCurveTo(cx - s * 0.7, cy - s * 0.05, cx - s * 0.2, cy - s * 0.5, cx, cy - s);
  } else {
    const pts = [[0.25, -1], [-0.55, 0.12], [-0.02, 0.12], [-0.25, 1], [0.55, -0.18], [0.02, -0.18]];
    pts.forEach(([a, b], i) => {
      if (i) ctx.lineTo(cx + a * s, cy + b * s); else ctx.moveTo(cx + a * s, cy + b * s);
    });
  }
  ctx.closePath();
}

const BAR_STYLE = {
  hp: { light: '#ef3b3f', dark: '#7a0c12', badge: '#b3141c' },
  mana: { light: '#5fb6f5', dark: '#1f5fae', badge: '#2f7fd6' },
  energy: { light: '#ffd25a', dark: '#e08a12', badge: '#f2b632' },
};

// Barra inclinada com o ícone num selo na ponta esquerda e o valor escrito por cima
function drawBar(ctx, kind, x, y, w, h, value, max) {
  const st = BAR_STYLE[kind];
  const cut = 9;
  ctx.fillStyle = '#241c1e';
  slashPath(ctx, x, y, w, h, cut); ctx.fill();

  const frac = Math.max(0, Math.min(1, value / max));
  if (frac > 0) {
    ctx.save();
    slashPath(ctx, x, y, w, h, cut); ctx.clip();
    const fw = Math.max(h, w * frac);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, st.light); g.addColorStop(1, st.dark);
    ctx.fillStyle = g;
    slashPath(ctx, x, y, fw, h, cut); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; // brilho em cima
    ctx.fillRect(x, y + 3, fw, h * 0.2);
    ctx.restore();
  }
  slashPath(ctx, x, y, w, h, cut);
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();

  // selo do ícone
  const br = h * 0.72, bx = x + 2, by = y + h / 2;
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(bx + 2, by + 2, br, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PAPER;
  ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
  iconPath(ctx, kind, bx, by + (kind === 'mana' ? 1 : 0), br * 0.62);
  ctx.fillStyle = st.badge; ctx.fill();
  ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();

  ctx.save();
  ctx.font = `bold 17px ${BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeText(`${value}/${max}`, x + (w + br) / 2, y + h / 2 + 1);
  ctx.fillStyle = '#fff'; ctx.fillText(`${value}/${max}`, x + (w + br) / 2, y + h / 2 + 1);
  ctx.restore();
}

// Retrato redondo do jogador com o anel na cor do time
function drawPortrait(ctx, p, cx, cy, R) {
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(cx + 3, cy + 3, R + 3, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  if (p.avatar) ctx.drawImage(p.avatar, cx - R, cy - R, R * 2, R * 2);
  else {
    ctx.fillStyle = '#4a3f55'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    inkText(ctx, p.name.charAt(0).toUpperCase(), cx, cy + 2, { size: Math.round(R * 1.1), align: 'center', width: 4 });
  }
  ctx.restore();
  ctx.strokeStyle = PLAYER_COLORS[p.team % PLAYER_COLORS.length];
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, Math.PI * 2); ctx.stroke();
}

// Etiqueta pequena e levemente inclinada (ex: "SUA VEZ"), alinhada pela direita em x
function tag(ctx, text, x, y, fill, color = INK) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.05);
  ctx.font = `15px ${DISPLAY}`;
  const w = ctx.measureText(text).width + 18;
  inkBox(ctx, -w, -13, w, 26, { r: 6, fill, shadow: 3, line: 2.5 });
  ctx.font = `15px ${DISPLAY}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, -w / 2, 1);
  ctx.restore();
}

// Ficha (chip) do rodapé: rótulo + valor num selo colorido; devolve a largura
function chip(ctx, x, y, { label, value, valueFill = GOLD }, measure = false) {
  ctx.font = `16px ${DISPLAY}`;
  const lw = ctx.measureText(label).width;
  const vw = value ? ctx.measureText(value).width : 0;
  const w = lw + (value ? vw + 30 : 0) + 24;
  if (measure) return w;
  inkBox(ctx, x, y, w, 32, { r: 16, fill: PAPER, shadow: 3, line: 2.5 });
  ctx.font = `16px ${DISPLAY}`;
  ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 12, y + 17);
  if (value) {
    const vx = x + lw + 20;
    ctx.fillStyle = valueFill;
    roundRectPath(ctx, vx, y + 5, vw + 16, 22, 11); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillText(value, vx + 8, y + 17);
  }
  return w;
}

// Uma linha de fichas centralizada
function chipRow(ctx, y, items) {
  const gap = 12;
  const widths = items.map(it => chip(ctx, 0, 0, it, true));
  let x = (W - widths.reduce((a, b) => a + b, 0) - gap * (items.length - 1)) / 2;
  items.forEach((it, i) => { chip(ctx, x, y, it); x += widths[i] + gap; });
}

// Altura do painel: faixa de título + um cartão por jogador + rodapé do turno
const HEADER_H = 92;
const CARD_H = 82; // cartão sem efeitos; cada linha de efeitos soma FX_ROW
const CARD_GAP = 14;
const CARD_X = 24;
const CARD_W = W - 54;
const PORTRAIT_R = 27;
const TEXT_LEFT = CARD_X + 22 + PORTRAIT_R * 2 + 16; // onde começam o nome, as barras e os efeitos
const TEXT_RIGHT = CARD_X + CARD_W - 14;
const FX_ICON = 38;
const FX_ROW = 44;
const footerHeight = battle => (battle.over ? 10 : 56);

// Fichas das magias ativas e dos efeitos de um jogador, já quebradas em linhas que cabem no cartão: [[{ id, text, x, w }]]
function effectRows(ctx, battle, p) {
  if (battle.phase !== 'combat' || p.hp <= 0) return [];
  ctx.save();
  ctx.font = `bold 17px ${BODY}`;
  const rows = [];
  let x = TEXT_RIGHT;
  for (const e of listStatus(p)) {
    const text = `${e.name}${e.stacks > 1 ? ` x${e.stacks}` : ''}${Number.isFinite(e.turns) ? ` · ${e.turns}t` : ''}`;
    const w = FX_ICON + 6 + ctx.measureText(text).width;
    if (x + w > TEXT_RIGHT) { rows.push([]); x = TEXT_LEFT; }
    rows[rows.length - 1].push({ id: e.id, text, x, w });
    x += w + 16;
  }
  ctx.restore();
  return rows;
}

const cardHeight = rows => CARD_H + (rows.length ? rows.length * FX_ROW + 4 : 0);
// A criatura da caçada não tem cartão: a vida dela aparece no mapa, embaixo do ícone (como nas invocações)
const cardPlayers = battle => battle.players.filter(p => !p.npc);
const cardsHeight = (ctx, battle) => cardPlayers(battle).reduce((sum, p) => sum + cardHeight(effectRows(ctx, battle, p)) + CARD_GAP, 0);
const panelHeight = (ctx, battle) => HEADER_H + cardsHeight(ctx, battle) + footerHeight(battle) + 8;

// Ícone desenhado + nome, acúmulos e turnos restantes
function drawEffectRows(ctx, rows, y, icons) {
  rows.forEach((row, r) => {
    const cy = y + r * FX_ROW + FX_ROW / 2;
    for (const chipFx of row) {
      const icon = icons.get(chipFx.id);
      if (icon) ctx.drawImage(icon, chipFx.x, cy - FX_ICON / 2, FX_ICON, FX_ICON);
      ctx.save();
      ctx.font = `bold 17px ${BODY}`;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(chipFx.text, chipFx.x + FX_ICON + 6, cy + 1);
      ctx.restore();
    }
  });
}

// Fundo de tinta com a arte de anti-magia e moldura dupla (ouro velho sobre preto)
function drawPanelFrame(ctx, h, art) {
  ctx.fillStyle = PARCH;
  ctx.fillRect(0, 0, W, h);
  if (art) drawCover(ctx, art, 0, 0, W, h);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, h - 10);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(11, 11, W - 22, h - 22);
}

// Faixa vermelha do título, com pontas recortadas e sombra dura
function drawBanner(ctx, text) {
  const y = 20, h = 50, notch = 16;
  ctx.font = `30px ${DISPLAY}`;
  const w = Math.min(W - 60, ctx.measureText(text).width + 110);
  const x = (W - w) / 2;
  const shape = (dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(x + dx, y + dy);
    ctx.lineTo(x + w + dx, y + dy);
    ctx.lineTo(x + w - notch + dx, y + h / 2 + dy);
    ctx.lineTo(x + w + dx, y + h + dy);
    ctx.lineTo(x + dx, y + h + dy);
    ctx.lineTo(x + notch + dx, y + h / 2 + dy);
    ctx.closePath();
  };
  ctx.fillStyle = INK; shape(5, 5); ctx.fill();
  ctx.fillStyle = RED; shape(0, 0); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; // brilho
  ctx.fillRect(x + notch, y + 4, w - notch * 2, 9);
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round'; shape(0, 0); ctx.stroke();
  inkText(ctx, text, W / 2, y + h / 2 + 2, { size: 34, fill: '#fff3d6', width: 6, align: 'center' });
}

// Painel de status: um cartão por jogador (retrato, nome e barras) e, no fim, o resumo do turno
function drawPanel(ctx, battle, art, icons) {
  const panelH = panelHeight(ctx, battle);
  const placing = battle.phase === 'placement';
  const cur = battle.phase === 'combat' ? currentPlayer(battle) : null;

  drawPanelFrame(ctx, panelH, art.panel);
  drawBanner(ctx, placing ? 'POSICIONAMENTO' : battle.over ? 'BATALHA ENCERRADA' : 'BATALHA EM CAMPO');

  const cardX = CARD_X, cardW = CARD_W;
  let nextY = HEADER_H;
  cardPlayers(battle).forEach(p => {
    const rows = effectRows(ctx, battle, p);
    const cardH = cardHeight(rows);
    const y = nextY;
    nextY += cardH + CARD_GAP;
    const isTurn = cur === p && !battle.over;
    const down = p.hp <= 0;

    ctx.save();
    if (down) ctx.globalAlpha = 0.5; // quem caiu fica apagado
    inkBox(ctx, cardX, y, cardW, cardH, { fill: isTurn ? '#ffd9a0' : '#ffffff', shadow: 5, cut: 14, texture: art.paper });
    if (!art.paper) inkBox(ctx, cardX, y, cardW, cardH, { fill: isTurn ? '#ffd9a0' : PAPER, shadow: 0, cut: 14 });
    ctx.save(); // faixa lateral na cor do time
    slashPath(ctx, cardX, y, cardW, cardH, 14); ctx.clip();
    ctx.fillStyle = PLAYER_COLORS[p.team % PLAYER_COLORS.length];
    ctx.fillRect(cardX, y, 20, cardH);
    ctx.restore();
    slashPath(ctx, cardX, y, cardW, cardH, 14);
    ctx.strokeStyle = isTurn ? RED : INK; ctx.lineWidth = isTurn ? 4 : 3; ctx.stroke();

    const R = PORTRAIT_R;
    drawPortrait(ctx, p, cardX + 24 + R, y + CARD_H / 2, R);

    const left = TEXT_LEFT;
    const right = TEXT_RIGHT;
    ctx.font = `27px ${DISPLAY}`;
    inkText(ctx, fitText(ctx, p.name, right - left - 150), left, y + 21, { size: 27, fill: INK, width: 0 });

    const barY = y + 42, barH = 26, gap = 16;
    const bx = left + 14; // espaço para o selo do ícone
    const barW = (right - bx - gap * 2) / 3;
    drawBar(ctx, 'hp', bx, barY, barW, barH, Math.max(0, p.hp), p.maxHp);
    drawBar(ctx, 'mana', bx + barW + gap, barY, barW, barH, p.mana, p.maxMana);
    drawBar(ctx, 'energy', bx + 2 * (barW + gap), barY, barW, barH, p.energy, p.maxEnergy);
    drawEffectRows(ctx, rows, y + CARD_H - 4, icons);
    ctx.restore();

    if (isTurn) tag(ctx, 'SUA VEZ', right + 2, y + 18, RED, PAPER);
    else if (down) tag(ctx, 'FORA DE COMBATE', right + 2, y + 18, '#b9b4c0');
    else if (battle.over) tag(ctx, 'VITÓRIA', right + 2, y + 18, GOLD);
    else if (placing) tag(ctx, p.pos ? 'PRONTO' : 'AGUARDANDO', right + 2, y + 18, p.pos ? '#7ed36b' : PAPER);
  });

  if (battle.over) return;
  const footY = nextY + 4;
  if (placing) return chipRow(ctx, footY, [{ label: 'Escolham o setor inicial' }]);
  const t = battle.turn;
  const free = '#7ed36b', used = '#c9c3cf';
  if (t.phase === 'move') {
    chipRow(ctx, footY, [
      { label: 'Fase', value: 'MOVIMENTO', valueFill: '#8fd3ff' },
      { label: 'Casas', value: `${t.movesLeft}/${t.movesMax ?? MOVES_PER_TURN}` },
    ]);
  } else {
    const attack = t.queuedAttack ? 'PREPARADO' : t.attacked ? 'USADO' : 'LIVRE';
    chipRow(ctx, footY, [
      { label: 'Fase', value: 'AÇÕES', valueFill: '#ff9a8f' },
      { label: 'Ataque', value: attack, valueFill: t.attacked && !t.queuedAttack ? used : t.queuedAttack ? GOLD : free },
      { label: 'Bônus', value: t.bonusUsed ? 'USADO' : 'LIVRE', valueFill: t.bonusUsed ? used : free },
    ]);
  }
}


const files = new Map(); // caminho -> Promise<Image | null>
function loadFile(file) {
  if (!files.has(file)) files.set(file, loadImage(file).catch(() => null));
  return files.get(file);
}

// Criaturas repetidas ("Morcego 1", "Morcego 2") levam o número no canto da casa, para saber quem é quem
function drawNumber(ctx, L, p) {
  const number = / (\d+)$/.exec(p.name)?.[1];
  if (!number) return;
  const r = Math.max(9, L.cellW * 0.17);
  const x = p.pos.col * L.cellW + r + 1, y = p.pos.row * L.cellH + r + 1;
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  inkText(ctx, number, x, y + 1, { size: Math.round(r * 1.5), width: 0, align: 'center' });
}

// Símbolo de uma armadilha mágica que já disparou (dungeon/traps.js): o círculo mágico do anime (anel duplo com runas,
// um quadrado inscrito e selos pequenos entre os dois), em branco, com o brilho na cor do elemento
// `trap.color` (armadilhas de cinzas, armadilhas.js) troca a cor do brilho
function drawTrap(ctx, L, trap) {
  const color = trap.color ?? require('../dungeon/traps').TRAPS[trap.type].color;
  const { x, y } = cellCenter(L, trap);
  const r = Math.min(L.cellW, L.cellH) * 0.56; // passa um pouco da casa, para os detalhes aparecerem
  const TAU = Math.PI * 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.25);
  glow.addColorStop(0, color + '55'); glow.addColorStop(0.75, color + 'aa'); glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, TAU); ctx.fill();

  const at = (angle, d) => [Math.cos(angle) * d, Math.sin(angle) * d];
  const circle = (cx, cy, radius) => { ctx.moveTo(cx + radius, cy); ctx.arc(cx, cy, radius, 0, TAU); };
  const shape = () => {
    ctx.beginPath();
    circle(0, 0, r);
    circle(0, 0, r * 0.76);
    // runas na faixa entre os anéis: cada uma é um risquinho diferente
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * TAU, step = TAU / 70;
      ctx.moveTo(...at(angle - step, r * 0.83)); ctx.lineTo(...at(angle, r * 0.93));
      if (i % 3) ctx.lineTo(...at(angle + step, r * (i % 2 ? 0.83 : 0.9)));
      if (i % 4 === 0) { ctx.moveTo(...at(angle - step, r * 0.9)); ctx.lineTo(...at(angle + step, r * 0.9)); }
    }
    // quadrado inscrito, um pouco inclinado
    const corners = [0, 1, 2, 3].map(i => -1.35 + (i * TAU) / 4);
    corners.forEach((c, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(c, r * 0.76)));
    ctx.closePath();
    // um selo em cada meia-lua entre o quadrado e o anel, e o círculo do meio
    for (const c of corners) circle(...at(c + TAU / 8, r * 0.645), r * 0.085);
    circle(0, 0, r * 0.3);
  };
  ctx.shadowColor = color; ctx.shadowBlur = 10;
  ctx.strokeStyle = color; ctx.lineWidth = 3.6; shape(); ctx.stroke();
  ctx.shadowBlur = 4;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3; shape(); ctx.stroke();
  ctx.restore();
}

// Imagem 1: o mapa com os jogadores. Retorna um Buffer JPEG.
// Magia que muda o cenário (`mapArt`: Mundo do Glamour, Unopening Red Room): vale enquanto alguém vivo estiver com ela ativa
const SCENERIES = ['mundo_do_glamour', 'unopening_red_room'];
const sceneryOf = battle => SCENERIES.find(id => battle.players.some(p => p.hp > 0 && hasActive(p, id)));

// Magias de área que ficam desenhadas no mapa (`areaArt`, ex: a Grande Árvore Mistilteinn) enquanto ativas: o alcance
// ganha um contorno verde e a arte fica centrada onde a magia nasceu, por baixo das peças
const AREA_ARTS = ['grande_arvore_mistilteinn'];
async function drawAreaArts(ctx, L, battle) {
  for (const player of battle.players) {
    for (const id of AREA_ARTS) {
      const at = player.areaArtAt?.[id];
      if (!at || player.hp <= 0 || !hasActive(player, id)) continue;
      const { area, areaArt } = getAbility(id);
      const inside = (col, row) => Math.abs(col - at.col) + Math.abs(row - at.row) <= area.radius;
      const art = await loadFile(areaArt);
      if (art) {
        const c = cellCenter(L, at);
        const size = (area.radius * 2 + 1) * L.cellW;
        ctx.drawImage(art, c.x - size / 2, c.y - size / 2, size, size);
      }
      // A grade e o contorno do alcance vão por cima da arte, para as casas continuarem visíveis
      ctx.save();
      for (let col = 0; col < L.cols; col++) {
        for (let row = 0; row < L.rows; row++) {
          const { x, y } = cellOrigin(L, { col, row });
          ctx.strokeStyle = 'rgba(240,226,190,0.30)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x, y, L.cellW, L.cellH);
        }
      }
      ctx.strokeStyle = '#b9ff8a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let col = 0; col < L.cols; col++) {
        for (let row = 0; row < L.rows; row++) {
          if (!inside(col, row)) continue;
          const { x, y } = cellOrigin(L, { col, row });
          const edge = (dc, dr, x1, y1, x2, y2) => { if (!inside(col + dc, row + dr)) { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); } };
          edge(-1, 0, x, y, x, y + L.cellH);
          edge(1, 0, x + L.cellW, y, x + L.cellW, y + L.cellH);
          edge(0, -1, x, y, x + L.cellW, y);
          edge(0, 1, x, y + L.cellH, x + L.cellW, y + L.cellH);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}

// Linha tracejada no meio do mapa, só no posicionamento: cada time escolhe o setor do seu lado (sideOf, battle.js)
function drawMiddleLine(ctx, L) {
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.setLineDash([18, 12]);
  for (const [color, width] of [[INK, 9], ['#ffe9b0', 4.5]]) { // contorno escuro por baixo, para aparecer em qualquer chão
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(L.mapW / 2, 0); ctx.lineTo(L.mapW / 2, L.mapH); ctx.stroke();
  }
  ctx.restore();
}

// `aim` ({ cells, cursor }): a janela da mira, com as casas do golpe em vermelho
// `viewer`: jogador que está vendo o mapa só para ele (mira, botão Armadilhas): as armadilhas de cinzas que ele enxerga aparecem
async function renderMapImage(battle, { aim = null, viewer = null } = {}) {
  const L = layoutOf(battle);
  const canvas = createCanvas(px(L.mapW), px(L.mapH));
  const ctx = canvas.getContext('2d');
  // As coordenadas só aparecem na hora de escolher o setor inicial; depois somem
  const scenery = sceneryOf(battle);
  const mapArt = (scenery && getAbility(scenery).mapArt) || battle.dungeon?.mapArt || cenarioDoCanal(battle.channelId); // cada masmorra e cada canal de RP têm o próprio chão
  const ground = (mapArt && await loadFile(mapArt)) || await loadArt('battle_map');
  ctx.drawImage(background(L, battle.phase === 'placement', ground, mapArt), 0, 0);
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = 'high'; // reduz retratos e ícones sem serrilhar
  await drawAreaArts(ctx, L, battle);
  if (battle.players?.length) await desenharTerreno(ctx, L, battle); // estruturas do cenário e marcas de magia (terreno.js)

  if (battle.phase === 'placement') drawMiddleLine(ctx, L);

  if (battle.phase === 'combat') {
    const cur = currentPlayer(battle);
    if (!battle.over && !battle.pending && !aim) {
      // Realça as casas para onde as setas levam
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (const dir of Object.keys(DIRECTIONS)) {
        const step = checkStep(battle, cur, dir);
        if (step.error) continue;
        for (const cell of cellsOf(step.dest).filter(c => distance(c, cur.pos) > 0)) {
          const o = cellOrigin(L, cell);
          ctx.fillRect(o.x + 1, o.y + 1, L.cellW - 1, L.cellH - 1);
        }
      }
    }
    // Áreas marcadas por bombas-relógio: quem ficar nelas leva a explosão
    for (const bomb of battle.bombs ?? []) {
      const center = bomb.targetId ? battle.players.find(p => p.id === bomb.targetId)?.pos : bomb.pos; // presa num corpo: anda junto
      if (!center) continue;
      for (let col = 0; col < battle.cols; col++) {
        for (let row = 0; row < battle.rows; row++) {
          if (distance({ col, row }, center) > bomb.radius) continue;
          const o = cellOrigin(L, { col, row });
          ctx.fillStyle = 'rgba(255,106,0,0.34)';
          ctx.fillRect(o.x + 2, o.y + 2, L.cellW - 3, L.cellH - 3);
          ctx.strokeStyle = '#ffb000';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(o.x + 4, o.y + 4, L.cellW - 7, L.cellH - 7);
          ctx.setLineDash([]);
        }
      }
    }
    for (const cell of aim?.cells ?? []) {
      const o = cellOrigin(L, cell);
      const onRed = scenery === 'unopening_red_room'; // no cubo vermelho a mira vira branca, senão some no chão
      ctx.fillStyle = onRed ? 'rgba(255,255,255,0.45)' : 'rgba(214,24,40,0.5)';
      ctx.fillRect(o.x + 1, o.y + 1, L.cellW - 1, L.cellH - 1);
      ctx.strokeStyle = onRed ? '#ffffff' : '#ff4553';
      ctx.lineWidth = 2;
      ctx.strokeRect(o.x + 2, o.y + 2, L.cellW - 3, L.cellH - 3);
    }
    if (aim?.cursor) { // a casa mirada
      const o = cellOrigin(L, aim.cursor);
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 4;
      ctx.strokeRect(o.x + 3, o.y + 3, L.cellW - 5, L.cellH - 5);
    }
    for (const trap of battle.traps ?? []) if (trap.sprung) drawTrap(ctx, L, trap); // por baixo das peças
    // Armadilhas de cinzas: as que já dispararam ficam à mostra para todos (cinza escuro, como as da masmorra); as escondidas
    // só aparecem no mapa de quem plantou ou recebeu a Revelação do Covarde (cinza claro), nunca no painel do canal
    const ash = require('./armadilhas');
    for (const trap of ash.disparadas(battle)) drawTrap(ctx, L, { ...trap, color: '#6f6f6f' });
    if (viewer) for (const trap of ash.visiveisPara(battle, viewer)) drawTrap(ctx, L, { ...trap, color: '#c8c8c8' });
    for (const s of battle.summons ?? []) {
      const owner = battle.players.find(p => p.id === s.ownerId);
      drawSummon(ctx, L, s, owner, owner?.team ?? 0, s.icon ? await loadSummonIcon(s.icon) : null);
      drawSummonHp(ctx, L, s);
    }
    // A cor do anel é a do time (azul/vermelho); quem caiu sai do mapa
    for (const p of battle.players.filter(q => q.hp > 0)) {
      drawToken(ctx, L, p, p.team, !battle.over && p === cur);
      if (p.spirit) drawSpiritIcon(ctx, L, p, await loadSpiritIcon(p.spirit, p.spiritStage || 1)); // desde o começo da batalha, só visual
      if (p.npc) {
        drawSummonHp(ctx, L, p, p.maxMana > 0 ? Math.max(5, L.cellH * 0.09) + 2 : 0);
        if (p.maxMana > 0) drawNpcMana(ctx, L, p);
        drawNumber(ctx, L, p);
      }
    }
    desenharAlto(ctx, L, battle);
  }

  ctx.strokeStyle = '#0b090a';
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, L.mapW, L.mapH);
  return canvas.encode('jpeg', JPEG_QUALITY);
}

// Imagem 2: o painel de status. Retorna um Buffer JPEG.
async function renderPanelImage(battle) {
  const canvas = createCanvas(px(W), px(panelHeight(createCanvas(1, 1).getContext('2d'), battle)));
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = 'high'; // reduz retratos e ícones sem serrilhar
  const ids = [...new Set(battle.players.flatMap(p => listStatus(p).map(e => e.id)))];
  const icons = new Map(await Promise.all(ids.map(async id => [id, await loadEffectIcon(id)])));
  drawPanel(ctx, battle, { panel: await loadArt('panel_bg'), paper: await loadArt('parchment') }, icons);
  return canvas.encode('jpeg', JPEG_QUALITY);
}

// Prévia da ficha: a imagem escolhida já como peça, num pedaço do mapa de batalha
async function renderTokenPreview(portrait, name) {
  const player = { id: 'previa', name, avatar: await loadAvatar(portrait), pos: { col: 3, row: 1 }, team: 0, hp: 1 };
  return renderMapImage({ cols: 7, rows: 3, phase: 'combat', over: true, players: [player], current: 0 });
}

module.exports = { renderMapImage, renderPanelImage, loadAvatar, renderTokenPreview };
