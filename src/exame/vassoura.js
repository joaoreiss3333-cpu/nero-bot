// Exame de Admissão dos Cavaleiros Mágicos, 1ª fase: a vassoura.
// Cada rodada tem uma rajada de vento. O candidato faz DUAS escolhas ao mesmo tempo:
//   1) inclinar a vassoura (esquerda, firme ou direita) CONTRA o vento. Às vezes o vento VIRA no meio da rajada: vale a direção final;
//   2) quanta mana despejar (5 níveis). O ideal depende da força do vento, do AR da rodada (às vezes pesado ou leve, e nem
//      avisa quando não é normal) e do JEITO DA VASSOURA de cada candidato (pesada pede mais, leve pede menos; ninguém sabe de início:
//      só dá para descobrir olhando como ela reage nas rodadas).
// A mana vem do poder mágico do candidato (a mana máxima do nível dele, nova a cada exame, e rende mais com o poder mágico total:
// a soma de todos os atributos mágicos dele) e
// NÃO dá para gastar muita em toda rodada: é preciso economizar. Cada rodada rende pontos e mexe na altitude; a soma é a nota.
// Nenhum número aqui é definitivo.
const ROUNDS = 8;
const ROUND_MS = 20_000;
const START_ALTITUDE = 60;
const FALL_ALTITUDE = 35; // depois de cair, o examinador segura e põe o candidato aqui
const FALL_PENALTY = 15;
const TURN_CHANCE = 0.3; // chance de o vento virar no meio da rajada
const CUE_CHANCE = 1; // o bot sempre avisa quando o ar está pesado ou leve (o que sobra de incerteza é só o jeito da vassoura)

const LEANS = { e: { name: 'esquerda', emoji: '⬅️' }, f: { name: 'firme', emoji: '⏺️' }, d: { name: 'direita', emoji: '➡️' } };
const POWERS = {
  1: { name: 'mana mínima', short: 'mínima', cost: 5 },
  2: { name: 'mana fraca', short: 'fraca', cost: 9 },
  3: { name: 'mana média', short: 'média', cost: 14 },
  4: { name: 'mana forte', short: 'forte', cost: 20 },
  5: { name: 'mana máxima', short: 'máxima', cost: 27 },
};
const STRENGTHS = { 1: 'uma brisa', 2: 'um vento fraco', 3: 'uma rajada', 4: 'um vento forte', 5: 'um vendaval' };
const OPPOSITE = { esquerda: 'direita', direita: 'esquerda' };
const IDEAL_LEAN = { esquerda: 'e', direita: 'd', calmo: 'f' };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pickOffset = rng => { const r = rng(); return r < 0.25 ? -1 : r < 0.75 ? 0 : 1; };

// O jeito de cada vassoura: -1 leve, 0 normal, 1 pesada
const rollTemper = rng => pickOffset(rng);

// Uma rodada: o vento (direção, força, se vira no meio) e o ar (-1 leve, 0 normal, 1 pesado)
function roll(rng) {
  const r = rng();
  const start = r < 0.2 ? 'calmo' : r < 0.6 ? 'esquerda' : 'direita';
  const strength = start === 'calmo' ? 1 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 5);
  const turns = start !== 'calmo' && rng() < TURN_CHANCE;
  const air = pickOffset(rng);
  return { start, wind: turns ? OPPOSITE[start] : start, turns, strength, air, cue: air !== 0 && rng() < CUE_CHANCE };
}

// A mana ideal da rodada para todo mundo, e para uma vassoura de certo jeito
const baseIdeal = round => clamp(round.strength + round.air, 1, 5);
const idealFor = (round, temper = 0) => clamp(baseIdeal(round) + temper, 1, 5);

// Quanto a mana custa para quem tem esse tanto de poder mágico (soma dos atributos mágicos; cresce a cada ponto)
const costOf = (power, magic = 0) => Math.max(1, Math.round(POWERS[power].cost / (1 + magic / 600)));

// O maior nível de mana que ainda cabe no que sobrou (0 = nada)
function affordable(power, mana, magic) {
  for (let p = power; p >= 1; p--) if (costOf(p, magic) <= mana) return p;
  return 0;
}

// Pontos e altitude de UMA rodada. `pick` = { lean, power } (pode faltar), `state` = { mana, altitude, magic, temper }
function scoreRound(round, pick, state) {
  const lean = pick?.lean ?? null;
  const asked = pick?.power ?? 0;
  const power = asked ? affordable(asked, state.mana, state.magic) : 0;
  const spent = power ? costOf(power, state.magic) : 0;
  const leanOk = lean === IDEAL_LEAN[round.wind];
  const diff = power - idealFor(round, state.temper); // negativo = pouca mana (afunda), positivo = demais (a vassoura treme)
  const miss = Math.abs(diff);
  let points = 0, altitude = 0;
  const notes = [];

  if (leanOk) { points += 10; altitude += 5; } else { altitude -= 14; notes.push(lean ? 'perdeu o equilíbrio' : 'não se mexeu'); }
  if (!power) { altitude -= 15; notes.push(asked ? 'ficou sem mana' : 'não usou mana'); }
  else if (miss === 0) { points += 10; altitude += 5; }
  else {
    points += miss === 1 ? 6 : miss === 2 ? 2 : 0;
    altitude -= diff < 0 ? (miss === 1 ? 8 : miss === 2 ? 14 : 20) : (miss === 1 ? 3 : miss === 2 ? 6 : 10);
    notes.push(diff < 0 ? (miss > 1 ? 'a vassoura despencou' : 'a vassoura afundou') : (miss > 1 ? 'a vassoura chacoalhou toda' : 'a vassoura tremeu'));
  }
  // Mana que faltou para o que o candidato escolheu: avisa, para não parecer erro dele
  if (asked && power && power < asked) notes.unshift(`só deu mana para ${POWERS[power].short}`);
  // Acertou a mana indicada para a maioria e mesmo assim errou: a culpa é do jeito da vassoura, e agora ele fica sabendo
  const reveal = asked && asked === power && power === baseIdeal(round) && state.temper && miss > 0 ? state.temper : 0;
  if (reveal) notes.push(reveal > 0 ? 'a sua vassoura é pesada: pede mais mana' : 'a sua vassoura é leve: pede menos mana');
  const perfect = leanOk && power && miss === 0;
  if (perfect) points += 5; // rodada perfeita

  let total = Math.min(100, state.altitude + altitude);
  let fell = false;
  if (total <= 0) { fell = true; total = FALL_ALTITUDE; points -= FALL_PENALTY; notes.push('caiu e foi amparado'); }
  return { points, spent, power, leanOk, perfect, altitude: total, fell, notes, reveal };
}

// Bônus de quem termina bem alto (até +20)
const finishBonus = altitude => Math.round(altitude / 5);

module.exports = {
  ROUNDS, ROUND_MS, START_ALTITUDE, LEANS, POWERS, STRENGTHS, IDEAL_LEAN, OPPOSITE,
  roll, rollTemper, baseIdeal, idealFor, costOf, affordable, scoreRound, finishBonus,
};
