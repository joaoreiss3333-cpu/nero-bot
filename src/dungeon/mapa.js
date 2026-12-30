// Masmorras de mapa (`dungeon.map`): em vez de portas, o grupo anda por câmaras ligadas, com névoa, atrás de três selos.
// A cada passo a maré sobe. Aqui ficam o mapa, as câmaras, o jeito de chegar numa luta e os objetivos das lutas.
// Nada de run.js é importado: ele passa as funções dele em `api`.
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, drawCover } = require('../combat/art');
const fx = require('../combat/effects');
const { getProfile } = require('../combat/profiles');
const { effectiveAttrs } = require('../combat/lineages');
const { ATTRIBUTES } = require('../combat/progression');
const R = require('./rules');
const E = require('./enigmas');
const { helpRequest, askWary, stealFinds } = require('./pedidos');

const ASSETS = path.join(__dirname, '..', '..', 'assets', 'dungeons');
const SEALS = 3;
const TIDE_MAX = 10;
const RUNES_MS = () => Number(process.env.RUNES_MS ?? 9000);

// ---------- O mapa ----------

const DIRS = {
  n: { label: 'Norte', emoji: '⬆️', dc: 0, dr: -1 },
  o: { label: 'Oeste', emoji: '⬅️', dc: -1, dr: 0 },
  l: { label: 'Leste', emoji: '➡️', dc: 1, dr: 0 },
  s: { label: 'Sul', emoji: '⬇️', dc: 0, dr: 1 },
};

// `hint`: o que se percebe de uma câmara ao lado, antes de entrar
const ROOMS = {
  entrada: { name: 'Entrada', art: 'sala_entrada.jpg' },
  tumba: { name: 'Tumba', art: 'portal_chefe.jpg', hint: 'uma porta de pedra com três encaixes' },
  selo: { name: 'Selo', art: 'sala_selo.jpg', hint: 'um brilho dourado e uma mana pesada' },
  luta: { name: 'Ossário', art: 'sala_luta.jpg', hint: 'passos na água' },
  enigma: { name: 'Enigma', art: 'enigma_runas.jpg', hint: 'um zumbido de magia antiga' },
  evento: { name: 'Câmara', art: 'ev_procissao.jpg', hint: 'vozes baixas' },
  alavanca: { name: 'Comportas', art: 'sala_alavanca.jpg', hint: 'o estrondo de água corrente' },
  santuario: { name: 'Santuário', art: 'sala_santuario.jpg', hint: 'um cheiro de vela acesa' },
};

const step = (map, id, dir) => {
  const col = (id % map.cols) + DIRS[dir].dc, row = Math.floor(id / map.cols) + DIRS[dir].dr;
  return col < 0 || row < 0 || col >= map.cols || row >= map.rows ? null : row * map.cols + col;
};
const exits = (map, id) => Object.keys(DIRS).map(dir => ({ dir, to: step(map, id, dir) })).filter(e => e.to !== null && map.rooms[id].links.has(e.to));

function generate({ cols, rows }) {
  const map = { cols, rows, rooms: Array.from({ length: cols * rows }, () => ({ type: null, links: new Set(), seen: false, visited: false, done: false })) };
  const near = id => Object.keys(DIRS).map(d => step(map, id, d)).filter(x => x !== null);
  const link = (a, b) => { map.rooms[a].links.add(b); map.rooms[b].links.add(a); };
  map.boss = R.rand(0, cols - 1);
  map.start = (rows - 1) * cols + R.rand(0, cols - 1);

  // caminhos: uma árvore que passa por todas as câmaras (menos a tumba) e três atalhos
  const visited = new Set([map.start]);
  const stack = [map.start];
  while (stack.length) {
    const next = R.shuffle(near(stack.at(-1))).find(n => n !== map.boss && !visited.has(n));
    if (next === undefined) { stack.pop(); continue; }
    link(stack.at(-1), next);
    visited.add(next);
    stack.push(next);
  }
  const extra = R.shuffle([...visited].flatMap(a => near(a).filter(b => b > a && b !== map.boss && !map.rooms[a].links.has(b)).map(b => [a, b])));
  for (const [a, b] of extra.slice(0, 3)) link(a, b);
  link(map.boss, R.pick(near(map.boss)));

  // os selos ficam longe da entrada e, se der, longe uns dos outros
  const dist = { [map.start]: 0 };
  for (const queue = [map.start]; queue.length;) {
    const id = queue.shift();
    for (const n of map.rooms[id].links) if (dist[n] === undefined) { dist[n] = dist[id] + 1; queue.push(n); }
  }
  const free = R.shuffle([...visited].filter(id => id !== map.start)).sort((a, b) => Math.min(dist[b], 3) - Math.min(dist[a], 3));
  const seals = [];
  for (const id of free) if (seals.length < SEALS && !seals.some(s => map.rooms[s].links.has(id))) seals.push(id);
  for (const id of free) if (seals.length < SEALS && !seals.includes(id)) seals.push(id);

  map.rooms[map.start].type = 'entrada';
  map.rooms[map.boss].type = 'tumba';
  for (const id of seals) map.rooms[id].type = 'selo';
  const others = R.shuffle(['luta', 'luta', 'enigma', 'evento', 'evento', 'alavanca', 'santuario']);
  for (const room of map.rooms) room.type ??= others.pop() ?? 'luta';
  return map;
}

function enter(map, id) {
  map.at = id;
  map.rooms[id].visited = map.rooms[id].seen = true;
  for (const n of map.rooms[id].links) map.rooms[n].seen = true;
}

