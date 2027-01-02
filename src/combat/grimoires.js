// Grimórios do servidor e suas raridades. Cada habilidade de um grimório declara `grimoire: '<id>'`
// em abilities.js, e quem possui o grimório (profile.grimoire) recebe essas habilidades no kit
// depois de comprá-las com pontos de habilidade (na árvore de habilidades do site).
const RARITIES = {
  comum: { name: 'Comum', chance: '55,7%' },
  raro: { name: 'Raro', chance: '27%' },
  epico: { name: 'Épico', chance: '14%' },
  lendario: { name: 'Lendário', chance: '3%' },
  mitico: { name: 'Mítico', chance: '0,3%' },
};

const slug = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const NAMES_BY_RARITY = {
  comum: ['Fogo', 'Água', 'Vento', 'Terra', 'Plantas', 'Gelo', 'Fumaça', 'Névoa', 'Corrente', 'Pedra'],
  raro: ['Relâmpago', 'Veneno', 'Areia', 'Cerejeira', 'Aço', 'Fios', 'Espelho', 'Algodão', 'Cinzas'],
  epico: ['Mercúrio', 'Roseira', 'Espaço', 'Sangue', 'Corte', 'Cópia', 'Fera'],
  lendario: ['Escuridão', 'Sonhos', 'Árvore do Mundo', 'Luz', 'Pintura'],
  mitico: ['Tempo', 'Estelar', ['Anti Magia', 'antimagia']],
};

// id -> { id, name, rarity }
const grimoires = {};
for (const [rarity, names] of Object.entries(NAMES_BY_RARITY)) {
  for (const entry of names) { // entry: o nome, ou [nome, id] quando o id não é o nome sem acento
    const [name, id = slug(entry)] = [].concat(entry);
    grimoires[id] = { id, name, rarity };
  }
}

// Grimórios evoluídos: não são sorteados nem aparecem na estante. Quem tem o grimório `from` e a linhagem `lineage` passa a ter o
// evoluído NO LUGAR dele (outra árvore, outra raridade); ao perder a linhagem, volta ao comum. Quem troca é o syncEvolution.
const EVOLUTIONS = [
  { id: 'fogo_vermillion', name: 'Fogo Vermillion', rarity: 'epico', from: 'fogo', lineage: 'vermillion', emoji: '🔥' },
  { id: 'agua_silva', name: 'Água Silva', rarity: 'epico', from: 'agua', lineage: 'silva', emoji: '🌊' },
];
for (const e of EVOLUTIONS) grimoires[e.id] = { id: e.id, name: e.name, rarity: e.rarity, evolvesFrom: e.from, lineage: e.lineage, emoji: e.emoji };

// O grimório de origem: 'fogo_vermillion' -> 'fogo'; os outros devolvem o próprio id
const baseOf = id => grimoires[id]?.evolvesFrom ?? id;

// O grimório que `ability` tem nas mãos de `holder` (ficha ou jogador da batalha). Só muda para as magias de espírito: a Salamandra é do
// Fogo, mas na mão de quem tem o Fogo evoluído as magias dela contam como do evoluído (raridade, trevo e linhagem).
const grimoireFor = (holder, ability) =>
  (ability?.spirit && holder?.grimoire && baseOf(holder.grimoire) === ability.grimoire ? holder.grimoire : ability?.grimoire);

// Deixa o grimório da ficha de acordo com a linhagem. Magias da outra árvore da família saem e os pontos gastos nelas voltam.
// Retorna null se nada mudou, ou { from, to, refund } (`from` e `to`: grimórios). Quem chama salva.
function syncEvolution(profile) {
  const from = grimoires[profile.grimoire];
  if (!from) return null;
  const base = baseOf(from.id);
  const family = [base, ...EVOLUTIONS.filter(e => e.from === base).map(e => e.id)];
  if (family.length === 1) return null;
  const to = grimoires[EVOLUTIONS.find(e => e.from === base && e.lineage === profile.lineage)?.id ?? base];
  const { getAbility } = require('./abilities'); // aqui dentro para não criar dependência circular no carregamento
  const { learnCost } = require('./characters');
  let refund = 0;
  for (const id of [...(profile.learned ?? [])]) {
    const a = getAbility(id);
    if (!a) continue;
    // a magia de espírito fica, a não ser que dependa de uma magia da árvore perdida (Vestido da Valquíria Sagrado)
    const tree = a.spirit ? getAbility(a.requiresLearned)?.grimoire : a.grimoire;
    if (!tree || tree === to.id || !family.includes(tree)) continue;
    for (let r = 1; r <= (profile.ranks?.[id] ?? 1); r++) refund += learnCost(a, r);
    profile.learned = profile.learned.filter(x => x !== id);
    delete profile.ranks?.[id];
  }
  if (from === to && !refund) return null;
  profile.grimoire = to.id;
  profile.skillPoints = (profile.skillPoints ?? 0) + refund;
  return { from, to, refund };
}

// A mudança em texto, para os comandos do Discord (null se o grimório não mudou)
function evolutionText(change) {
  if (!change || change.from === change.to) return null;
  const { from, to, refund } = change;
  const back = refund ? ` **${refund}** ponto(s) de habilidade voltaram.` : '';
  return to.evolvesFrom
    ? `${to.emoji} **O sangue despertou o grimório!** ${from.name} evoluiu para **${to.name}** (${RARITIES[to.rarity].name}), com uma árvore de magias própria.${back}`
    : `${from.emoji ?? '📖'} Sem o sangue que o alimentava, o grimório de ${from.name} voltou a ser o de **${to.name}** (${RARITIES[to.rarity].name}).${back}`;
}

// Grimórios que não saem na Cerimônia nem no spin: o de Anti Magia é do demônio Liebe (trevo de 5 folhas) e por enquanto só a staff dá (/grimorio)
const NOT_ROLLED = ['antimagia', ...EVOLUTIONS.map(e => e.id)];

const getGrimoire = id => grimoires[id];

// Foto do grimório: assets/grimoires/<id>.(png|jpg|jpeg|webp); sem arquivo, quem desenha usa uma capa padrão
const IMAGE_DIR = require('path').join(__dirname, '..', '..', 'assets', 'grimoires');
// (um grimório evoluído sem capa própria usa a do comum)
function grimoireImagePath(id) {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const file = require('path').join(IMAGE_DIR, `${id}.${ext}`);
    if (require('fs').existsSync(file)) return file;
  }
  return grimoires[id]?.evolvesFrom ? grimoireImagePath(grimoires[id].evolvesFrom) : null;
}

module.exports = { EVOLUTIONS, baseOf, grimoireFor, syncEvolution, evolutionText, NOT_ROLLED, grimoires, getGrimoire, grimoireImagePath, RARITIES };
