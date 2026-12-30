// Etapa COMBATE: uma batalha de verdade (o motor de battle.js) do grupo da cena contra os inimigos da aba Inimigos.
// A força vem do nível e do papel do inimigo (vida e dano pela régua das masmorras), nunca de números à mão.
// Os inimigos agem sozinhos no turno deles (mesmo jeito da caçada: andam até encostar e usam o golpe mais forte).
// O fim da luta chega ao runtime por `battle.mission.resolve(team)` (0 = o grupo venceu, 1 = perdeu, null = fugiu/abandonou).
const { createBattle, getBattle, endBattle, currentPlayer, enemiesOf, abilitiesOf, canAfford, spend, checkStep, movePlayer, startActions, inAnyBattle, freeCellsNear } = require('../combat/battle');
const { getProfile } = require('../combat/profiles');
const { getMods } = require('../combat/effects');
const { distance, DIRECTIONS } = require('../combat/grid');
const { panelPayload, asEdit } = require('../combat/render');
const { playAction } = require('../combat/actions');
const { loadAvatar } = require('../combat/image');
const { maxHp, maxMana } = require('../combat/progression');
const { getGrimoire } = require('../combat/grimoires');
const { spellsFor } = require('../dungeon/spells');
const { temEspecial, golpeEspecial } = require('./especial');
const C = require('../combat/config');
const store = require('./store');

const IDLE_MS = 10 * 60 * 1000; // sem ninguém agir por esse tempo, a luta é interrompida e a missão continua nesta etapa
const sleep = ms => new Promise(r => setTimeout(r, ms));
const D = C.DUNGEON;
const emLuta = new Set(); // cenas com uma luta aberta (clique duplo em "Enfrentar")

// Uma criatura pronta para o motor de batalha. `group`: quantos jogadores lutam.
function criatura(def, group, { index, suffix }) {
  const base = D.ENEMY[def.papel];
  const level = def.nivel;
  const H = maxHp(level);
  const ease = Math.max(D.EASE.min, 1 - D.EASE.perLevel * Math.max(0, level - 3));
  const solo = group === 1 ? D.SOLO : { hp: 1 + D.PER_EXTRA.hp * (group - 1), hit: 1 + D.PER_EXTRA.hit * (group - 1) };
  const hp = Math.max(8, Math.round(H * (base.hp + base.hpPerExtra * (group - 1)) * solo.hp * ease));
  const hit = Math.max(2, H * base.hit * solo.hit * ease);
  const id = `ms_${def.id}_${index}`;
  const faixa = forca => [Math.max(1, Math.round(hit * forca * 0.85)), Math.max(2, Math.round(hit * forca * 1.15))];
  // Cavaleiro (tem grimório): usa as mesmas magias dos jogadores, com o custo de mana delas e o dano da criatura, como nas
  // masmorras (dungeon/rules.js). Quais magias ele sabe depende do nível dele. Ele não tem golpe comum: selado, perde o ataque.
  const livro = def.grimorio ? getGrimoire(def.grimorio) : null;
  const magias = livro ? spellsFor(livro.id, def.papel, level) : [];
  const golpe = { id, name: def.golpe || 'Golpe', type: 'attack', range: 1, energyCost: 0, damage: faixa(1) };
  const custom = magias.length ? {} : { [id]: golpe };
  if (!magias.length && temEspecial(def)) custom[`${id}_esp`] = golpeEspecial(def, `${id}_esp`, faixa, H);
  magias.forEach((m, i) => {
    custom[m.id] = {
      ...m, attributeScale: 1, // a raridade do grimório não multiplica: o dano da criatura já vem pronto
      applies: m.applies?.map(e => (['envenenado', 'sangramento', 'queimadura'].includes(e.effect) ? { ...e, power: Math.max(1, Math.round(H * 0.008 * (e.power ?? 1))) } : e)),
      damage: faixa((1 + 0.15 * Math.min(i, 3)) * (m.splash ? 0.85 : 1)),
    };
  });
  const attrs = { destreza: Math.round(level * 0.5) };
  return {
    id: `npc:${def.id}:${index}`,
    name: [def.nome, magias.length && `(${livro.name})`, suffix].filter(Boolean).join(' '),
    grimoireId: magias.length ? livro.id : null,
    npc: true,
    avatarUrl: def.imagemUrl || null,
    abilities: Object.keys(custom),
    custom,
    size: Number(def.tamanho) || 1, // 2 ou 3: ocupa 2×2 ou 3×3 casas no mapa
    stats: { level, attrs, maxHp: hp, maxMana: magias.length ? Math.round(maxMana(level) * D.NPC_MANA[def.papel]) : 0, maxEnergy: 0, speed: C.BASE_SPEED + attrs.destreza, lineage: null, grimoire: null, clovers: undefined },
  };
}