const cache = new Map();
const load = file => {
  if (!cache.has(file)) cache.set(file, fs.existsSync(file) ? loadImage(file).catch(() => null) : Promise.resolve(null));
  return cache.get(file);
};

const INK = '#0b090a', GOLD = '#d6ab4e', PAPER = '#eadfc4';
const CELL = { w: 230, h: 168, gap: 64, pad: 44 };
const HUD = 76; // rodapé com os selos e a maré

function diamond(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.75, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.75, y);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
}

// O desenho do mapa: câmaras visitadas com a imagem delas, as vizinhas só com um "?", o resto na névoa
async function mapImage(dungeon, map, { seals, tide }) {
  const width = 1200;
  const height = CELL.pad * 2 + map.rows * CELL.h + (map.rows - 1) * CELL.gap + HUD;
  const left = (width - map.cols * CELL.w - (map.cols - 1) * CELL.gap) / 2;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const file = name => path.join(ASSETS, dungeon.id, name);
  const frame = (x, y, w = CELL.w, h = CELL.h, r = 16) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  // fundo escuro, com a arte do mapa bem apagada e sombra nas bordas
  ctx.fillStyle = '#0d1214';
  ctx.fillRect(0, 0, width, height);
  const paper = await load(file('mapa_fundo.jpg'));
  if (paper) { ctx.globalAlpha = 0.12; drawCover(ctx, paper, 0, 0, width, height); ctx.globalAlpha = 1; }
  const edge = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, width * 0.75);
  edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, width, height);

  // a água sobe por baixo do mapa junto com a maré
  if (tide) {
    const top = (height - HUD) * (1 - tide / TIDE_MAX);
    const water = ctx.createLinearGradient(0, top, 0, height);
    water.addColorStop(0, 'rgba(40,150,170,0)'); water.addColorStop(0.15, 'rgba(40,150,170,0.10)'); water.addColorStop(1, 'rgba(40,150,170,0.24)');
    ctx.fillStyle = water;
    ctx.fillRect(0, top, width, height - top);
  }

  const box = id => ({ x: left + (id % map.cols) * (CELL.w + CELL.gap), y: CELL.pad + Math.floor(id / map.cols) * (CELL.h + CELL.gap) });
  const center = id => ({ x: box(id).x + CELL.w / 2, y: box(id).y + CELL.h / 2 });

  // corredores: apagados até alguém passar pelos dois lados
  map.rooms.forEach((room, a) => {
    if (!room.visited) return;
    for (const b of room.links) {
      ctx.beginPath(); ctx.moveTo(center(a).x, center(a).y); ctx.lineTo(center(b).x, center(b).y);
      ctx.strokeStyle = INK; ctx.lineWidth = 14; ctx.stroke();
      ctx.strokeStyle = map.rooms[b].visited ? GOLD : '#7a6535'; ctx.lineWidth = 5; ctx.stroke();
    }
  });

  for (const [id, room] of map.rooms.entries()) {
    if (!room.seen) continue;
    const { x, y } = box(id);
    const known = room.visited || room.revealed || id === map.boss;
    const here = id === map.at;
    const sealed = room.type === 'selo' && known;

    ctx.save();
    ctx.shadowColor = here ? 'rgba(255,205,90,0.75)' : 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = here ? 28 : 14;
    frame(x, y); ctx.fillStyle = '#151b1e'; ctx.fill();
    ctx.restore();

    const img = known ? await load(file(ROOMS[room.type].art)) : null;
    if (img) {
      ctx.save();
      frame(x, y); ctx.clip();
      drawCover(ctx, img, x, y, CELL.w, CELL.h);
      if (!room.visited) { ctx.fillStyle = 'rgba(8,12,14,0.5)'; ctx.fillRect(x, y, CELL.w, CELL.h); }
      const shade = ctx.createLinearGradient(0, y + CELL.h * 0.4, 0, y + CELL.h);
      shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, CELL.w, CELL.h);
      ctx.restore();
    }

    frame(x, y);
    if (known) {
      const gold = here || (sealed && !room.done);
      ctx.lineWidth = here ? 6 : 3;
      ctx.strokeStyle = gold ? GOLD : 'rgba(234,223,196,0.35)';
      ctx.stroke();
      ctx.font = `bold 34px ${BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = PAPER;
      ctx.fillText(sealed && room.done ? 'Selo pego' : ROOMS[room.type].name, x + 16, y + CELL.h - 16);
      if (sealed) diamond(ctx, x + CELL.w - 26, y + 28, 15, room.done ? '#6a645a' : GOLD);
    } else {
      ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(214,171,78,0.5)'; ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `72px ${TITLE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(214,171,78,0.65)';
      ctx.fillText('?', x + CELL.w / 2, y + CELL.h / 2);
    }

    if (here) {
      ctx.font = `bold 27px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText('VOCÊS').width + 30, cx = x + CELL.w / 2;
      frame(cx - w / 2, y - 22, w, 40, 20); ctx.fillStyle = GOLD; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = INK; ctx.fillText('VOCÊS', cx, y - 1);
    }
  }

  // rodapé: selos na esquerda, maré na direita
  const y = height - HUD / 2 - 4, right = width - left;
  ctx.fillStyle = 'rgba(234,223,196,0.15)';
  ctx.fillRect(left, height - HUD - 4, right - left, 2);
  const title = (text, x) => { ctx.font = `42px ${TITLE}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = PAPER; ctx.fillText(text, x, y); };
  title('Selos', left);
  for (let i = 0; i < SEALS; i++) diamond(ctx, left + 130 + i * 42, y, 18, i < seals ? GOLD : '#3b423f');
  title('Maré', width / 2 - 50);
  const from = width / 2 + 60, step = (right - from) / TIDE_MAX;
  for (let i = 0; i < TIDE_MAX; i++) {
    frame(from + i * step + 2, y - 12, step - 4, 24, 8);
    ctx.fillStyle = i < tide ? (i >= 6 ? '#d0524a' : '#3fa9d8') : 'rgba(234,223,196,0.14)';
    ctx.fill();
  }
  return { name: 'mapa.jpg', buffer: await canvas.encode('jpeg', 90) };
}

