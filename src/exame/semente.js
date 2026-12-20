// Regras da 4ª fase do exame: a Semente. Aqui só tem conta (nada de Discord), para dar para testar com um script.
//
// Cada candidato tem a própria semente e ROUNDS rodadas. A cada rodada a SUA planta tem um PROBLEMA diferente (lagartas, fungo,
// seca, tempestade...), sorteado só para ela. O candidato olha o problema e escolhe UMA magia do próprio grimório para resolvê-lo:
//   - a magia certa para o problema resolve e a planta cresce o máximo (mais forte o atributo, mais cresce);
//   - uma magia parecida ajuda só um pouco;
//   - a errada não adianta nada e ainda atrapalha a planta;
//   - dá para só canalizar mana (sem magia, de graça), mas rende pouco.
// O bot NÃO diz qual magia usar: o problema é descrito em história e a pessoa liga com o tipo da magia. Gastar a magia custa a mana
// dela (a mana volta um pouco a cada rodada), então um grimório variado e mana bem gasta valem mais. Acertar em sequência dá bônus.
// Para ninguém ficar sem chance, a maioria dos problemas de cada pessoa é sorteada entre os que o grimório DELA sabe resolver.
// A nota é o tamanho final da planta. Os números são provisórios (balanceamento fica para a revisão geral).
const B = require('../combat/battle');
const { attributeBonus, powerOf } = require('../combat/clovers');

const ROUNDS = 6;
const GROWTH_MAX = 100; // crescimento total (a árvore florida)
const POINTS_MAX = 80; // pontos da fase quando a planta chega ao máximo
const GAIN = { main: 18, partial: 9, channel: 5 }; // crescimento de uma rodada: magia certa, parecida ou só canalizar
const WRONG_LOSS = 5; // a magia errada (ou a rodada sem escolha, se o problema pegar a planta) tira isto
const IDLE_LOSS = 4;
const STREAK_BONUS = 0.1, STREAK_MAX = 3; // cada acerto seguido soma isto (no máximo 3 vezes)
const POWER_CAP = 0.5; // o atributo e o trevo da magia somam, no máximo, isto ao crescimento
const REGEN = 0.2; // fração da mana máxima que volta a cada rodada
const SOLVABLE_CHANCE = 0.6; // chance de o problema ser um que o grimório da pessoa resolve (se resolver algum)

const ATTR_NAME = {
  magiaAtaque: 'Ataque', magiaRestricao: 'Restrição', magiaMaldicao: 'Maldição', magiaCriacao: 'Criação',
  magiaReforco: 'Reforço', magiaCura: 'Cura', magiaDefesa: 'Defesa',
};

// `main`: atributos que resolvem; `partial`: ajudam só um pouco
const PROBLEMS = {
  praga: { name: 'Lagartas famintas', story: 'Lagartas enormes estão devorando as folhas!', main: ['magiaAtaque'], partial: ['magiaMaldicao'] },
  fungo: { name: 'Fungo na raiz', story: 'Um mofo escuro apodrece a raiz e se espalha devagar...', main: ['magiaMaldicao'], partial: ['magiaAtaque'] },
  mato: { name: 'Mato invasor', story: 'Trepadeiras daninhas se enroscam na planta e a sufocam!', main: ['magiaRestricao'], partial: ['magiaAtaque'] },
  seca: { name: 'Seca', story: 'A terra rachou de seca e as folhas murcham a olhos vistos.', main: ['magiaCura'], partial: ['magiaCriacao'] },
  esteril: { name: 'Terra estéril', story: 'Não há vida nenhuma nesta terra: nada brota sozinho.', main: ['magiaCriacao'], partial: ['magiaCura'] },
  fraca: { name: 'Caule frágil', story: 'O caule está fino e mole, sem força para se erguer.', main: ['magiaReforco'], partial: ['magiaDefesa'] },
  temporal: { name: 'Temporal', story: 'Um vento furioso vem aí e vai arrancar a planta do chão!', main: ['magiaDefesa'], partial: ['magiaReforco'] },
};
const PROBLEM_IDS = Object.keys(PROBLEMS);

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

const isMagic = a => !!(a.magic || a.grimoire);
// As magias que o candidato pode usar (qualquer uma, menos reação e as que gastam vida) e que cabem na mana de agora
function optionsFor(c) {
  return B.ownedIds(c.player).map(id => B.abilityOf(c.player, id)).filter(a => a && isMagic(a) && a.type !== 'reaction' && !a.hpCost)
    .map(a => ({ id: a.id, name: a.name, emoji: a.emoji, ability: a, cost: B.abilityCost(c.player, a), attr: a.attribute, affordable: c.mana >= B.abilityCost(c.player, a) }));
}

