// Habilidades que cada personagem possui (ids de abilities.js) e as estatísticas que vêm da ficha.
// Por enquanto todo mundo usa o kit padrão. Para dar habilidades diferentes a um jogador,
// adicione o ID do usuário do Discord em `kits`.
const { getAbility, abilities } = require('./abilities');
const { baseOf, getGrimoire } = require('./grimoires');
const C = require('./config');
const { getProfile } = require('./profiles');
const { maxHp, maxMana, maxEnergy, speed, ATTRIBUTES } = require('./progression');
const { cloversOf } = require('./clovers');
const { effectiveAttrs, perksOf } = require('./lineages');
const { hungerMultipliers } = require('./hunger');

const { segundoDe, magiasDe } = require('./segundoGrimorio');
const { gearOf } = require('./equipment');
const DEFAULT_KIT = ['soco', 'chute', 'esquiva', 'bloqueio'];

const kits = {
  // '123456789012345678': ['soco', 'esquiva'],
};

// Magias do grimório do jogador (a árvore dele), na ordem do catálogo
const grimoireTree = profile =>
  profile.grimoire ? Object.values(abilities).filter(a => (a.spirit ? a.spirit === profile.spirit && a.grimoire === baseOf(profile.grimoire) : a.grimoire === profile.grimoire)) : [];

// Magias do espírito do jogador (a aba do espírito na árvore do grimório)
const spiritTree = profile =>
  profile.spirit ? Object.values(abilities).filter(a => a.spirit === profile.spirit && a.grimoire === baseOf(profile.grimoire)) : [];

// Magias do poder demoníaco do jogador (a aba do demônio na árvore do site): Lúcifero e Megicula; a Liebe vira o próprio grimório
const demonTree = profile =>
  profile.demon ? Object.values(abilities).filter(a => a.demon === profile.demon) : [];

// Magias do segundo grimório do jogador (a aba da Comida, de quem tem Algodão e sangue Anão)
const segundoTree = profile => { const s = segundoDe(profile); return s ? magiasDe(s.id) : []; };

const rankOf = (profile, id) => (profile.learned.includes(id) ? profile.ranks[id] ?? 1 : 0);

// Próximo passo do jogador nessa magia: aprender (rank 1) ou subir de rank. Retorna { rank, spec } ou null se já está no máximo.
// `spec` tem os requisitos desse passo (minLevel e, no rank 1, after).
function nextStep(profile, ability) {
  const rank = rankOf(profile, ability.id) + 1;
  if (rank === 1) return { rank, spec: ability };
  const spec = ability.ranks?.[rank - 2];
  return spec ? { rank, spec } : null;
}

// As magias anteriores: `after` é uma só (id) ou uma lista, quando dois galhos se juntam (todas são exigidas)
const parentsOf = ability => [ability.after ?? []].flat();
// Profundidade da magia na árvore: 0 na raiz, +1 a cada `after`
const depthOf = ability => (ability.after ? 1 + Math.max(...parentsOf(ability).map(id => depthOf(getAbility(id)))) : 0);

// Custo em pontos de habilidade do rank `rank` da magia. Quanto mais fundo na árvore, mais caro: raiz = 1, cada
// nível abaixo +1, até LEARN_COST_MAX. Cada rank acima do 1 custa o preço base + (rank - 1). `cost` na magia (ou no rank) sobrescreve.
function learnCost(ability, rank = 1) {
  const base = ability.cost ?? Math.min(C.LEARN_COST_MAX, depthOf(ability) + 1);
  if (rank === 1) return base;
  return ability.ranks?.[rank - 2]?.cost ?? base + rank - 1;
}

// Pontos de habilidade gastos em tudo que o jogador já comprou (usado para converter fichas antigas)
const spentSkillPoints = profile => profile.learned.reduce((sum, id) => {
  const ability = getAbility(id);
  if (!ability) return sum;
  for (let r = 1; r <= (profile.ranks[id] ?? 1); r++) sum += learnCost(ability, r);
  return sum;
}, 0);

// Atributos exigidos para comprar o rank `rank` da magia: { atributo: pontos }. Regra em config.ATTRIBUTE_REQUIREMENTS;
// `requires` na magia (rank 1) ou no rank sobrescreve. Magias sem atributo (as esquivas mágicas) usam `requiresAttribute`:
// ele só vale para o requisito (as esquivas pedem Destreza). Sem nenhum dos dois (Magia de Cópia), só o nível conta.
function attributeRequirements(ability, rank = 1) {
  const spec = rank === 1 ? ability : ability.ranks?.[rank - 2];
  if (spec?.requires) return { ...spec.requires };
  const attr = ability.attribute ?? ability.requiresAttribute;
  if (!ability.grimoire || !attr) return {};
  const R = C.ATTRIBUTE_REQUIREMENTS;
  const round = n => Math.max(R.min, Math.round(n / R.roundTo) * R.roundTo);
  const level = spec?.minLevel ?? ability.minLevel ?? 1;
  return { [attr]: round(level * R.perLevel) };
}

// Atributos que faltam para `profile` cumprir `req`: [{ attr, need, have }]
const missingAttributes = (profile, req) => Object.entries(req)
  .map(([attr, need]) => ({ attr, need, have: effectiveAttrs(profile)[attr] ?? 0 })) // os pontos da linhagem também contam
  .filter(m => m.have < m.need);