// ---------- A maré ----------

const tideText = tide => (tide >= TIDE_MAX ? '🌊 **A catacumba está quase cheia!** Cada passo machuca muito.'
  : tide >= 7 ? '🌊 **Água no peito:** cada passo machuca, e nas lutas vocês começam mais lentos.'
    : tide >= 4 ? '💧 **Água nos joelhos:** nas lutas vocês começam Encharcados.'
      : '💧 A água ainda está baixa.');

const tideHurt = tide => (tide >= TIDE_MAX ? 0.08 : tide >= 7 ? 0.03 : 0);
const rise = (run, n) => { run.expedition.tide = Math.max(0, Math.min(TIDE_MAX, run.expedition.tide + n)); };

// ---------- Lutas ----------

// Objetivos: um jeito de vencer (ou de se dar mal) além de bater em tudo
const OBJECTIVES = {
  ritual: '🕯️ **Objetivo:** derrubem o **ritualista** (o primeiro inimigo) antes da **rodada 3**, ou o ritual se completa.',
  lider: '👑 **Objetivo:** o **líder** (o primeiro inimigo) comanda os outros. Se ele cair, todos caem.',
  ossos: '🦴 **Cuidado:** os esqueletos se remontam uma vez, duas rodadas depois de cair. Terminem rápido.',
  mare: '🌊 **A água está subindo nesta câmara:** a cada rodada, o grupo perde um pouco de vida.',
};

// Prepara a batalha antes do primeiro painel: a maré e o que a chegada do grupo causou
const setup = (run, { objective, hurtFraction = 0 } = {}) => battle => {
  const explorers = battle.players.filter(p => !p.npc);
  const tide = run.expedition?.tide ?? 0;
  for (const p of explorers) {
    if (hurtFraction) p.hp = Math.max(1, p.hp - Math.round(p.maxHp * hurtFraction));
    if (tide >= 4) fx.applyEffect(p, 'encharcado', { turns: 3 });
    if (tide >= 7) fx.applyEffect(p, 'lentidao', { turns: 2 });
  }
  if (objective) {
    battle.dungeon.objective = objective;
    battle.dungeon.leaderFoe = battle.players.find(p => p.npc)?.id;
    battle.dungeon.round = battle.round;
  }
};

const isKind = (player, enemyId) => player.id.startsWith(`npc:${enemyId}:`);

// Uma criatura caiu (chamado junto com a linha de XP). Retorna o texto extra.
function onFall(battle, creature) {
  const d = battle.dungeon;
  creature.fallenRound = battle.round;
  if (d.objective !== 'lider' || creature.id !== d.leaderFoe) return '';
  const others = battle.players.filter(p => p.npc && p.hp > 0);
  for (const p of others) p.hp = 0;
  return others.length ? '👑 Sem o líder, os outros **desabaram**!' : '';
}

// Começo de cada turno. Retorna o texto do que o objetivo fez (ou '').
function onTurn(battle) {
  const d = battle.dungeon;
  const explorers = battle.players.filter(p => !p.npc && p.hp > 0);
  const lose = fraction => explorers.map(p => {
    const damage = Math.max(0, Math.min(p.hp - 1, Math.round(p.maxHp * fraction)));
    p.hp -= damage;
    return `${p.name} -${damage} ❤️`;
  }).join(' · ');

  if (d.objective === 'ritual' && !d.done && battle.round >= 3) {
    d.done = true;
    const foes = battle.players.filter(p => p.npc && p.hp > 0);
    if (!foes.some(p => p.id === d.leaderFoe)) return '';
    for (const p of foes) p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.4));
    return `🕯️ **O ritual se completou!** Os inimigos se curaram e a onda negra atingiu o grupo: ${lose(0.25)}`;
  }
  if (d.objective === 'mare' && battle.round > d.round) {
    d.round = battle.round;
    return `🌊 A água sobe: ${lose(0.05)}`;
  }
  if (d.objective === 'ossos') {
    const back = battle.players.filter(p => isKind(p, 'esqueleto') && p.hp <= 0 && !p.revived && battle.round >= (p.fallenRound ?? battle.round) + 2);
    if (!back.length || !battle.players.some(p => p.npc && p.hp > 0)) return '';
    for (const p of back) {
      Object.assign(p, { revived: true, fallen: false, hp: Math.round(p.maxHp * 0.35), effects: {} });
      // se alguém parou em cima dos ossos, ele se monta na casa livre mais perto
      const taken = c => battle.players.some(q => q !== p && q.hp > 0 && q.pos?.col === c.col && q.pos?.row === c.row);
      if (p.pos && taken(p.pos)) {
        const cells = Array.from({ length: battle.cols * battle.rows }, (_, i) => ({ col: i % battle.cols, row: Math.floor(i / battle.cols) }));
        const near = c => Math.abs(c.col - p.pos.col) + Math.abs(c.row - p.pos.row);
        p.pos = cells.filter(c => !taken(c)).sort((a, b) => near(a) - near(b))[0];
      }
    }
    return `🦴 Os ossos se juntaram de novo: **${back.map(p => p.name).join(', ')}** levantou!`;
  }
  return '';
}

