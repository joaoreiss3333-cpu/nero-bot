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
  const from = profile.level;
  profile.xp += amount;
  while (profile.level < C.MAX_LEVEL && profile.xp >= xpToNext(profile.level)) {
    profile.xp -= xpToNext(profile.level);
    profile.level += 1;
    profile.points += C.POINTS_PER_LEVEL;
    profile.magicPoints = (profile.magicPoints ?? 0) + C.MAGIC_POINTS_PER_LEVEL;
  }
  if (profile.level >= C.MAX_LEVEL) profile.xp = 0;
  const gainedSkillPoints = skillPointsForLevel(profile.level) - skillPointsForLevel(from);
  profile.skillPoints = (profile.skillPoints ?? 0) + gainedSkillPoints;
  return { from, to: profile.level, gainedPoints: (profile.level - from) * C.POINTS_PER_LEVEL,
    gainedMagicPoints: (profile.level - from) * C.MAGIC_POINTS_PER_LEVEL, gainedSkillPoints };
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
  BALANCE, ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES, isMagicAttr, pointsForLevel, magicPointsForLevel, newProfile, xpToNext, addXp, maxHp, maxMana, maxEnergy, speed, capFor, roomFor, skillPointsForLevel,
};
