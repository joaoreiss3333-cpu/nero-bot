// Contas da masmorra (sem nada de Discord): nível, portas, baús, testes de atributo, XP e recompensas.
const C = require('../combat/config');
const { getItem, addItem, RARITIES } = require('../combat/items');
const { addXp, xpToNext, maxHp } = require('../combat/progression');
const { chanceRound } = require('../combat/effects');

const D = C.DUNGEON;

const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = list => list[Math.floor(Math.random() * list.length)];
const shuffle = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = rand(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

// O dia no horário de Brasília (é o que vale para o limite de 1 exploração por dia)
const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
const usedToday = profile => profile.dungeonDay === today();

// Nível das criaturas: o da masmorra, ou mais, se o grupo for forte (meio caminho entre a média e o mais forte)
function levelFor(dungeon, levels) {
  const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
  return Math.max(dungeon.minLevel, Math.round((avg + Math.max(...levels)) / 2));
}

// Portas de uma etapa: 2 ou 3 caminhos diferentes (a etapa só de combate sempre tem 2), cada um com a sua pista
function doorsFor(dungeon, stage) {
  const types = dungeon.stages[stage];
  const unique = [...new Set(types)];
  const chosen = unique.length === 1 ? types : shuffle(unique).slice(0, Math.random() < 0.4 ? 3 : 2);
  const hints = {};
  return chosen.map(type => {
    hints[type] ??= shuffle(dungeon.hints[type]);
    return { type, hint: hints[type].pop() };
  });
}

// Quantos inimigos tem cada tipo de luta, conforme o tamanho do grupo
const normalCount = group => (group <= 2 ? group + 1 : group); // 1 -> 2, 2 -> 3, 3 -> 3, 4 -> 4

// Uma criatura pronta para o motor de batalha. `level`: nível da masmorra; `group`: quantos exploram.
function buildEnemy(dungeon, enemyId, { level, group, suffix = '', index = 0 }) {
  const def = dungeon.enemies[enemyId];
  const base = D.ENEMY[def.kind];
  const H = maxHp(level);
  const ease = Math.max(D.EASE.min, 1 - D.EASE.perLevel * Math.max(0, level - 3));
  const solo = group === 1 ? D.SOLO : { hp: 1 + D.PER_EXTRA.hp * (group - 1), hit: 1 + D.PER_EXTRA.hit * (group - 1) };
  const hp = Math.max(8, Math.round(H * (base.hp + base.hpPerExtra * (group - 1)) * (def.hp ?? 1) * solo.hp * ease));
  const hit = Math.max(2, H * base.hit * (def.dmg ?? 1) * solo.hit * ease);
  const range = power => [Math.max(1, Math.round(hit * power * 0.85)), Math.max(2, Math.round(hit * power * 1.15))];
  const dot = Math.max(1, Math.round(H * 0.02)); // veneno e sangramento acompanham o nível

  const custom = {};
  def.attacks.forEach((a, i) => {
    const id = `dg_${enemyId}_${i}`;
    const { power, applies, ...rest } = a;
    custom[id] = {
      ...rest, id, type: 'attack', energyCost: 0, damage: range(power),
      applies: applies?.map(e => (e.effect === 'envenenado' || e.effect === 'sangramento' ? { ...e, power: dot } : e)),
    };
  });
  if (def.summons) {
    const s = def.summons;
    const id = `dg_${enemyId}_reforco`;
    custom[id] = {
      id, name: s.name, type: 'bonus', energyCost: 0, cooldown: s.cooldown,
      summon: {
        count: Math.min(s.count, group), hp: Math.max(5, Math.round(H * s.hp * solo.hp)), damage: range(s.dmg), share: 0,
        label: s.label, emoji: '🗡️', icon: `../dungeons/${dungeon.id}/${s.icon}.png`,
        text: (owner, count, life) => `👥 ${owner.name} ${s.text}: ${count} reforço(s) com ${life} de vida cada.`,
      },
    };
  }

  const attrs = { destreza: Math.round(level * (def.speed ?? 0.5)) };
  return {
    id: `npc:${enemyId}:${index}`,
    name: suffix ? `${def.name} ${suffix}` : def.name,
    npc: true,
    avatarUrl: require('path').join(__dirname, '..', '..', 'assets', 'dungeons', dungeon.id, `${enemyId}.png`),
    abilities: Object.keys(custom),
    custom,
    stats: { level, attrs, maxHp: hp, maxMana: 0, maxEnergy: 0, speed: C.BASE_SPEED + attrs.destreza, lineage: null, grimoire: null, clovers: undefined },
  };
}

// Lista de ids -> criaturas, numerando as repetidas ("Morcego 1", "Morcego 2")
function buildEnemies(dungeon, ids, opts) {
  const total = ids.reduce((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});
  const seen = {};
  return ids.map((id, index) => {
    seen[id] = (seen[id] ?? 0) + 1;
    return buildEnemy(dungeon, id, { ...opts, index, suffix: total[id] > 1 ? String(seen[id]) : '' });
  });
}

// Os inimigos de uma luta. `type`: 'combate' (fight = um item de dungeon.fights), 'elite', 'mimico' ou 'boss' (enemyId)
function encounter(dungeon, type, { fight, enemyId, level, group }) {
  let ids;
  if (type === 'combate') {
    ids = Array.from({ length: normalCount(group) }, (_, i) => fight.enemies[i % fight.enemies.length]);
  } else if (type === 'mimico') {
    ids = ['mimico'];
  } else {
    // elite e chefe: em grupo, vêm acompanhados
    const helpers = shuffle(dungeon.fights.flatMap(f => f.enemies));
    ids = [enemyId, ...helpers.slice(0, Math.max(0, group - 1))];
  }
  return buildEnemies(dungeon, ids, { level, group });
}

// Chance de a fuga dar certo: `points` é a Destreza média do grupo
const fleeChance = (points, level, boss) => {
  const F = D.FLEE;
  const chance = Math.min(F.max, F.base + (F.max - F.base) * (points / (points + 3 * level)));
  return boss ? chance * F.boss : chance;
};

// Chance de um teste de atributo: sobe a cada ponto, rendendo cada vez menos
const testChance = (points, level) => Math.min(0.95, 0.35 + 0.6 * (points / (points + 3 * level)));

// O que um jogador tira de um baú: { idDoItem: quantidade }
function rollLoot(dungeon, kind) {
  const { rolls, table } = dungeon.loot[kind];
  const total = table.reduce((s, [, w]) => s + w, 0);
  const out = {};
  for (let i = 0; i < rolls; i++) {
    let roll = Math.random() * total;
    const [item, , min, max] = table.find(([, w]) => (roll -= w) < 0) ?? table[0];
    out[item] = (out[item] ?? 0) + rand(min, max);
  }
  return out;
}

const lootText = loot => Object.entries(loot)
  .map(([id, qty]) => { const item = getItem(id); return `${item.emoji} ${item.name} ×${qty} ${RARITIES[item.rarity].emoji}`; })
  .join(', ');

const levelShare = level => D.XP_LEVEL_SHARE.reduce((v, [from, share]) => (level >= from ? share : v), D.XP_LEVEL_SHARE[0][1]);

// Entrega as recompensas na ficha. `weight`: soma dos pesos das lutas vencidas; `bag`: itens dos baús;
// `fell`: caiu em alguma luta (leva só uma parte). Depois, chame save().
// Retorna { xp, from, to, items: { id: quantidade que entrou } }.
function giveRewards(profile, { weight, bag, fell }) {
  const share = fell ? D.FALLEN_SHARE : 1;
  const from = profile.level;
  const xp = from >= C.MAX_LEVEL ? 0 : Math.round(weight * levelShare(from) * xpToNext(from) * share);
  if (xp) addXp(profile, xp);
  const items = {};
  for (const [id, qty] of Object.entries(bag)) {
    const wanted = chanceRound(qty * share);
    if (!wanted) continue;
    const before = profile.inventory?.[id] ?? 0;
    const got = addItem(profile, id, wanted) - before;
    if (got > 0) items[id] = got;
  }
  return { xp, from, to: profile.level, items };
}

module.exports = {
  rand, pick, shuffle, today, usedToday, levelFor, doorsFor, buildEnemy, encounter, testChance, fleeChance, rollLoot, lootText, levelShare, giveRewards,
};