// Antes de uma luta comum, o grupo escolhe como chegar. Retorna true se a câmara ficou limpa.
async function skirmish(run, api) {
  const { dungeon } = run;
  const options = dungeon.fights.filter(f => !run.usedFights.has(f.id));
  const chosen = R.pick(options.length ? options : dungeon.fights);
  run.usedFights.add(chosen.id);
  const image = api.art(dungeon, 'sala_luta.jpg');
  const choice = await api.ask(run, {
    body: `## ⚔️ Gente à frente\n${chosen.text}\nAinda não viram o grupo. Como chegar?${api.status(run)}`,
    options: [{ id: 'frente', label: 'Atacar de frente' }, { id: 'emboscada', label: 'Emboscar (Destreza)' }, { id: 'furtivo', label: 'Passar escondido (todos)' }],
    image,
  });
  if (run.over) return false;

  let hpCut = 0, foeCut = 0, note = '';
  if (choice === 'furtivo') {
    const results = api.alive(run).map(m => {
      const points = effectiveAttrs(getProfile(m.id)).destreza ?? 0;
      return { m, points, ok: Math.random() < R.testChance(points, run.level) };
    });
    const lines = results.map(r => `${r.ok ? '✅' : '❌'} **${r.m.name}** (${r.points} de ${ATTRIBUTES.destreza})`).join('\n');
    if (results.every(r => r.ok)) {
      await run.channel.send(api.card(`## 🍃 Passaram sem ser vistos\n${lines}\n-# Sem luta, mas também sem XP nem espólio.`, { image }));
      return true;
    }
    await run.channel.send(api.card(`## ❌ Foram vistos!\n${lines}\nO grupo entra na luta desajeitado.`, { image }));
    hpCut = 0.1;
  } else if (choice === 'emboscada') {
    const hero = api.best(run, 'destreza');
    if (Math.random() < R.testChance(hero.points, run.level)) { foeCut = 0.3; note = ' A emboscada deu certo: os inimigos começam feridos!'; }
    else { hpCut = 0.12; note = ' A emboscada falhou, e foi o grupo que apanhou primeiro.'; }
  }
  const objective = chosen.enemies?.includes('esqueleto') ? 'ossos' : Math.random() < 0.4 ? 'mare' : null;
  const prepare = setup(run, { objective, hurtFraction: hpCut });
  const won = await api.fight(run, 'combate', {
    fight: chosen,
    intro: `⚔️ ${chosen.text}${note}${objective ? `\n${OBJECTIVES[objective]}` : ''}`,
    setup: battle => {
      prepare(battle);
      for (const p of battle.players.filter(q => q.npc)) p.hp = Math.max(1, Math.round(p.maxHp * (1 - foeCut)));
    },
  });
  if (won) await api.reveal(run, 'comum', { title: '🎒 O que ficou pelo chão', text: 'Depois da luta, havia isto:', image: 'bau_aberto.jpg' });
  return won;
}

// O guardião de um selo: um elite com objetivo
async function guardian(run, api) {
  const enemyId = R.pick(run.dungeon.elites);
  const objective = api.alive(run).length > 1 && Math.random() < 0.5 ? 'lider' : 'ritual';
  const name = run.dungeon.enemies[enemyId].name;
  await run.channel.send(api.card(`## 👑 O guardião do selo\n**${name}** está entre vocês e o selo.\n${OBJECTIVES[objective]}`, { image: api.art(run.dungeon, objective === 'ritual' ? 'ritual.jpg' : 'sala_selo.jpg') }));
  await api.pause();
  return api.fight(run, 'elite', { enemyId, intro: `☠️ **${name}** defende o selo!\n${OBJECTIVES[objective]}`, setup: setup(run, { objective }) });
}

// ---------- Enigmas ----------

const PUZZLES = {
  sarcofagos: { title: 'Os três sarcófagos', make: E.sarcofagos, art: 'enigma_sarcofagos.jpg' },
  estatuas: { title: 'As quatro estátuas', make: E.estatuas, art: 'enigma_estatuas.jpg' },
  runas: { title: 'A parede de runas', make: E.runas, art: 'enigma_runas.jpg' },
};