// Por que o jogador ainda não pode aprender/evoluir a magia (texto), ou null se pode
function learnBlocker(profile, ability) {
  if (ability.demon) { if (ability.demon !== profile.demon) return 'você ainda não tem o poder demoníaco dela'; }
  else if (ability.segundo) { if (ability.segundo !== segundoDe(profile)?.id) return 'você ainda não despertou a magia dela'; }
  else if (ability.grimoire !== (ability.spirit ? baseOf(profile.grimoire) : profile.grimoire)) return 'não pertence ao seu grimório';
  if (ability.spirit && ability.spirit !== profile.spirit) return 'você ainda não tem o espírito dela';
  // Femcantações da Megicula: dependem de corpos sacrificados no RP (a staff registra com /sacrificio, em `profile.sacrifices`)
  if (ability.requiresSacrifice && (profile.sacrifices ?? 0) < ability.requiresSacrifice) return `precisa de ${ability.requiresSacrifice} corpo(s) sacrificado(s) no RP (a staff registra com /sacrificio)`;
  // magia de outra árvore que precisa estar aprendida antes (ex: o Vestido da Valquíria Sagrado pede o Vestido da Valquíria comum)
  if (ability.requiresLearned && !profile.learned.includes(ability.requiresLearned)) {
    const need = getAbility(ability.requiresLearned), home = getGrimoire(need.grimoire);
    return `aprenda antes **${need.name}**, ${home.id === profile.grimoire ? 'do seu grimório' : `do Grimório ${home.name}`}`;
  }
  const step = nextStep(profile, ability);
  if (!step) return 'ela já está no rank máximo';
  const { spec, rank } = step;
  const before = rank === 1 ? parentsOf(ability).filter(id => !profile.learned.includes(id)) : [];
  if (before.length) return `aprenda antes ${before.map(id => `**${getAbility(id).name}**`).join(' e ')}`;
  if (spec.minLevel && profile.level < spec.minLevel) return `precisa do nível ${spec.minLevel} (você está no ${profile.level})`;
  const missing = missingAttributes(profile, attributeRequirements(ability, rank));
  if (missing.length) {
    return `precisa de ${missing.map(m => `**${m.need} de ${ATTRIBUTES[m.attr]}**`).join(' e ')} (você tem ${missing.map(m => m.have).join(' e ')})`;
  }
  const cost = learnCost(ability, rank);
  if ((profile.skillPoints ?? 0) < cost) return `custa ${cost} ponto(s) de habilidade e você tem ${profile.skillPoints ?? 0}`;
  return null;
}

// Compra o próximo passo da magia (aprender ou subir de rank), gastando os pontos. Usado pela árvore de habilidades do site.
// Retorna { error } se não puder, ou { rank, cost } da compra feita. Quem chama precisa salvar a ficha (save()).
function learn(profile, ability) {
  const blocker = learnBlocker(profile, ability);
  if (blocker) return { error: blocker };
  const { rank } = nextStep(profile, ability);
  const cost = learnCost(ability, rank);
  profile.skillPoints -= cost;
  if (rank === 1) profile.learned.push(ability.id);
  profile.ranks[ability.id] = rank;
  return { rank, cost };
}

// Habilidades do kit: o kit base + as magias aprendidas do grimório
const getKit = userId => {
  const profile = getProfile(userId);
  // Kit base + magias do grimório que o jogador já aprendeu
  const grimoire = grimoireTree(profile).filter(a => profile.learned.includes(a.id) && a.type !== 'passive').map(a => a.id); // as passivas (estágios do espírito) não são golpes
  const demon = demonTree(profile).filter(a => profile.learned.includes(a.id) && a.type !== 'passive').map(a => a.id); // magias do poder demoníaco
  const segundo = segundoTree(profile).filter(a => profile.learned.includes(a.id)).map(a => a.id);
  return [...(kits[userId] ?? DEFAULT_KIT), ...grimoire, ...segundo, ...demon].filter(id => getAbility(id));
};

// Tudo que a batalha precisa saber do personagem, calculado a partir da ficha
function getCombatStats(userId) {
  const profile = getProfile(userId);
  const gear = gearOf(profile);
  const fed = hungerMultipliers(profile); // com fome, os máximos da batalha caem (hunger.js)
  return {
    gear: gear.bonus,
    itemAbilities: gear.abilities,
    level: profile.level,
    attrs: effectiveAttrs(profile),
    maxHp: Math.round(maxHp(profile.level) * fed.hp * (1 + (perksOf(profile).hpMax ?? 0) + (gear.bonus.maxHpPct ?? 0))),
    maxMana: Math.round(maxMana(profile.level) * (1 + (perksOf(profile).manaMax ?? 0) + (gear.bonus.maxManaPct ?? 0)) * fed.mana),
    lineage: profile.lineage ?? null,
    trait: profile.trait ?? null,
    maxEnergy: Math.round(maxEnergy(profile.level) * (1 + (perksOf(profile).energyMax ?? 0)) * fed.energy),
    speed: speed({ attrs: effectiveAttrs(profile) }),
    grimoire: profile.grimoire ?? null,
    spirit: profile.spirit ?? null, // espírito elemental (spirits.js)
    demon: profile.demon ?? null, // poder demoníaco (demons.js): as folhas do trevo também fortalecem as magias dele
    spiritStage: profile.spirit ? require('./spirits').stageOf(profile) : 0, // estágio de crescimento (Salamandra)
    clovers: cloversOf(profile),
  };
}

// Ranks das magias do jogador (id -> rank), usado na batalha para montar cada habilidade no rank certo
const getRanks = userId => {
  const profile = getProfile(userId);
  return Object.fromEntries(profile.learned.map(id => [id, rankOf(profile, id)]));
};

module.exports = {
  getKit, getCombatStats, getRanks, grimoireTree, spiritTree, demonTree, segundoTree, learnBlocker, nextStep, rankOf, learnCost, spentSkillPoints, learn, attributeRequirements,
};
