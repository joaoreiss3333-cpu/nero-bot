// O painel da batalha: um grimório aberto, com um time em cada página (na masmorra, o grupo e os inimigos).
// Quem está sozinho na página, ou é chefe, ganha o cartão grande. As letras são grandes de propósito: no celular
// a imagem aparece com cerca de um terço do tamanho.
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, loadArt } = require('./art');
const { W, TOP, HEAD, PAGE, INK, TEXT, FADED, GOLD, PAPER, DANGER, rounded, write, drawBook, pageHead } = require('./moldura');
const { MOVES_PER_TURN } = require('./config');
const { currentPlayer, isAlive } = require('./battle');
const { listStatus } = require('./effects');
const { loadEffectIcon } = require('./effectIcons');

const TEAM = ['#3b8fe0', '#d9434a'];
const ACTION = { move: '#3b8fe0', attack: '#c22b33', bonus: '#c08a1e' };
const BARS = [
  { icon: '2764', now: 'hp', max: 'maxHp', color: '#cf3640' },
  { icon: '1f537', now: 'mana', max: 'maxMana', color: '#2f8fdd' },
  { icon: '26a1', now: 'energy', max: 'maxEnergy', color: '#dba51c' },
];
// O objetivo da luta (dungeon/mapa.js e dungeon/raizes.js) em poucas palavras, para caber no rodapé
const GOALS = {
  ritual: 'Derrubem o ritualista antes da rodada 3',
  lider: 'Se o líder cair, todos caem',
  ossos: 'Os esqueletos se remontam uma vez',
  mare: 'A água fere o grupo a cada rodada',
  parasitas: 'Deixem o guardião por último',
  seiva: 'O primeiro inimigo cura os outros',
  incendio: 'Derrubem o primeiro antes da rodada 3',
};

const FOOT = 78;
const ROW = 118, SMALL_ROW = 82;

const icons = new Map(); // emoji desenhado (assets/emojis) -> Promise<Image | null>
const loadIcon = key => {
  if (!icons.has(key)) icons.set(key, loadImage(path.join(__dirname, '..', '..', 'assets', 'emojis', `${key}.png`)).catch(() => null));
  return icons.get(key);
};

const teamOf = (battle, team) => battle.players.filter(p => p.team === team);
// Na masmorra, o primeiro inimigo da luta de chefe ou de elite é o destaque da página
const starOf = (battle, team) => (team === 1 && ['boss', 'elite'].includes(battle.dungeon?.type) ? teamOf(battle, 1)[0] : null);
const isBig = (battle, p) => teamOf(battle, p.team).length === 1 || starOf(battle, p.team) === p;
// Efeitos escritos por extenso no cartão grande (até 4); o resto do texto fica na mensagem (render.js)
const namesEffects = (battle, p) => isBig(battle, p) && listStatus(p).length <= 4;

// Criaturas repetidas ("Morcego 2"): o número vai num selo, no mapa e aqui
const numberOf = p => (p.npc && / (\d+)$/.exec(p.name)?.[1]) || null;
const plainName = p => (numberOf(p) ? p.name.replace(/ \d+$/, '') : p.name);

// Altura do cartão grande: cresce com as linhas de efeitos
const statusOf = (battle, p) => (battle.phase === 'combat' && p.hp > 0 ? listStatus(p) : []);
function bigHeight(battle, p) {
  const n = statusOf(battle, p).length;
  return n === 0 ? 182 : n <= 2 || n > 4 ? 238 : 276;
}

function pageHeight(battle, team) {
  const people = teamOf(battle, team), star = starOf(battle, team);
  if (people.length === 1) return bigHeight(battle, people[0]);
  return star ? bigHeight(battle, star) + (people.length - 1) * SMALL_ROW : people.length * ROW;
}

function pageTitle(battle, team) {
  const people = teamOf(battle, team);
  if (people.length === 1) return plainName(people[0]);
  const star = starOf(battle, team);
  if (star) return star.name;
  if (people.every(p => p.npc)) return 'Inimigos';
  return battle.players.some(p => p.npc) ? 'Grupo' : team ? 'Time Vermelho' : 'Time Azul';
}

// Quem joga depois de quem está na vez
function nextUp(battle) {
  for (let i = 1; i < battle.players.length; i++) {
    const p = battle.players[(battle.current + i) % battle.players.length];
    if (isAlive(p)) return p;
  }
  return null;
}

// ---------- Desenho ----------