// Retorna true se o grupo acertou. Quem erra paga na hora (cada enigma cobra do seu jeito).
async function puzzle(run, api) {
  const left = Object.keys(PUZZLES).filter(k => !run.expedition.puzzles.has(k));
  const kind = R.pick(left.length ? left : Object.keys(PUZZLES));
  run.expedition.puzzles.add(kind);
  const { title, make, art } = PUZZLES[kind];
  const data = make();
  const image = api.art(run.dungeon, art);

  if (data.show) {
    await api.ask(run, { body: `## 🔮 ${title}\nAs runas vão acender por poucos segundos. **Decorem a sequência.**`, options: [{ id: 'ok', label: 'Estamos prontos' }], image });
    if (run.over) return false;
    const flash = await run.channel.send(api.card(`## 🔮 ${title}\n# ${data.show}`, { image }));
    await new Promise(resolve => setTimeout(resolve, RUNES_MS()));
    await flash.edit({ components: api.card(`## 🔮 ${title}\n*As runas apagaram.*`, { image }).components, flags: 1 << 15 }).catch(() => {});
  }

  let options = data.options;
  const body = `## 🔮 ${title}\n${data.text}`;
  let choice = await api.ask(run, { body: body + api.status(run), options: [...options, { id: 'estudar', label: '🔮 Estudar (Inteligência)' }], image });
  if (choice === 'estudar') {
    const hero = api.best(run, 'inteligencia');
    let hint = `**${hero.member.name}** não conseguiu tirar nada dali.`;
    if (Math.random() < R.testChance(hero.points, run.level)) {
      const wrong = R.pick(options.filter(o => o.id !== data.answer));
      options = options.filter(o => o !== wrong);
      hint = `**${hero.member.name}** percebeu que **${wrong.label}** está errado.`;
    }
    choice = await api.ask(run, { body: `${body}\n\n🔮 ${hint}`, options, image });
  }
  if (run.over) return false;

  if (choice === data.answer) {
    await api.reveal(run, kind === 'sarcofagos' ? 'reliquia' : 'raro', { title: '✅ Acertaram!', text: 'A magia antiga se abriu e entregou o que guardava.', image: 'bau_aberto.jpg' });
    return true;
  }
  const right = data.options.find(o => o.id === data.answer).label;
  if (kind === 'sarcofagos') {
    await run.channel.send(api.card(`## ❌ Sarcófago errado\nEra **${right}**. A tampa que vocês abriram tem dentes.`, { image: api.art(run.dungeon, 'mimico.png') }));
    await api.pause();
    await api.fight(run, 'mimico', { intro: '☠️ O **Sarcófago Faminto** ataca!', setup: setup(run) });
  } else if (kind === 'runas') {
    rise(run, 2);
    await run.channel.send(api.card(`## ❌ Sequência errada\nEra **${right}**. As comportas se abriram e **a maré subiu**.\n${api.hurt(run, 0.12)}`, { image }));
  } else {
    await run.channel.send(api.card(`## ❌ Ordem errada\nEra **${right}**. As estátuas viraram a cabeça e cuspiram dardos.\n${api.hurt(run, 0.22)}`, { image }));
  }
  return false;
}

// ---------- Acontecimentos ----------

// Cada um decide em segredo se pega o ouro: se muitos pegarem, a maldição cai em todos
async function greed(run, api) {
  const image = api.art(run.dungeon, 'ev_ossuario.jpg');
  const group = api.alive(run);
  const limit = Math.max(1, R.pick([1, Math.floor(group.length / 2), Math.ceil(group.length / 2), group.length - 1]));
  const rule = group.length > 1
    ? `**Cada um decide em segredo.** Se no máximo **${limit}** pegar, quem pegou fica rico. Se mais gente pegar, a maldição cai em **todos**.`
    : 'Sozinho, é cara ou coroa: o esqueleto pode acordar, ou não.';
  const votes = await api.ask(run, {
    body: `## 💰 O ossuário do avarento\nUm esqueleto abraça uma pilha de ouro. Uma inscrição avisa: *"A fome de um eu perdoo. A de muitos, não."*\n${rule}${api.status(run)}`,
    options: [{ id: 'pegar', label: 'Pegar o ouro' }, { id: 'deixar', label: 'Deixar quieto' }],
    image, secret: group.length > 1,
  });
  if (run.over) return;
  const takers = group.length > 1 ? group.filter(m => votes.get(m.id) === 'pegar') : votes === 'pegar' ? group : [];
  if (!takers.length) return void (await run.channel.send(api.card('## 🦴 Ninguém tocou em nada\nO esqueleto parece decepcionado. Um sopro morno fecha as feridas do grupo.\n❤️ +15% de vida.' + api.heal(run, 0.15), { image })));
  const names = takers.map(m => `**${m.name}**`).join(', ');
  const cursed = group.length > 1 ? takers.length > limit : Math.random() < R.pick([0.3, 0.5, 0.7]);
  if (cursed) return void (await run.channel.send(api.card(`## ☠️ Ganância demais\nQuiseram o ouro: ${names}. O esqueleto ergueu a cabeça, e a maldição pegou todo mundo.\n${api.hurt(run, 0.28)}`, { image })));
  const lines = api.give(run, takers, 'reliquia');
  await run.channel.send(api.card(`## 💰 A inscrição perdoou\nPegaram o ouro: ${names}.\n${lines}`, { image }));
}

// Um mergulha, e decide até onde. Se o fôlego acabar, perde tudo o que achou no poço.
async function dive(run, api) {
  const image = api.art(run.dungeon, 'ev_mergulho.jpg');
  const group = api.alive(run);
  const who = group.length > 1
    ? await api.ask(run, { body: `## 🌊 O poço afundado\nLá embaixo brilha um tesouro. Só cabe **um** mergulhador. Quem vai?${api.status(run)}`, options: group.map((m, i) => ({ id: `m${i}`, label: m.name })), image })
    : 'm0';
  if (run.over) return;
  const diver = group[Number(who.slice(1))];
  const points = effectiveAttrs(getProfile(diver.id)).resistencia ?? 0;
  const j = () => 0.75 + Math.random() * 0.5; // cada poço tem a sua profundidade
  const depths = [{ kind: 'comum', mult: 1.15 * j(), name: 'o primeiro degrau' }, { kind: 'raro', mult: 0.9 * j(), name: 'o meio do poço' }, { kind: 'reliquia', mult: 0.7 * j(), name: 'o fundo' }];
  const found = [];
  for (const depth of depths) {
    const chance = Math.round(Math.min(0.95, R.testChance(points, run.level) * depth.mult) * 100);
    const choice = await api.ask(run, {
      body: `## 🌊 ${diver.name} no poço\nPróximo alvo: **${depth.name}** (${chance}% de o fôlego aguentar).\n${found.length ? `Já dá para levar **${found.length}** achado(s). Se faltar ar, perde todos.` : 'Ainda não pegou nada.'}`,
      options: [{ id: 'descer', label: 'Mergulhar mais' }, { id: 'subir', label: 'Voltar à tona' }],
      image,
    });
    if (run.over) return;
    if (choice === 'subir') break;
    if (Math.random() >= chance / 100) return void (await run.channel.send(api.card(`## 🫧 Faltou ar\n${diver.name} voltou engasgando, de mãos vazias.\n${api.hurt(run, 0.28, [diver])}`, { image })));
    found.push(depth.kind);
    await run.channel.send(api.card(`✅ **${diver.name}** chegou até ${depth.name} e achou alguma coisa.`));
    await api.pause();
  }
  if (!found.length) return void (await run.channel.send(api.card(`O grupo achou melhor não molhar o cabelo.`)));
  for (const kind of found) await api.reveal(run, kind, { title: '🎁 Tirado do poço', text: `${diver.name} trouxe para cima e o grupo dividiu:`, image: 'bau_aberto.jpg' });
}

