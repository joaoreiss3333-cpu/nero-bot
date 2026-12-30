const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, loadArt, drawCover } = require('./art');
const { DIRECTIONS, formatCoord, distance, cellsOf } = require('./grid');
const { currentPlayer, checkStep } = require('./battle');
const { hasActive } = require('./effects');
const { getAbility } = require('./abilities');
const { cenarioDoCanal } = require('./cenarios');
const { desenharTerreno, desenharAlto } = require('./terrenoArte');
const { numberOf } = require('./livro');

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

  // O chão fica um pouco mais escuro, com sombra nas bordas, para as peças saltarem. Os cenários de magia têm cor própria
  const scenery = /glamour|red_room/.test(artName);
  if (!scenery) {
    ctx.fillStyle = 'rgba(6,10,12,0.16)';
    ctx.fillRect(0, 0, L.mapW, L.mapH);
    const edge = ctx.createRadialGradient(L.mapW / 2, L.mapH / 2, L.mapH * 0.35, L.mapW / 2, L.mapH / 2, L.mapW * 0.7);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, L.mapW, L.mapH);
  }

  ctx.strokeStyle = /glamour/.test(artName) ? 'rgba(84,30,92,0.45)' : 'rgba(255,255,255,0.17)'; // chão claro pede grade escura
  ctx.lineWidth = 1;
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

// A peça ocupa quase a casa toda e encolhe junto com ela; inimigo grande (2×2, 3×3) ocupa o quadrado dele
const tokenRadius = (L, p) => Math.min(L.cellH, L.cellW) * ((p?.size ?? 1) > 1 ? 0.45 * p.size : 0.41);

function drawToken(ctx, L, player, index, active) {
  const { x, y } = cellCenter(L, player.pos);
  const R = tokenRadius(L, player);
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length];

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x + 2, y + R - 2, R * 0.9, R * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  if (active) {
    ctx.save();
    ctx.shadowColor = 'rgba(255,205,90,0.95)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x, y, R + 3, 0, Math.PI * 2); ctx.fill();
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

  // anel na cor do time (dourado em quem está na vez), com contorno de tinta por fora
  ctx.strokeStyle = active ? GOLD : color;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, R + 2.5, 0, Math.PI * 2); ctx.stroke();
}

const hpColor = frac => (frac > 0.5 ? '#4cc26a' : frac > 0.25 ? '#e8b931' : '#d9434a');

// Vida de uma peça: só uma barrinha no pé da casa. O número fica no grimório (livro.js)
function drawTokenHp(ctx, L, p) {
  if (!p.maxHp) return;
  const frac = Math.max(0, Math.min(1, p.hp / p.maxHp));
  const n = p.size ?? 1;
  const w = L.cellW * n * (n > 1 ? 0.6 : 0.68), h = Math.max(5, L.cellH * 0.1);
  const x = p.pos.col * L.cellW + (L.cellW * n - w) / 2, y = (p.pos.row + n) * L.cellH - h - 2;
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, (h + 3) / 2); ctx.fill();
  ctx.fillStyle = hpColor(frac);
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w * frac), h, h / 2); ctx.fill();
}

// Quanto a vida mudou desde o último painel de turno: "-36" ou "+20" em cima da peça
function drawHpChange(ctx, L, p, change) {
  const size = Math.round(L.cellH * 0.52);
  const x = Math.min(L.mapW - size, Math.max(size, cellCenter(L, p.pos).x));
  inkText(ctx, change > 0 ? `+${change}` : `${change}`, x, Math.max(size * 0.6, p.pos.row * L.cellH - size * 0.2), { size, fill: change > 0 ? '#6fe08a' : '#ff5a5f' });
}