function drawPortrait(ctx, p, cx, cy, r, active) {
  const disc = (radius, color) => { ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); };
  disc(r, INK);
  disc(r - 4, active ? GOLD : TEAM[p.team % 2]);
  disc(r - 8, '#4a3f55');
  if (p.avatar) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 8, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(p.avatar, cx - r + 8, cy - r + 8, (r - 8) * 2, (r - 8) * 2);
    ctx.restore();
  } else write(ctx, p.name.charAt(0).toUpperCase(), cx, cy + 2, { size: Math.round(r), font: TITLE, color: PAPER, align: 'center' });

  const number = numberOf(p);
  if (!number) return;
  const b = Math.max(15, r * 0.36), x = cx + r * 0.72, y = cy - r * 0.72;
  ctx.beginPath(); ctx.arc(x, y, b, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
  write(ctx, number, x, y + 2, { size: Math.round(b * 1.5), color: PAPER, align: 'center' });
}

async function drawBar(ctx, p, bar, x, y, w, h, size, full = false) {
  const now = Math.max(0, Math.round(p[bar.now])), max = p[bar.max];
  rounded(ctx, x, y, w, h, 9); ctx.fillStyle = '#3a2b25'; ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = bar.color; ctx.fillRect(x, y, w * Math.min(1, now / max), h); ctx.restore();
  rounded(ctx, x, y, w, h, 9); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
  const d = h + 8, icon = await loadIcon(bar.icon);
  write(ctx, full ? `${now} / ${max}` : `${now}`, x + w / 2 + 9, y + h / 2 + 1, { size, color: '#fff', align: 'center', outline: 6, max: w - d / 2 - 8, min: 16 });
  if (icon) ctx.drawImage(icon, x - d / 2, y - 4, d, d);
}

const barsOf = p => BARS.filter(b => p[b.max] > 0); // sem mana ou energia: a barra nem aparece

// Ícones dos efeitos com os turnos, alinhados pela direita; passou do limite, vira "+N". Retorna a largura usada
async function drawEffects(ctx, p, right, y, size, limit = 3) {
  const all = listStatus(p);
  const shown = all.length > limit ? all.slice(0, limit - 1) : all;
  const step = size + 18, width = (all.length > limit ? limit : shown.length) * step;
  let x = right - width;
  for (const e of shown) {
    const icon = await loadEffectIcon(e.id);
    if (icon) ctx.drawImage(icon, x, y, size, size);
    if (Number.isFinite(e.turns)) write(ctx, `${e.turns}`, x + size + 2, y + size - 8, { size: 27, color: PAPER, align: 'center', outline: 6 });
    x += step;
  }
  if (all.length > limit) write(ctx, `+${all.length - shown.length}`, x + size / 2 + 4, y + size / 2, { size: 28, align: 'center' });
  return width;
}

// Palavra curta sobre a situação de alguém (vazia no meio da luta)
function stateOf(battle, p) {
  if (p.hp <= 0) return 'CAIU';
  if (battle.phase === 'placement') return p.pos ? 'PRONTO' : 'ESCOLHENDO';
  return battle.over ? 'DE PÉ' : '';
}

function highlight(ctx, { x0, x1 }, y, h) {
  rounded(ctx, x0 - 14, y + 2, x1 - x0 + 24, h - 4, 16);
  ctx.fillStyle = 'rgba(214,171,78,0.32)'; ctx.fill();
  ctx.lineWidth = 3.5; ctx.strokeStyle = '#a8781f'; ctx.stroke();
}

async function drawBig(ctx, battle, p, page, y, active) {
  const { x0, x1 } = page, tx = x0 + 160, barX = tx + 14, barW = x1 - barX, bars = barsOf(p), star = starOf(battle, p.team) === p;
  drawPortrait(ctx, p, x0 + 68, y + 78, 66, active);
  const label = stateOf(battle, p) || (star ? (battle.dungeon.type === 'boss' ? 'CHEFE' : 'ELITE') : active ? 'JOGANDO' : `NÍVEL ${p.level ?? 1}`);
  write(ctx, label, tx, y + 26, { size: 24, color: star || p.hp <= 0 ? DANGER : FADED, max: x1 - tx });
  const h = bars.length === 1 ? 46 : bars.length === 2 ? 40 : 34, gap = bars.length === 2 ? 14 : 10;
  const start = y + 48 + (122 - (bars.length * h + (bars.length - 1) * gap)) / 2;
  for (const [i, b] of bars.entries()) await drawBar(ctx, p, b, barX, start + i * (h + gap), barW, h, h - 6, true);

  const list = statusOf(battle, p);
  if (list.length > 4) { await drawEffects(ctx, p, x1, y + 176, 48, 6); return; }
  const half = (x1 - x0) / 2, top = y + 180;
  for (const [i, e] of list.entries()) {
    const x = x0 + (i % 2) * half, ey = top + (i >> 1) * 44, icon = await loadEffectIcon(e.id);
    if (icon) ctx.drawImage(icon, x, ey, 40, 40);
    const text = `${e.name}${e.stacks > 1 ? ` x${e.stacks}` : ''}${Number.isFinite(e.turns) ? ` ${e.turns}t` : ''}`;
    write(ctx, text, x + 46, ey + 21, { size: 26, max: (list.length === 1 ? x1 - x0 : half) - 52 });
  }
}