// O barqueiro troca: cada coisa que ele faz tem um preço diferente
async function ferryman(run, api) {
  const image = api.art(run.dungeon, 'ev_barqueiro.jpg');
  const carrying = api.alive(run).filter(m => Object.keys(run.bag[m.id]).length);
  const traitor = Math.random() < 0.3;
  const choice = await askWary(run, api, {
    traitor,
    body: `## 🌊 O barqueiro\n*"Tudo tem um preço. Escolham o de vocês."*`,
    options: [
      { id: 'sangue', label: 'Sangue pelo mapa inteiro' },
      { id: 'mana', label: 'Mana para baixar a maré' },
      ...(carrying.length ? [{ id: 'item', label: 'Um achado por uma relíquia' }] : []),
      { id: 'nada', label: 'Recusar' },
    ],
    image,
  });
  if (run.over) return;
  if (traitor && choice !== 'nada') {
    const price = choice === 'sangue' ? api.hurt(run, 0.2) : choice === 'mana' ? api.drain(run, 'mana', 0.3) : stealFinds(run, api).join('\n');
    return void (await run.channel.send(api.card(`## 🗡️ O barqueiro mentiu\nCobrou o preço, empurrou o barco e sumiu rindo, sem entregar nada.\n${price}`, { image })));
  }
  if (choice === 'sangue') {
    for (const room of run.expedition.map.rooms) room.seen = room.revealed = true;
    return void (await run.channel.send(api.card(`O barqueiro bebeu e riscou o mapa todo na madeira do barco.\n${api.hurt(run, 0.2)}`, { image })));
  }
  if (choice === 'mana') {
    rise(run, -4);
    return void (await run.channel.send(api.card(`O remo bateu três vezes, e a água recuou.\n${api.drain(run, 'mana', 0.3)}`, { image })));
  }
  if (choice === 'item') {
    const lost = carrying.map(m => {
      const id = R.pick(Object.keys(run.bag[m.id]));
      const qty = run.bag[m.id][id];
      delete run.bag[m.id][id];
      return `**${m.name}** entregou ${R.lootText({ [id]: qty })}`;
    }).join('\n');
    return void (await api.reveal(run, 'reliquia', { title: '🌊 Troca feita', text: lost, image: 'ev_barqueiro.jpg' }));
  }
  await run.channel.send(api.card('*"Então nadem."* O barco sumiu no escuro.', { image }));
}

// Os mortos passam em procissão
async function procession(run, api) {
  const image = api.art(run.dungeon, 'ev_procissao.jpg');
  const choice = await api.ask(run, {
    body: `## 🕯️ A procissão\nMortos com velas vêm pelo corredor, um deles carregando um cofre.${api.status(run)}`,
    options: [{ id: 'esconder', label: 'Prender a respiração (todos)' }, { id: 'entrar', label: 'Entrar na fila (Inteligência)' }, { id: 'atacar', label: 'Tomar o cofre à força' }],
    image,
  });
  if (run.over) return;
  if (choice === 'esconder') {
    return void (await run.channel.send(api.card(api.eachTest(run, { attr: 'resistencia', text: 'Debaixo da água, parados, enquanto as velas passam.', success: {}, fail: { damage: 0.2 } }), { image })));
  }
  if (choice === 'entrar') {
    const hero = api.best(run, 'inteligencia');
    if (Math.random() < Math.min(0.95, R.testChance(hero.points, run.level) * (0.6 + Math.random() * 0.65))) {
      return void (await api.reveal(run, 'reliquia', { title: '🕯️ Ninguém notou', text: `${hero.member.name} guiou o grupo no passo dos mortos, até o cofre mudar de mãos.`, image: 'ev_procissao.jpg' }));
    }
  }
  await run.channel.send(api.card(choice === 'atacar' ? 'As velas se apagam ao mesmo tempo.' : 'Alguém errou o passo. Todas as cabeças se viraram.', { image }));
  await api.pause();
  const won = await api.fight(run, 'combate', { fight: { enemies: ['esqueleto', 'espectro', 'esqueleto'] }, intro: `⚔️ A procissão ataca!\n${OBJECTIVES.ossos}`, setup: setup(run, { objective: 'ossos' }) });
  if (won) await api.reveal(run, 'raro', { title: '🎒 O cofre dos mortos', text: 'Dentro dele, havia isto:', image: 'bau_aberto.jpg' });
}

// ---------- Câmaras ----------