// Vida de cada um no último painel de turno. Com `keep` (a mensagem antiga sendo fechada) a marca não avança,
// para o painel novo, logo embaixo, também mostrar o que mudou
const lastHp = new WeakMap(); // batalha -> Map(id -> { hp, maxHp })
function hpChanges(battle, keep) {
  const before = lastHp.get(battle);
  const changes = new Map();
  for (const p of battle.players) {
    const old = before?.get(p.id);
    if (old && old.maxHp === p.maxHp && old.hp !== p.hp) changes.set(p.id, p.hp - old.hp); // maxHp mudou: a vida só foi reescalada
  }
  if (!keep || !before) lastHp.set(battle, new Map(battle.players.map(p => [p.id, { hp: p.hp, maxHp: p.maxHp }])));
  return changes;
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
function drawSummonHp(ctx, L, summon) {
  if (!summon.maxHp) return;
  const n = summon.size ?? 1;
  const w = L.cellW * n * (n > 1 ? 0.6 : 0.86);
  const h = Math.max(11, L.cellH * 0.2);
  const x = summon.pos.col * L.cellW + (L.cellW * n - w) / 2;
  const y = (summon.pos.row + n) * L.cellH - h - 2;
  const frac = Math.max(0, summon.hp / summon.maxHp);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = hpColor(frac);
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

const INK = '#0b090a';
const PAPER = '#eadfc4';
const GOLD = '#d6ab4e';

// Texto com contorno de tinta (letra de título)
function inkText(ctx, text, x, y, { size, fill = PAPER, width = 5 }) {
  ctx.save();
  ctx.font = `${size}px ${TITLE}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (width) { ctx.strokeStyle = INK; ctx.lineWidth = width; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

const files = new Map(); // caminho -> Promise<Image | null>
function loadFile(file) {
  if (!files.has(file)) files.set(file, loadImage(file).catch(() => null));
  return files.get(file);
}

// Criaturas repetidas ("Morcego 1", "Morcego 2") levam o número num selo, o mesmo do grimório (livro.js)
function drawNumber(ctx, L, p) {
  const number = numberOf(p);
  if (!number) return;
  const r = Math.max(9, L.cellW * 0.17), R = tokenRadius(L, p), c = cellCenter(L, p.pos);
  const x = c.x + R * 0.75, y = c.y - R * 0.75;
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.font = `bold ${Math.round(r * 1.5)}px ${BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = PAPER;
  ctx.fillText(number, x, y + 1);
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

// `aim` ({ cells, cursor }): a janela da mira, com as casas do golpe em vermelho
// `viewer`: jogador que está vendo o mapa só para ele (mira, botão Armadilhas): as armadilhas de cinzas que ele enxerga aparecem
// `keep`: ver hpChanges
async function renderMapImage(battle, { aim = null, viewer = null, keep = false } = {}) {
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

  if (battle.phase === 'combat') {
    const cur = currentPlayer(battle);
    if (!battle.over && !battle.pending && !aim) {
      // Realça as casas para onde as setas levam
      for (const dir of Object.keys(DIRECTIONS)) {
        const step = checkStep(battle, cur, dir);
        if (step.error) continue;
        for (const cell of cellsOf(step.dest).filter(c => distance(c, cur.pos) > 0)) {
          const o = cellOrigin(L, cell);
          ctx.beginPath(); ctx.roundRect(o.x + 4, o.y + 4, L.cellW - 8, L.cellH - 8, 8);
          ctx.fillStyle = 'rgba(214,171,78,0.16)'; ctx.fill();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = 'rgba(236,196,104,0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
          ctx.setLineDash([]);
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
      drawTokenHp(ctx, L, p);
      drawNumber(ctx, L, p);
    }
    if (!aim) {
      const changes = hpChanges(battle, keep);
      for (const p of battle.players) if (p.hp > 0 && changes.has(p.id)) drawHpChange(ctx, L, p, changes.get(p.id));
    }
    desenharAlto(ctx, L, battle);
  }

  ctx.strokeStyle = '#0b090a';
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, L.mapW, L.mapH);
  return canvas.encode('jpeg', JPEG_QUALITY);
}

// Prévia da ficha: a imagem escolhida já como peça, num pedaço do mapa de batalha
async function renderTokenPreview(portrait, name) {
  const player = { id: 'previa', name, avatar: await loadAvatar(portrait), pos: { col: 3, row: 1 }, team: 0, hp: 1 };
  return renderMapImage({ cols: 7, rows: 3, phase: 'combat', over: true, players: [player], current: 0 });
}

module.exports = { renderMapImage, loadAvatar, renderTokenPreview };
