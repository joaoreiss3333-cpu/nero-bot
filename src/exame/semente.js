// Regras da 4ª fase do exame: a Semente. Aqui só tem conta (nada de Discord), para dar para testar com um script.
//
// Cada candidato tem a própria semente e ROUNDS rodadas para fazê-la crescer com magia. Em cada rodada ele faz DUAS escolhas:
//   1) qual magia do grimório usar (ou só canalizar mana, sem magia);
//   2) quanta mana despejar (pouca, média ou muita).
// A terra de cada rodada pede uma dose (a mesma para todos, e o bot avisa): acertou a dose, cresce o máximo; dose errada cresce
// pouco e mana demais ainda queima a semente. Magias de vida (Criação, Cura, Reforço) rendem mais que magias de ataque, e o atributo
// da magia aumenta o crescimento. A mana da dose sai da mana máxima do candidato e volta um pouco a cada rodada.
// A nota é o tamanho final da planta. Os números são provisórios (balanceamento fica para a revisão geral).
const B = require('../combat/battle');
const { attributeBonus, powerOf } = require('../combat/clovers');

const ROUNDS = 6;
const GROWTH_MAX = 100; // crescimento total (a árvore florida)
const POINTS_MAX = 80; // pontos da fase quando a planta chega ao máximo
const BASE_GROWTH = 12; // crescimento de uma rodada com a dose certa e magia neutra
const DOSES = {
  1: { name: 'pouca', cost: 0.12 }, // fração da mana máxima gasta
  2: { name: 'média', cost: 0.25 },
  3: { name: 'muita', cost: 0.4 },
};
const FIT = { 0: 1, 1: 0.45, 2: 0.1 }; // quanto rende, pela distância entre a dose usada e a pedida
const BURN = 4; // se a dose passou da pedida em 2 níveis, a semente queima e perde isto
const REGEN = 0.2; // fração da mana máxima que volta a cada rodada
const AFFINITY = { magiaCriacao: 1.35, magiaCura: 1.2, magiaReforco: 1.1 }; // as outras magias valem 0.6; sem magia, 0.5
const OTHER_AFFINITY = 0.6, NO_MAGIC_AFFINITY = 0.5;
const POWER_CAP = 0.5; // o atributo e o trevo da magia somam, no máximo, isto ao crescimento

// Os estágios da planta, pelo crescimento mínimo de cada um
const STAGES = [
  { from: 0, name: 'Semente' },
  { from: 15, name: 'Germinando' },
  { from: 35, name: 'Broto' },
  { from: 55, name: 'Muda' },
  { from: 75, name: 'Arbusto' },
  { from: 95, name: 'Árvore florida' },
];
const stageOf = growth => STAGES.reduce((s, st, i) => (growth >= st.from ? i : s), 0); // 0 a 5

const THIRST = { 1: 'a terra está úmida e pede **pouca** mana', 2: 'a terra está firme e pede mana **média**', 3: 'a terra está seca e pede **muita** mana' };
const roll = rng => ({ dose: 1 + Math.floor(rng() * 3) }); // a dose pedida na rodada (igual para todos)

const isMagic = a => !!(a.magic || a.grimoire);
// As magias que o candidato pode usar para fazer a semente crescer (qualquer magia dele, menos reação e as que gastam vida)
function optionsFor(c) {
  return B.ownedIds(c.player).map(id => B.abilityOf(c.player, id)).filter(a => a && isMagic(a) && a.type !== 'reaction' && !a.hpCost)
    .map(a => ({ id: a.id, name: a.name, emoji: a.emoji, ability: a, affinity: affinityOf(a) }));
}
const affinityOf = a => AFFINITY[a.attribute] ?? OTHER_AFFINITY;

function newCandidate(user) {
  const player = B.newPlayer({ id: user.id, name: user.name, avatarUrl: user.avatarUrl }, 0);
  return { id: user.id, name: user.name, player, mana: player.maxMana, growth: 0, done: false };
}

const doseCost = (c, dose) => Math.max(1, Math.round(c.player.maxMana * DOSES[dose].cost));
// A maior dose (até `dose`) que ainda cabe na mana que sobrou (0 = nada)
function affordable(c, dose) {
  for (let d = dose; d >= 1; d--) if (doseCost(c, d) <= c.mana) return d;
  return 0;
}

// Uma rodada de UM candidato. `pick` = { magic: id | 'canalizar', dose: 1 a 3 } (pode faltar). Devolve as linhas do que aconteceu.
function playRound(c, round, pick) {
  const lines = [];
  const asked = pick?.dose ?? 0;
  const dose = asked ? affordable(c, asked) : 0;
  const o = pick?.magic && pick.magic !== 'canalizar' ? optionsFor(c).find(x => x.id === pick.magic) : null;
  if (!pick?.magic || !asked) lines.push('não escolheu direito e a semente ficou sem mana');
  else if (!dose) lines.push('ficou sem mana para despejar');
  else {
    c.mana -= doseCost(c, dose);
    if (dose < asked) lines.push(`só deu mana para dose ${DOSES[dose].name}`);
    const miss = Math.abs(dose - round.dose);
    const affinity = o ? o.affinity : NO_MAGIC_AFFINITY;
    const power = o ? Math.min(POWER_CAP, Math.max(0, attributeBonus(c.player, o.ability) / 100 + (powerOf(c.player, o.ability, 'damage') - 1))) : 0;
    let gain = Math.round(BASE_GROWTH * FIT[miss] * affinity * (1 + power));
    if (dose - round.dose >= 2) { gain = -BURN; lines.push('mana demais: a semente queimou!'); }
    const before = c.growth;
    c.growth = Math.max(0, Math.min(GROWTH_MAX, c.growth + gain));
    const label = o ? `${o.emoji ?? ''} **${o.name}**`.trim() : '**Só mana**';
    lines.push(`${label} (${DOSES[dose].name}): ${gain >= 0 ? `+**${c.growth - before}** de crescimento` : `**${c.growth - before}**`}${miss === 0 ? ' · dose certa!' : miss === 1 ? ' · dose quase certa' : ''}`);
    if (stageOf(c.growth) > stageOf(before)) lines.push(`virou **${STAGES[stageOf(c.growth)].name}**!`);
  }
  c.mana = Math.min(c.player.maxMana, c.mana + Math.round(c.player.maxMana * REGEN));
  if (c.growth >= GROWTH_MAX) c.done = true;
  return lines;
}

const pointsFor = c => Math.round((c.growth / GROWTH_MAX) * POINTS_MAX);

module.exports = {
  ROUNDS, GROWTH_MAX, POINTS_MAX, DOSES, STAGES, THIRST,
  roll, stageOf, optionsFor, newCandidate, doseCost, affordable, playRound, pointsFor,
};
