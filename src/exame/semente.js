// Regras da 4ª fase do exame: a Semente. Aqui só tem conta (nada de Discord), para dar para testar com um script.
//
// Cada candidato tem a própria semente (num canteiro só dele) e ROUNDS rodadas. Como na vassoura, em cada rodada ele faz DUAS escolhas:
//   1) PARA ONDE mandar a mana: raízes, caule ou folhas. A planta mostra um SINTOMA ("se dobra no meio", "copa pálida"...), nunca o nome da
//      parte: a pessoa liga o sintoma à parte (e a mana tem que ir justo nela);
//   2) QUANTA mana despejar (5 níveis, mais caros que na vassoura). O bot NÃO diz o nível certo nem os números: ele depende do TAMANHO da
//      planta (maior pede mais), da LUZ do canteiro (abafado pede mais, frio e fechado pede menos) e da TERRA (seca pede mais, encharcada
//      menos). Luz e terra só aparecem como sensações em frase, sorteadas para cada canteiro, a cada rodada.
// Não tem magia: só a mana do candidato (a mana máxima dele, sem bônus de atributo) e ela NÃO volta, então não dá para despejar muito em
// toda rodada. A nota é o tamanho final da planta. Os números são provisórios (balanceamento fica para a revisão geral).
const B = require('../combat/battle');

const ROUNDS = 6;
const GROWTH_MAX = 100; // crescimento total (a árvore florida)
const POINTS_MAX = 80; // pontos da fase quando a planta chega ao máximo
const GAIN = 14; // crescimento de uma rodada com a dose certa e a parte certa
const PERFECT_BONUS = 3; // as duas escolhas certas
const WRONG_PART = 0.35; // quanto rende a dose na parte errada
const FIT = { 0: 1, 1: 0.5, 2: 0.15 }; // quanto rende, pela distância entre a dose usada e a ideal (mais longe, nada)
const BURN = 4; // mana demais (2 níveis ou mais acima): a semente queima e perde isto
const IDLE_LOSS = 4; // rodada sem mana despejada: a planta murcha um pouco

// Os 5 níveis de mana: mais caros que na vassoura, para dar para acertar quase tudo mas não tudo com a mana que se tem
const POWERS = {
  1: { name: 'mana mínima', short: 'mínima', cost: 6 },
  2: { name: 'mana fraca', short: 'fraca', cost: 11 },
  3: { name: 'mana média', short: 'média', cost: 17 },
  4: { name: 'mana forte', short: 'forte', cost: 24 },
  5: { name: 'mana máxima', short: 'máxima', cost: 32 },
};
const costOf = power => POWERS[power].cost;
function affordable(power, mana) { // o maior nível (até `power`) que ainda cabe na mana que sobrou (0 = nada)
  for (let p = power; p >= 1; p--) if (costOf(p) <= mana) return p;
  return 0;
}

// O sinal de cada parte fraca é um SINTOMA (nunca o nome da parte), e a luz e a terra são sentidas, não medidas: a pessoa liga os pontos
const PARTS = {
  raiz: { name: 'Raízes', to: 'as raízes', cues: [['A planta tomba inteira, como se não estivesse presa à terra', 'Tombando'], ['A terra em volta da planta desmorona a cada sopro', 'Desmoronando']] },
  caule: { name: 'Caule', to: 'o caule', cues: [['A planta se dobra no meio, sem conseguir se erguer', 'Dobrada'], ['A planta balança toda mole, como se não tivesse corpo para se sustentar', 'Mole']] },
  folhas: { name: 'Folhas', to: 'as folhas', cues: [['A copa está pálida, sem nenhum brilho', 'Pálida'], ['Não há mais verde: as folhinhas estão secas e caídas', 'Sem verde']] },
};
const PART_IDS = Object.keys(PARTS);
// por nível: -1 pede menos mana, 0 normal, 1 pede mais
const LIGHTS = {
  '-1': ['O ar está frio e o céu, fechado', 'A luz mal chega ao canteiro'],
  0: ['O dia está morno e claro', 'A luz está comum, nem forte nem fraca'],
  1: ['O ar está abafado e o chão queima', 'A luz bate de cheio no canteiro'],
};
const SOILS = {
  '-1': ['a terra gruda e escorre água entre os dedos', 'ao pisar, a terra solta água'],
  0: ['a terra cede de leve ao toque', 'a terra está do jeito certo, nem molhada nem dura'],
  1: ['a terra esfarela e racha entre os dedos', 'a terra está dura como pedra'],
};
const pickOf = (list, rng) => list[Math.floor(rng() * list.length)];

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
const STAGE_BASE = [2, 2, 3, 3, 4, 4]; // a mana que a planta pede só pelo tamanho

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick3 = rng => Math.floor(rng() * 3) - 1; // -1, 0 ou 1