// Uma ponte de ossos: cada vez o vão e o jeito de atravessar são outros
async function bones(run, api) {
  const image = api.art(run.dungeon, 'ev_ossuario.jpg');
  const WAYS = [
    { id: 'destreza', label: 'Saltar de osso em osso', attr: 'destreza' },
    { id: 'forca', label: 'Empurrar os ossos soltos', attr: 'forca' },
    { id: 'resistencia', label: 'Atravessar a nado, devagar', attr: 'resistencia' },
    { id: 'inteligencia', label: 'Achar o osso firme', attr: 'inteligencia' },
  ];
  const ways = R.shuffle(WAYS).slice(0, 3);
  const choice = await api.ask(run, {
    body: `## 🦴 A ponte de ossos\nUma ponte feita de costelas atravessa a água escura. Os ossos rangem, e há **${R.pick(['um vão largo', 'ossos soltos', 'uma corrente forte'])}** no caminho.${api.status(run)}`,
    options: [...ways.map(w => ({ id: w.id, label: `${w.label} (${ATTRIBUTES[w.attr]})` })), { id: 'volta', label: 'Dar a volta' }],
    image,
  });
  if (run.over) return;
  if (choice === 'volta') return void (await run.channel.send(api.card('O grupo achou outro caminho. A água lambeu os pés.', { image })));
  const hero = api.best(run, choice);
  const chance = Math.min(0.95, R.testChance(hero.points, run.level) * (0.6 + Math.random() * 0.65));
  if (Math.random() < chance) return void (await api.reveal(run, 'raro', { title: '🦴 Do outro lado', text: `${hero.member.name} guiou o grupo. Numa costela, alguém deixou isto:`, image: 'bau_aberto.jpg' }));
  rise(run, 1);
  await run.channel.send(api.card(`## 🌊 A ponte cedeu\n**${hero.member.name}** errou o apoio e o grupo caiu na água.\n${api.hurt(run, 0.16)}`, { image }));
}

// Um mascate afogado: cada vez vende coisas diferentes, e nem tudo vale o preço
async function peddler(run, api) {
  const image = api.art(run.dungeon, 'ev_barqueiro.jpg');
  const GOODS = {
    vida: { label: 'Poção turva (cura)', text: 'cura 50% da vida, custa 25% da mana', go: () => { api.heal(run, 0.5); return `❤️ As feridas se fecham (+50% de vida).\n${api.drain(run, 'mana', 0.25)}`; } },
    fole: { label: 'Fumaça de vela (fôlego)', text: 'devolve 60% de mana e energia, custa 15% da vida', go: () => { const t = api.hurt(run, 0.15); api.restore(run, 0.6); return `🔷⚡ O fôlego volta.\n${t}`; } },
    mare: { label: 'Sino do barqueiro (maré)', text: 'baixa a maré, custa 20% da energia', go: () => { rise(run, -3); return `🌊 A água recua.\n${api.drain(run, 'energy', 0.2)}`; } },
    mapa: { label: 'Mapa rasgado (visão)', text: 'mostra o mapa, custa 12% da vida', go: () => { for (const room of run.expedition.map.rooms) room.seen = room.revealed = true; return `🔮 O mapa se completou.\n${api.hurt(run, 0.12)}`; } },
    achado: { label: 'Bolsa fechada (achado)', text: 'uma bolsa misteriosa, custa 20% da vida', go: null },
  };
  const offered = R.shuffle(Object.keys(GOODS)).slice(0, 2);
  const choice = await api.ask(run, {
    body: `## 🎒 O mascate afogado\n*"Só tenho duas coisas hoje."*\n${offered.map(k => `**${GOODS[k].label}:** ${GOODS[k].text}`).join('\n')}${api.status(run)}`,
    options: [...offered.map(k => ({ id: k, label: GOODS[k].label })), { id: 'nada', label: 'Não comprar' }],
    image,
  });
  if (run.over || choice === 'nada') return;
  if (choice === 'achado') {
    const price = api.hurt(run, 0.2);
    if (Math.random() < 0.5) return void (await api.reveal(run, 'reliquia', { title: '🎒 A bolsa tinha algo', text: price, image: 'bau_aberto.jpg' }));
    return void (await run.channel.send(api.card(`## 🎒 A bolsa estava vazia\n*"Eu disse que era misteriosa."*\n${price}`, { image })));
  }
  await run.channel.send(api.card(GOODS[choice].go(), { image }));
}

const beg = (run, api) => helpRequest(run, api, { setup: setup(run) });
const EVENTS = [greed, dive, ferryman, procession, beg, bones, peddler];