// Lista de grupos [{ id, copias }] -> criaturas numeradas ("Lobo 1", "Lobo 2")
function criaturasDaEtapa(etapa, group) {
  const lista = [];
  for (const g of etapa.inimigos) {
    const def = store.inimigo(g.id);
    if (!def) continue;
    for (let i = 1; i <= g.copias; i++) lista.push({ def, suffix: g.copias > 1 ? String(i) : '' });
  }
  return lista.map((x, index) => criatura(x.def, group, { index, suffix: x.suffix }));
}

// Começa a luta no canal do clique. `interaction` já foi respondida com deferReply. `quem`: ids da cena que lutam.
async function iniciar(interaction, cena, etapa, { resolve }) {
  const canal = interaction.channelId;
  if (emLuta.has(cena.id)) return { erro: 'A luta desta missão já está acontecendo.' };
  if (getBattle(canal)) return { erro: 'Já existe uma batalha neste canal. Esperem ela acabar.' };
  const quem = cena.membros.filter(id => !inAnyBattle(id)).slice(0, C.PARTY_MAX_SIZE);
  if (!quem.includes(interaction.user.id)) return { erro: 'Você já está em outra batalha.' };

  const jogadores = [];
  for (const id of quem) {
    const profile = getProfile(id);
    const user = await interaction.client.users.fetch(id).catch(() => null);
    jogadores.push({ id, name: profile.name ?? user?.displayName ?? 'Aventureiro', avatarUrl: profile.portraitUrl ?? user?.displayAvatarURL({ extension: 'png', size: 256 }) });
  }
  const inimigos = criaturasDaEtapa(etapa, jogadores.length);
  if (!inimigos.length) return { erro: 'Os inimigos desta luta não existem mais. Avise a staff.' };

  const battle = createBattle(canal, jogadores, inimigos);
  await Promise.all(battle.players.map(async p => { p.avatar = await loadAvatar(p.avatarUrl, { square: p.npc }); }));
  const aliados = battle.players.filter(p => !p.npc);
  const foes = battle.players.filter(p => p.npc);
  const espalhar = (grupo, col) => grupo.forEach((p, i) => {
    const mid = Math.floor(battle.rows / 2);
    const passo = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    p.pos = { col, row: Math.max(0, Math.min(battle.rows - 1, mid + passo * 2)) };
  });
  espalhar(aliados, 1);
  espalhar(foes, battle.cols - 2);
  if (foes.some(p => p.size > 1)) arrumarGrandes(battle, foes);
  battle.phase = 'combat';
  emLuta.add(cena.id);
  battle.mission = {
    cenaId: cena.id,
    resolve: team => { emLuta.delete(cena.id); clearTimeout(battle.idleTimer); return resolve(team); },
  };
  const primeiro = currentPlayer(battle);
  battle.message = await interaction.editReply(asEdit(await panelPayload(
    battle,
    `⚔️ ${foes.map(f => `**${f.name}**`).join(', ')} ${foes.length > 1 ? 'surgem' : 'surge'} diante de ${aliados.map(a => `**${a.name}**`).join(', ')}! ${primeiro.npc ? 'Eles atacam primeiro.' : 'Vocês têm a iniciativa.'}`,
  )));
  armarIdle(battle);
  if (primeiro.npc) runNpcTurn(battle);
  return { ok: true };
}

// Com inimigo grande no grupo: cada um vai para o lugar livre mais perto do dele em que caiba inteiro (os maiores primeiro)
function arrumarGrandes(battle, foes) {
  const queria = new Map(foes.map(p => [p, { col: battle.cols - 1 - (p.size ?? 1), row: p.pos.row }]));
  for (const p of foes) p.pos = null;
  for (const p of [...foes].sort((a, b) => (b.size ?? 1) - (a.size ?? 1))) {
    let lugar = freeCellsNear(battle, queria.get(p), p)[0];
    if (!lugar && p.size > 1) { // mapa apertado demais: entra no tamanho normal
      p.size = 1;
      lugar = freeCellsNear(battle, queria.get(p), p)[0];
    }
    p.pos = lugar ?? queria.get(p);
  }
}

