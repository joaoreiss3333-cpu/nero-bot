// Fórmulas de progressão: XP, nível, vida/mana/energia e atributos. Tudo vem de config.js.
const C = require('./config');

// Atributos físicos (perfil do personagem) e mágicos (perfil do grimório). Cada grupo tem o próprio saldo de pontos.
const PHYSICAL_ATTRIBUTES = {
  forca: 'Força',
  destreza: 'Destreza',
  resistencia: 'Resistência',
  inteligencia: 'Inteligência',
  armasBrancas: 'Armas Brancas',
};
const MAGIC_ATTRIBUTES = {
  magiaAtaque: 'Magia de Ataque',
  magiaDefesa: 'Magia de Defesa',
  magiaCriacao: 'Magia de Criação',
  magiaCura: 'Magia de Cura',
  magiaReforco: 'Magia de Reforço',
  magiaRestricao: 'Magia de Restrição',
  magiaMaldicao: 'Magia de Maldição',
  magiaArmadilha: 'Magia de Armadilha', // armadilhas escondidas (Grimório das Cinzas, src/combat/armadilhas.js)
};
const ATTRIBUTES = { ...PHYSICAL_ATTRIBUTES, ...MAGIC_ATTRIBUTES };
const isMagicAttr = attr => attr in MAGIC_ATTRIBUTES;

// Total de pontos de atributo (físicos e mágicos) que o nível dá desde o nível 1
const pointsForLevel = level => C.STARTING_POINTS + (level - 1) * C.POINTS_PER_LEVEL;
const magicPointsForLevel = level => C.MAGIC_STARTING_POINTS + (level - 1) * C.MAGIC_POINTS_PER_LEVEL;

// ---- Anti Magia: sem atributos mágicos, com pontos físicos a mais (config.ANTIMAGIA_MAGIC_PER_PHYSICAL) ----
const isAntiMagic = holder => holder?.grimoire === 'antimagia';
const antiMagicBonus = level => Math.floor(magicPointsForLevel(level) / C.ANTIMAGIA_MAGIC_PER_PHYSICAL);

// Deixa a ficha de acordo com o grimório. Ao ganhar a Anti Magia, os atributos mágicos ficam guardados em `profile.antimagia`
// e entram os pontos físicos extras; ao perdê-la, tudo volta (com os pontos mágicos dos níveis ganhos nesse tempo).
// Pode rodar quantas vezes for: só muda o que falta. Retorna true se mudou algo; quem chama salva.
function syncAntiMagic(profile) {
  const magicKeys = Object.keys(MAGIC_ATTRIBUTES);
  const kept = profile.antimagia;
  if (isAntiMagic(profile)) {
    const state = kept ?? (profile.antimagia = {
      level: profile.level,
      points: profile.magicPoints ?? 0,
      attrs: Object.fromEntries(magicKeys.map(k => [k, profile.attrs[k] ?? 0])),
      bonus: 0, // pontos físicos extras já entregues
    });
    const gain = antiMagicBonus(profile.level) - state.bonus;
    const dirty = !kept || gain !== 0 || profile.magicPoints !== 0 || magicKeys.some(k => profile.attrs[k]);
    profile.points = (profile.points ?? 0) + gain;
    state.bonus += gain;
    profile.magicPoints = 0;
    for (const k of magicKeys) profile.attrs[k] = 0;
    return dirty;
  }
  if (!kept) return false;
  Object.assign(profile.attrs, kept.attrs);
  profile.magicPoints = kept.points + magicPointsForLevel(profile.level) - magicPointsForLevel(kept.level);
  // Os pontos extras saem do saldo. Se já foram gastos, os físicos voltam todos ao saldo para a pessoa distribuir de novo.
  if (profile.points < kept.bonus) {
    for (const k of Object.keys(PHYSICAL_ATTRIBUTES)) {
      profile.points += profile.attrs[k] ?? 0;
      profile.attrs[k] = 0;
    }
  }
  profile.points = Math.max(0, profile.points - kept.bonus);
  delete profile.antimagia;
  return true;
}