// Como a magia (do atributo `attr`) se sai contra o problema: 'main', 'partial' ou 'wrong'
const fitOf = (problem, attr) => (PROBLEMS[problem].main.includes(attr) ? 'main' : PROBLEMS[problem].partial.includes(attr) ? 'partial' : 'wrong');

// O problema da próxima rodada da planta de `c` (nunca o mesmo duas vezes seguidas)
function pickProblem(c, rng = Math.random) {
  const mine = new Set(B.ownedIds(c.player).map(id => B.abilityOf(c.player, id)).filter(a => a && isMagic(a) && a.type !== 'reaction' && !a.hpCost).map(a => a.attribute));
  const solvable = PROBLEM_IDS.filter(p => PROBLEMS[p].main.some(a => mine.has(a)));
  const pool = (solvable.length && rng() < SOLVABLE_CHANCE ? solvable : PROBLEM_IDS).filter(p => p !== c.problem);
  return pool[Math.floor(rng() * pool.length)];
}

function newCandidate(user) {
  const player = B.newPlayer({ id: user.id, name: user.name, avatarUrl: user.avatarUrl }, 0);
  return { id: user.id, name: user.name, player, mana: player.maxMana, growth: 0, streak: 0, problem: null, done: false };
}

// Uma rodada de UM candidato. `choice`: id de uma magia, 'canalizar' ou nada. Devolve as linhas do que aconteceu.
function playRound(c, choice) {
  const lines = [], before = c.growth;
  const o = choice && choice !== 'canalizar' ? optionsFor(c).find(x => x.id === choice) : null;
  let gain = 0;
  if (o && o.affordable) {
    c.mana -= o.cost;
    const fit = fitOf(c.problem, o.attr);
    const label = `${o.emoji ?? ''} **${o.name}** (${ATTR_NAME[o.attr] ?? 'sem atributo'})`.trim();
    if (fit === 'wrong') { gain = -WRONG_LOSS; c.streak = 0; lines.push(`${label}: não adiantou nada contra **${PROBLEMS[c.problem].name.toLowerCase()}** e ainda atrapalhou`); }
    else {
      const power = Math.min(POWER_CAP, Math.max(0, attributeBonus(c.player, o.ability) / 100 + (powerOf(c.player, o.ability, 'damage') - 1)));
      const streak = fit === 'main' ? 1 + STREAK_BONUS * Math.min(c.streak, STREAK_MAX) : 1;
      gain = Math.round(GAIN[fit] * (1 + power) * streak);
      c.streak = fit === 'main' ? c.streak + 1 : 0;
      lines.push(`${label}: ${fit === 'main' ? `resolveu **${PROBLEMS[c.problem].name.toLowerCase()}**!${c.streak > 1 ? ` (acertos seguidos: ${c.streak})` : ''}` : 'ajudou só um pouco'}`);
    }
  } else if (choice === 'canalizar') {
    gain = GAIN.channel; c.streak = 0;
    lines.push('só canalizou mana na planta (sem magia, o problema continua e rende pouco)');
  } else {
    gain = -IDLE_LOSS; c.streak = 0;
    lines.push(choice ? 'não deu mana para a magia escolhida e o problema pegou a planta' : 'não fez nada e o problema pegou a planta');
  }
  c.growth = Math.max(0, Math.min(GROWTH_MAX, c.growth + gain));
  const diff = c.growth - before;
  lines.push(diff >= 0 ? `+**${diff}** de crescimento` : `**${diff}** de crescimento`);
  if (stageOf(c.growth) > stageOf(before)) lines.push(`virou **${STAGES[stageOf(c.growth)].name}**!`);
  c.mana = Math.min(c.player.maxMana, c.mana + Math.round(c.player.maxMana * REGEN));
  if (c.growth >= GROWTH_MAX) c.done = true;
  return lines;
}

const pointsFor = c => Math.round((c.growth / GROWTH_MAX) * POINTS_MAX);

module.exports = {
  ROUNDS, GROWTH_MAX, POINTS_MAX, GAIN, PROBLEMS, ATTR_NAME, STAGES,
  stageOf, optionsFor, pickProblem, fitOf, newCandidate, playRound, pointsFor,
};