// Interrompe a luta se ninguém agir por um tempo: a missão volta a esperar o grupo (pode enfrentar de novo)
function armarIdle(battle) {
  clearTimeout(battle.idleTimer);
  battle.idleTimer = setTimeout(async () => {
    if (battle.over) return;
    endBattle(battle);
    await battle.message?.edit(asEdit(await panelPayload(battle, '💨 A luta foi interrompida: ninguém agiu por um bom tempo. Quando quiserem, cliquem em **Enfrentar** de novo.', { frozen: true }))).catch(() => {});
    battle.mission?.resolve(null);
  }, IDLE_MS);
}

// ---- Turno dos inimigos ----

const passoMaisPerto = (battle, quem, alvo) => Object.keys(DIRECTIONS)
  .map(dir => ({ dir, step: checkStep(battle, quem, dir) }))
  .filter(x => !x.step.error)
  .sort((a, b) => distance(a.step.dest, alvo.pos) - distance(b.step.dest, alvo.pos))[0];

const usavel = (npc, a, dist) => a.range >= dist && canAfford(npc, a) && !(npc.cooldowns[a.id] > 0);

async function runNpcTurn(battle) {
  const { passTurn, endTurn } = require('../combat/panel');
  const npc = currentPlayer(battle);
  await sleep(2500);
  if (battle.over || battle.pending || currentPlayer(battle) !== npc) return;
  armarIdle(battle);
  // Cavaleiro ou bicho com golpe especial: joga como os das masmorras (que sabem usar alcance e recarga)
  if (npc.maxMana > 0 || npc.abilities.length > 1) return require('../dungeon/ai').runEnemyTurn(battle, 0);
  const alvos = enemiesOf(battle, npc).sort((a, b) => distance(npc.pos, a.pos) - distance(npc.pos, b.pos));
  const alvo = alvos[0];
  if (!alvo) return passTurn(battle, `⚔️ ${npc.name} olhou em volta e não achou ninguém.`);
  const mods = getMods(npc);

  if (!mods.noAct) {
    // Anda até encostar no alvo: os golpes dos inimigos são corpo a corpo
    // O grande contorna os obstáculos (não passa em corredor estreito); os outros vão direto
    const rota = npc.size > 1 ? require('../dungeon/ai').pathTo(battle, npc, alvo, 1) ?? [] : [];
    for (const dir of rota) {
      if (battle.turn.phase !== 'move' || movePlayer(battle, npc, dir).error) break;
    }
    while (battle.turn.phase === 'move' && battle.turn.movesLeft > 0 && distance(npc.pos, alvo.pos) > 1) {
      const melhor = passoMaisPerto(battle, npc, alvo);
      if (!melhor || distance(melhor.step.dest, alvo.pos) >= distance(npc.pos, alvo.pos)) break;
      movePlayer(battle, npc, melhor.dir);
    }
    if (battle.turn.phase === 'move') startActions(battle);
    const dist = distance(npc.pos, alvo.pos);
    const ataque = abilitiesOf(npc, 'attack').filter(a => usavel(npc, a, dist)).sort((a, b) => b.damage[1] - a.damage[1])[0];
    if (ataque) {
      battle.turn.attacked = true;
      battle.turn.queuedAttack = ataque;
      battle.turn.queuedTargetId = alvo.id;
      if (ataque.cooldown) npc.cooldowns[ataque.id] = ataque.cooldown;
      spend(npc, ataque);
      await playAction(battle.message.channel, npc.name, ataque);
      if (battle.over || battle.pending || currentPlayer(battle) !== npc) return;
    }
  }
  // Encerra o turno pelo mesmo caminho do jogador: o golpe é resolvido e o alvo escolhe a reação
  const shim = { deferUpdate: async () => {}, update: async payload => { await battle.message.edit(payload); } };
  battle.ending = true;
  try { return await endTurn(battle, npc, shim); } finally { battle.ending = false; }
}

module.exports = { iniciar, runNpcTurn, arrumarGrandes, armarIdle, criatura, criaturasDaEtapa };