// A rodada do canteiro: a parte fraca, a luz e a terra. O nível ideal de mana sai da conta (e fica escondido do jogador).
function roll(rng = Math.random) {
  const part = PART_IDS[Math.floor(rng() * PART_IDS.length)];
  const [cue, tag] = PARTS[part].cues[Math.floor(rng() * PARTS[part].cues.length)];
  const light = pick3(rng), soil = pick3(rng);
  return { part, cue, tag, light, soil, lightText: pickOf(LIGHTS[light], rng), soilText: pickOf(SOILS[soil], rng) };
}
const idealOf = (c, r) => clamp(STAGE_BASE[stageOf(c.growth)] + r.light + r.soil, 1, 5);

function newCandidate(user) {
  const player = B.newPlayer({ id: user.id, name: user.name, avatarUrl: user.avatarUrl }, 0);
  return { id: user.id, name: user.name, player, mana: player.maxMana, growth: 0, round: null, done: false };
}

// Uma rodada de UM candidato (`c.round` = o que `roll` sorteou). `pick` = { part, power } (pode faltar). Devolve as linhas do que aconteceu.
function playRound(c, pick) {
  const r = c.round, lines = [], before = c.growth;
  const asked = pick?.power ?? 0;
  const power = asked ? affordable(asked, c.mana) : 0;
  const ideal = idealOf(c, r);
  let gain;
  if (!power) {
    gain = -IDLE_LOSS;
    lines.push(asked ? 'ficou sem mana e a planta murchou' : 'não despejou mana e a planta murchou');
  } else {
    c.mana -= costOf(power);
    if (power < asked) lines.push(`só deu mana para ${POWERS[power].short}`);
    const diff = power - ideal, miss = Math.abs(diff);
    const partOk = pick?.part === r.part;
    if (diff >= 2) { gain = -BURN; lines.push('mana demais: a semente queimou!'); }
    else {
      gain = Math.round(GAIN * (FIT[miss] ?? 0) * (partOk ? 1 : WRONG_PART));
      if (partOk && miss === 0) gain += PERFECT_BONUS;
      lines.push(partOk ? `mandou a mana para ${PARTS[r.part].to}: certo` : `errou a parte (a fraca eram ${PARTS[r.part].to})`);
      lines.push(miss === 0 ? 'dose certa!' : diff < 0 ? `mana de menos (a ideal era ${POWERS[ideal].short})` : `mana demais (a ideal era ${POWERS[ideal].short})`);
    }
  }
  c.growth = clamp(c.growth + gain, 0, GROWTH_MAX);
  const diff = c.growth - before;
  lines.push(diff >= 0 ? `+**${diff}** de crescimento` : `**${diff}** de crescimento`);
  if (stageOf(c.growth) > stageOf(before)) lines.push(`virou **${STAGES[stageOf(c.growth)].name}**!`);
  if (c.growth >= GROWTH_MAX) c.done = true;
  return lines;
}

const pointsFor = c => Math.round((c.growth / GROWTH_MAX) * POINTS_MAX);

module.exports = {
  ROUNDS, GROWTH_MAX, POINTS_MAX, POWERS, PARTS, PART_IDS, LIGHTS, SOILS, STAGES,
  stageOf, roll, idealOf, costOf, affordable, newCandidate, playRound, pointsFor,
};
