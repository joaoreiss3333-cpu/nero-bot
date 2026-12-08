// Caçada de javali: uma batalha de verdade (o motor de battle.js) contra uma criatura controlada pelo bot.
// O jogador luta com os botões do painel (andar, escolher o golpe); o javali age sozinho no turno dele.
// Ao vencer, o jogador leva a caça (a tabela `cacada` de crafting.js).
const path = require('path');
const { createBattle, getBattle, endBattle, currentPlayer, enemiesOf, abilitiesOf, abilityOf, canAfford, abilityCost, resourceLabel, spend, checkStep, movePlayer, startActions } = require('./battle');
const { getProfile, save } = require('./profiles');
const { getMods } = require('./effects');
const { distance, DIRECTIONS, formatCoord } = require('./grid');
const { panelPayload, asEdit } = require('./render');
const { playAction } = require('./actions');
const { loadAvatar } = require('./image');
const { ATTRIBUTES, maxEnergy, speed } = require('./progression');
const { LOCATIONS, markGathered } = require('./crafting');
const { addItem, getItem, RARITIES } = require('./items');
const { fmt } = require('./economy');
const C = require('./config');

const BOAR_IMAGE = path.join(__dirname, '..', '..', 'assets', 'summons', 'javali.png');
const IDLE_MS = 10 * 60 * 1000; // sem ninguém agir por esse tempo, o javali foge e o canal fica livre
const sleep = ms => new Promise(r => setTimeout(r, ms));

// O javali é uma caça de iniciante (nível 3 ou menos): não cresce com o nível de quem caça. Números provisórios (revisão geral depois).
const BOAR_LEVEL = 3;
function boarFor() {
  const level = BOAR_LEVEL;
  const attrs = Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, 0]));
  attrs.forca = 0;
  attrs.destreza = 1;
  const hp = 24;
  return {
    id: 'npc:javali', name: 'Javali Selvagem', npc: true, avatarUrl: BOAR_IMAGE,
    abilities: ['javali_chifrada', 'javali_investida'],
    stats: { level, attrs, maxHp: hp, maxMana: 0, maxEnergy: maxEnergy(level), speed: speed({ attrs }), lineage: null, grimoire: null, clovers: undefined },
  };
}

const isHunt = battle => !!battle?.hunt;

// Começa a caçada de `user` ({ id, name, avatarUrl }) no canal. Retorna a batalha.
async function startHunt(interaction, user) {
  const profile = getProfile(user.id);
  const battle = createBattle(interaction.channelId, [user], [boarFor()]);
  await Promise.all(battle.players.map(async p => { p.avatar = await loadAvatar(p.avatarUrl); }));
  const mid = Math.floor(battle.rows / 2);
  const me = battle.players.find(p => !p.npc);
  const boar = battle.players.find(p => p.npc);
  me.pos = { col: 1, row: mid };
  boar.pos = { col: battle.cols - 2, row: mid };
  battle.phase = 'combat';
  battle.hunt = { userId: user.id };
  markGathered(profile, 'cacada');
  save();
  return battle;
}

// Painel de abertura (editando a resposta do comando)
async function openHunt(interaction, battle) {
  const first = currentPlayer(battle);
  battle.message = await interaction.editReply(asEdit(await panelPayload(
    battle,
    `🐗 Um **Javali Selvagem** surgiu entre as árvores! ${first.npc ? 'Ele ataca primeiro.' : 'Você tem a iniciativa.'}`,
  )));
  armIdle(battle);
  if (first.npc) return runNpcTurn(battle);
}

// Foge se ninguém agir por um tempo
function armIdle(battle) {
  clearTimeout(battle.idleTimer);
  battle.idleTimer = setTimeout(async () => {
    if (battle.over) return;
    endBattle(battle);
    await battle.message?.edit(asEdit(await panelPayload(battle, '💨 O javali se cansou de esperar e sumiu mata adentro. A caçada acabou.', { frozen: true }))).catch(() => {});
  }, IDLE_MS);
}

// O que a vitória (ou a derrota) rende. Retorna o texto para o painel final.
function huntOutcome(battle, team) {
  const profile = getProfile(battle.hunt.userId);
  if (team !== 0) return '🐗 O javali levou a melhor desta vez. Você escapou com o orgulho ferido.';
  const loot = LOCATIONS.cacada.loot.filter(l => l.item);
  let roll = Math.random() * loot.reduce((s, l) => s + l.weight, 0);
  const drops = [];
  // Garante a carne (a caça deu certo); o resto é sorteado pela tabela
  const meat = loot[0];
  drops.push({ item: meat.item, qty: meat.min + Math.floor(Math.random() * (meat.max - meat.min + 1)) });
  for (const l of loot.slice(1)) {
    if (Math.random() < l.weight / 100) drops.push({ item: l.item, qty: l.min + Math.floor(Math.random() * (l.max - l.min + 1)) });
  }
  const lines = drops.map(d => {
    const item = getItem(d.item);
    const before = profile.inventory?.[d.item] ?? 0;
    const got = addItem(profile, d.item, d.qty) - before;
    return `${item.emoji} **${item.name}** ×${got} ${RARITIES[item.rarity].emoji}`;
  });
  save();
  return `🏹 **A caça foi sua!** Você ficou com:\n${lines.join('\n')}`;
}