// Uma linha por pessoa; `small` é a dos ajudantes do chefe
async function drawRow(ctx, battle, p, page, y, active, small) {
  const { x0, x1 } = page, r = small ? 32 : 45, tx = x0 + (small ? 84 : 104), state = stateOf(battle, p);
  drawPortrait(ctx, p, x0 + r, y + (small ? SMALL_ROW : ROW) / 2, r, active);
  let used = 0;
  if (state) {
    write(ctx, state, x1, y + (small ? 22 : 34), { size: 22, color: p.hp <= 0 ? DANGER : FADED, align: 'right' });
    used = ctx.measureText(state).width + 8;
  } else used = await drawEffects(ctx, p, x1, y + (small ? 4 : 12), small ? 30 : 42);
  write(ctx, plainName(p), tx, y + (small ? 22 : 34), { size: small ? 28 : 34, max: x1 - tx - used - 8, min: 24 });
  const bars = barsOf(p), slot = (x1 - tx) / bars.length;
  for (const [i, b] of bars.entries()) await drawBar(ctx, p, b, tx + i * slot + 14, y + (small ? 42 : 64), slot - 20, small ? 30 : 34, small ? 27 : 29);
}

// As ações que ainda restam, numa fileira de selos
function drawActions(ctx, battle, { x0, x1 }, y) {
  const t = battle.turn, moving = t.phase === 'move';
  const items = [
    [`Mover${moving ? ` ${t.movesLeft}/${t.movesMax ?? MOVES_PER_TURN}` : ''}`, moving && t.movesLeft > 0, ACTION.move],
    ['Ataque', !t.attacked || !!t.queuedAttack, ACTION.attack],
    ['Bônus', !t.bonusUsed, ACTION.bonus],
  ];
  ctx.font = `bold 28px ${BODY}`;
  const widths = items.map(([label]) => ctx.measureText(label).width + 32);
  const gap = (x1 - x0 - widths.reduce((a, b) => a + b, 0)) / items.length;
  let x = x0 + gap / 2;
  items.forEach(([label, free, color], i) => {
    ctx.save();
    if (!free) ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.arc(x + 12, y, 12, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
    write(ctx, label, x + 32, y);
    ctx.restore();
    x += widths[i] + gap;
  });
}

function drawFooter(ctx, battle, team, y) {
  const page = PAGE[team], center = (page.x0 + page.x1) / 2;
  const note = (text, color = TEXT) => write(ctx, text, center, y, { align: 'center', color, max: page.x1 - page.x0, min: 20 });
  if (battle.phase === 'placement') return team ? undefined : note('Escolham o setor inicial');
  if (battle.over) return note(!teamOf(battle, team).some(isAlive) ? 'Derrota' : teamOf(battle, 1 - team).some(isAlive) ? 'Sem vencedor' : 'Vitória', FADED);
  const cur = currentPlayer(battle);
  if (cur.team === team) return cur.npc ? note(`Agindo: ${cur.name}`) : drawActions(ctx, battle, page, y);
  const d = battle.dungeon;
  if (team === 1 && GOALS[d?.objective] && !d.done) return note(GOALS[d.objective], DANGER);
  const next = nextUp(battle);
  if (next) note(`Próximo: ${next.name}`);
}

// Retorna um Buffer WebP: tem fundo transparente em volta da capa e pesa pouco
async function renderBook(battle) {
  const bottom = TOP + HEAD + Math.max(pageHeight(battle, 0), pageHeight(battle, 1)) + FOOT, H = bottom + 38;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  drawBook(ctx, H, bottom, await loadArt('parchment'));

  const cur = battle.phase === 'combat' && !battle.over ? currentPlayer(battle) : null;
  for (const team of [0, 1]) {
    const page = PAGE[team], star = starOf(battle, team);
    pageHead(ctx, team, pageTitle(battle, team));
    ctx.fillRect(page.x0, bottom - 66, page.x1 - page.x0, 2);
    let y = TOP + HEAD;
    for (const p of teamOf(battle, team)) {
      const big = isBig(battle, p), h = big ? bigHeight(battle, p) : star ? SMALL_ROW : ROW;
      if (p === cur) highlight(ctx, page, y, big ? h - 6 : h);
      ctx.save();
      if (p.hp <= 0) ctx.globalAlpha = 0.45; // quem caiu fica apagado
      if (big) await drawBig(ctx, battle, p, page, y, p === cur);
      else await drawRow(ctx, battle, p, page, y, p === cur, !!star);
      ctx.restore();
      y += h;
    }
    drawFooter(ctx, battle, team, bottom - 34);
  }
  return canvas.encode('webp', 92);
}

module.exports = { renderBook, namesEffects, numberOf };