const ENTER = {
  async luta(run, api) { await skirmish(run, api); },

  async selo(run, api) {
    const kind = run.expedition.guards.pop() ?? 'luta';
    if (kind === 'enigma') {
      // errou o enigma: o guardião aparece de qualquer jeito, então o selo nunca fica perdido
      if (!(await puzzle(run, api)) && !run.over) await guardian(run, api);
    } else await guardian(run, api);
    if (run.over) return;
    run.expedition.seals++;
    await run.channel.send(api.card(`## 👑 Selo ${run.expedition.seals} de ${SEALS}\n${run.expedition.seals === SEALS ? '**Os três estão juntos.** A tumba pode ser aberta.' : 'O selo pesa na mochila. A água sente e sobe.'}`, { image: api.art(run.dungeon, 'sala_selo.jpg') }));
    if (run.expedition.seals < SEALS) rise(run, 1);
  },

  async enigma(run, api) { await puzzle(run, api); },

  async evento(run, api) {
    const left = EVENTS.filter(e => !run.expedition.events.has(e));
    const event = R.pick(left.length ? left : EVENTS);
    run.expedition.events.add(event);
    await event(run, api);
  },

  async alavanca(run, api) {
    const image = api.art(run.dungeon, 'sala_alavanca.jpg');
    const effects = R.shuffle([-4, 0, 2]);
    let options = ['A', 'B', 'C'].map((n, i) => ({ id: String(i), label: `Alavanca ${n}` }));
    const body = '## 🔷 As comportas\nTrês alavancas enferrujadas. Uma **escoa** a água, uma está quebrada e uma **inunda** ainda mais.';
    let choice = await api.ask(run, { body: body + api.status(run), options: [...options, { id: 'estudar', label: '🔮 Olhar os canos (Inteligência)' }, { id: 'nada', label: 'Não mexer' }], image });
    if (choice === 'estudar') {
      const hero = api.best(run, 'inteligencia');
      let hint = `**${hero.member.name}** não entendeu os canos.`;
      if (Math.random() < R.testChance(hero.points, run.level)) {
        const bad = String(effects.indexOf(2));
        hint = `**${hero.member.name}** descobriu que a **${options[bad].label}** inunda.`;
        options = options.filter(o => o.id !== bad);
      }
      choice = await api.ask(run, { body: `${body}\n\n🔮 ${hint}`, options: [...options, { id: 'nada', label: 'Não mexer' }], image });
    }
    if (run.over || choice === 'nada') return;
    const effect = effects[Number(choice)];
    rise(run, effect);
    await run.channel.send(api.card(effect < 0 ? '✅ As comportas rangem e **a maré baixa**.' : effect ? '🌊 Errada. A água jorra e **a maré sobe**.' : 'A alavanca saiu na mão de quem puxou. Nada acontece.', { image }));
  },

  async santuario(run, api) {
    const image = api.art(run.dungeon, 'sala_santuario.jpg');
    const traitor = Math.random() < 0.2;
    const choice = await askWary(run, api, {
      traitor,
      body: `## 🕯️ Um santuário seco\nA estátua concede **uma** graça só.`,
      options: [...R.shuffle([{ id: 'vida', label: 'Fechar as feridas' }, { id: 'folego', label: 'Recuperar mana e energia' }, { id: 'visao', label: 'Ver o mapa inteiro' }, { id: 'mare', label: 'Baixar a maré' }]).slice(0, 3), { id: 'nada', label: 'Não pedir nada' }],
      image,
    });
    if (run.over || choice === 'nada') return;
    if (traitor) {
      api.drain(run, 'mana', 0.3);
      return void (await run.channel.send(api.card(`## 🗡️ Um santuário falso\nA estátua sorri torto. A "graça" era uma sanguessuga de mana.\n${api.hurt(run, 0.18)}`, { image })));
    }
    if (choice === 'mare') { rise(run, -3); return void (await run.channel.send(api.card('🌊 A estátua chorou água limpa, e **a maré baixou**.', { image }))); }
    let text = '❤️ As feridas do grupo se fecharam.' + (choice === 'vida' ? api.heal(run, 0.45) : '');
    if (choice === 'folego') { api.restore(run, 0.5); text = '🔷⚡ O grupo recuperou metade da mana e da energia.'; }
    if (choice === 'visao') {
      for (const room of run.expedition.map.rooms) room.seen = room.revealed = true;
      text = '🔮 Por um instante, o grupo viu a catacumba inteira.';
    }
    await run.channel.send(api.card(text, { image }));
  },
};

// Anda pelo mapa até o grupo abrir a tumba (ou a expedição acabar)
async function explore(run, api) {
  const map = generate(run.dungeon.map);
  run.expedition = { map, tide: 0, seals: 0, puzzles: new Set(), events: new Set(), guards: R.shuffle(['enigma', 'luta', R.pick(['enigma', 'luta'])]) };
  enter(map, map.start);
  const state = run.expedition;

  while (!run.over) {
    await api.pause();
    if (run.over) return;
    const open = state.seals === SEALS;
    const ways = exits(map, map.at);
    // só os caminhos que ainda dizem algo: os já explorados estão no mapa e nos botões
    const lines = ways.filter(({ to }) => to === map.boss || !map.rooms[to].visited || (!map.rooms[to].done && ENTER[map.rooms[to].type])).map(({ dir, to }) => {
      const room = map.rooms[to];
      const what = room.type === 'tumba' ? (open ? 'a porta da tumba, pronta para abrir' : `a porta da tumba, selada (faltam ${SEALS - state.seals} selo(s))`)
        : room.visited || room.revealed ? ROOMS[room.type].name : ROOMS[room.type].hint;
      return `${DIRS[dir].emoji} **${DIRS[dir].label}:** ${what}`;
    });
    const choice = await api.ask(run, {
      body: `## 💧 ${run.dungeon.name}\n${tideText(state.tide)}${lines.length ? `\n\n${lines.join('\n')}` : ''}${api.status(run)}`,
      options: ways.filter(w => open || w.to !== map.boss).map(w => ({ id: w.dir, label: `${DIRS[w.dir].emoji} ${DIRS[w.dir].label}` })),
      image: await mapImage(run.dungeon, map, state).catch(() => null),
    });
    if (run.over) return;
    enter(map, step(map, map.at, choice));
    if (map.at === map.boss) return;

    rise(run, 1);
    const room = map.rooms[map.at];
    const damage = tideHurt(state.tide);
    if (damage) await run.channel.send(api.card(`🌊 A água gelada cobra o preço: ${api.hurt(run, damage)}`));
    if (room.done || !ENTER[room.type]) continue;
    await ENTER[room.type](run, api);
    room.done = true;
  }
}

module.exports = { explore, generate, exits, step, enter, mapImage, onTurn, onFall, setup, ROOMS, OBJECTIVES };