// ---- Turno do javali ----

const nearestStep = (battle, who, target) => Object.keys(DIRECTIONS)
  .map(dir => ({ dir, step: checkStep(battle, who, dir) }))
  .filter(x => !x.step.error)
  .sort((a, b) => distance(a.step.dest, target.pos) - distance(b.step.dest, target.pos))[0];

const usable = (boar, a, dist) => a.range >= dist && canAfford(boar, a) && !(boar.cooldowns[a.id] > 0);

async function runNpcTurn(battle) {
  const { passTurn, endTurn } = require('./panel');
  const boar = currentPlayer(battle);
  await sleep(2500);
  if (battle.over || battle.pending || currentPlayer(battle) !== boar) return;
  armIdle(battle);
  const target = enemiesOf(battle, boar)[0];
  if (!target) return passTurn(battle, `🐗 ${boar.name} farejou o ar e não achou ninguém.`);
  const attacks = abilitiesOf(boar, 'attack');
  const mods = getMods(boar);

  if (!mods.noAct) {
    // Chega perto: se a Investida está disponível, basta ficar a 3 casas; senão vai até colar
    const wantDist = attacks.some(a => a.id === 'javali_investida' && usable(boar, a, 3)) ? 3 : 1;
    while (battle.turn.phase === 'move' && battle.turn.movesLeft > 0 && distance(boar.pos, target.pos) > wantDist) {
      const best = nearestStep(battle, boar, target);
      if (!best || distance(best.step.dest, target.pos) >= distance(boar.pos, target.pos)) break;
      movePlayer(battle, boar, best.dir);
    }
    if (battle.turn.phase === 'move') startActions(battle);
    const dist = distance(boar.pos, target.pos);
    const options = attacks.filter(a => usable(boar, a, dist)).sort((a, b) => (dist > 1 ? b.range - a.range : a.range - b.range));
    const attack = options[0];
    if (attack) {
      battle.turn.attacked = true;
      battle.turn.queuedAttack = attack;
      battle.turn.queuedTargetId = target.id;
      if (attack.cooldown) boar.cooldowns[attack.id] = attack.cooldown;
      spend(boar, attack);
      await playAction(battle.message.channel, boar.name, attack, { block: false });
    }
  }
  // Encerra o turno do javali pelo mesmo caminho do jogador: o golpe é resolvido e o jogador escolhe a reação
  const shim = { deferUpdate: async () => {}, update: async payload => { await battle.message.edit(payload); } };
  battle.ending = true;
  try { return await endTurn(battle, boar, shim); } finally { battle.ending = false; }
}

// ---- Botões de golpe do jogador ----

// Golpes simples de alvo único que cabem num botão (os que pedem direção, área, aliado ou custo de vida ficam no /habilidade)
function huntAttacks(battle, me) {
  return abilitiesOf(me, 'attack')
    .filter(a => !a.area && a.allyRange === undefined && !a.hpCost && !a.consumesActive && !a.requiresActive && !a.copied && !a.targetsAllies)
    .slice(0, 5);
}

// Botão de golpe (`hk:<id>`): prepara o ataque no javali e já encerra o turno
async function handleHuntAttack(interaction, battle, me, abilityId) {
  const { endTurn } = require('./panel');
  const reply = content => interaction.reply({ content, ephemeral: true });
  const ability = huntAttacks(battle, me).find(a => a.id === abilityId);
  if (!ability) return reply('Você não tem esse golpe.');
  if (battle.turn.attacked) return reply('Você já atacou neste turno.');
  const mods = getMods(me);
  if (mods.noAct) return reply('Você não consegue agir neste turno por causa de um efeito.');
  if (mods.noMagic && ability.magic) return reply('Você está **Selado**: não consegue usar magias agora.');
  if (!canAfford(me, ability)) return reply(`${resourceLabel(ability) === 'mana' ? 'Mana' : 'Energia'} insuficiente para **${ability.name}**.`);
  if (me.cooldowns[ability.id] > 0) return reply(`**${ability.name}** está em recarga: faltam ${me.cooldowns[ability.id]} turno(s).`);
  const foe = enemiesOf(battle, me)[0];
  if (!foe) return reply('Não há ninguém para atacar.');
  const dist = distance(me.pos, foe.pos);
  if (dist > Math.min(ability.range, mods.visionCap)) return reply(`O javali está a ${dist} casa(s) e **${ability.name}** alcança ${ability.range}. Aproxime-se.`);
  if (battle.ending) return interaction.deferUpdate();
  battle.ending = true;
  try {
    if (battle.turn.phase === 'move') startActions(battle);
    battle.turn.attacked = true;
    battle.turn.queuedAttack = ability;
    battle.turn.queuedTargetId = foe.id;
    if (ability.cooldown) me.cooldowns[ability.id] = ability.cooldown;
    spend(me, ability);
    armIdle(battle);
    await playAction(battle.message.channel, me.name, ability, { block: false });
    return await endTurn(battle, me, interaction);
  } finally { battle.ending = false; }
}

module.exports = { startHunt, openHunt, isHunt, huntOutcome, runNpcTurn, huntAttacks, handleHuntAttack, armIdle, boarFor, formatCoord };