// Versão do balanceamento da ficha: as antigas (sem a marca) passam uma vez por rebalance() em profiles.js
const BALANCE = 1;

const newProfile = () => ({
  balance: BALANCE,
  level: 1,
  xp: 0, // XP acumulado dentro do nível atual
  points: C.STARTING_POINTS, // pontos dos atributos físicos
  magicPoints: C.MAGIC_STARTING_POINTS, // pontos dos atributos mágicos (só gastos depois de ter grimório)
  skillPoints: C.SKILL_POINTS_START, // pontos de habilidade para comprar magias (árvore do site)
  learned: [], // ids das magias de grimório já aprendidas (árvore do site)
  inventory: {}, // id do item -> quantidade (src/combat/items.js)
  attrs: Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, 0])),
});

// Total de pontos de habilidade que o nível dá (desde o nível 1)
const skillPointsForLevel = level => C.SKILL_POINTS_START + Math.floor((level - 1) / C.SKILL_POINTS_EVERY);

// XP necessário para sair do nível `level` para o próximo
const xpToNext = level => Math.round((C.XP_BASE * level ** C.XP_EXPONENT) / 10) * 10;

// Soma XP e sobe de nível quantas vezes for preciso. Retorna os níveis ganhos e os pontos (de atributo e de habilidade) recebidos.
function addXp(profile, amount) {
  syncAntiMagic(profile);
  const from = profile.level;
  const bonusBefore = profile.antimagia?.bonus ?? 0;
  profile.xp += amount;
  while (profile.level < C.MAX_LEVEL && profile.xp >= xpToNext(profile.level)) {
    profile.xp -= xpToNext(profile.level);
    profile.level += 1;
    profile.points += C.POINTS_PER_LEVEL;
    if (!isAntiMagic(profile)) profile.magicPoints = (profile.magicPoints ?? 0) + C.MAGIC_POINTS_PER_LEVEL;
  }
  if (profile.level >= C.MAX_LEVEL) profile.xp = 0;
  syncAntiMagic(profile); // Anti Magia: entrega os pontos físicos extras dos níveis novos
  const gainedSkillPoints = skillPointsForLevel(profile.level) - skillPointsForLevel(from);
  profile.skillPoints = (profile.skillPoints ?? 0) + gainedSkillPoints;
  return { from, to: profile.level, gainedPoints: (profile.level - from) * C.POINTS_PER_LEVEL + (profile.antimagia?.bonus ?? 0) - bonusBefore,
    gainedMagicPoints: isAntiMagic(profile) ? 0 : (profile.level - from) * C.MAGIC_POINTS_PER_LEVEL, gainedSkillPoints };
}

// Valor do degrau em que o nível se encaixa
const fromSteps = (steps, level) => steps.reduce((v, [from, value]) => (level >= from ? value : v), steps[0][1]);

const maxHp = level => C.HP_BASE + C.HP_PER_LEVEL * (level - 1);
const maxMana = level => fromSteps(C.MANA_STEPS, level);
const maxEnergy = level => fromSteps(C.ENERGY_STEPS, level);
const speed = profile => C.BASE_SPEED + profile.attrs.destreza;

// Teto de cada atributo no nível: nível + 5, até o máximo do jogo
const capFor = level => Math.min(C.ATTRIBUTE_CAP, level + C.ATTRIBUTE_CAP_OVER_LEVEL);
// Pontos que ainda dá para colocar nesse atributo
const roomFor = (profile, attr) => Math.max(0, capFor(profile.level) - profile.attrs[attr]);


module.exports = {
  BALANCE, ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES, isMagicAttr, isAntiMagic, antiMagicBonus, syncAntiMagic, pointsForLevel, magicPointsForLevel, newProfile, xpToNext, addXp, maxHp, maxMana, maxEnergy, speed, capFor, roomFor, skillPointsForLevel,
};
