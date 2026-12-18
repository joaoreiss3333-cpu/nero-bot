// Exame de Admissão dos Cavaleiros Mágicos, 2ª fase: o tiro ao alvo.
// A mira fica parada no meio da tela e o alvo cruza a tela de um lado ao outro (ao sair pela direita, volta pela esquerda).
// A imagem muda a cada "quadro" (uma edição da mensagem) e o alvo salta de um ponto para o outro. O candidato aperta
// DISPARAR uma vez só, e vale o quadro que estava na tela naquele momento: quanto mais perto da mira, mais pontos.
// São 5 disparos. A cada um o alvo anda mais rápido (menos quadros para cruzar a tela, e cada quadro dura menos)
// e a pontaria exigida fica mais apertada. Nenhum número aqui é definitivo.
const MAX_POINTS = 40; // pontos de um tiro na mosca (a vassoura rende uns 25 por rodada)
// n = quadros para o alvo dar a volta na tela (quanto menor, mais rápido); ms = duração de cada quadro;
// reach = distância (de 0 a 50, em % da tela) a partir da qual o tiro não vale mais nada
const SHOTS = [
  { n: 8, ms: 1500, reach: 45 },
  { n: 7, ms: 1400, reach: 40 },
  { n: 6, ms: 1300, reach: 35 },
  { n: 5, ms: 1200, reach: 30 },
  { n: 4, ms: 1100, reach: 26 }, // nunca abaixo de ~1s por quadro: o Discord só deixa editar uma mensagem por segundo
];
// Quem aperta um pouquinho antes de o quadro novo aparecer ainda vale o quadro novo: a tela chega atrasada para o jogador
const ANTICIPATE_MS = 250;

// Sorteia o disparo: em que quadro o alvo passa exatamente na mira (a 1ª e a 2ª vez, `first` e `first + n`)
function rollShot(index, rng = Math.random) {
  const cfg = SHOTS[index];
  const first = 2 + Math.floor(rng() * (cfg.n - 1)); // de 2 a n
  return { ...cfg, first, frames: 2 * cfg.n + 1 };
}

// Posição do alvo (0 a 100; a mira fica no 50) no quadro k
function position(shot, k) {
  const step = 100 / shot.n;
  return (((50 + (k - shot.first) * step) % 100) + 100) % 100;
}

// Distância do alvo até a mira no quadro k (em % da tela, 0 = bem no meio)
function distance(shot, k) {
  const delta = (((k - shot.first) % shot.n) + shot.n) % shot.n;
  return Math.min(delta, shot.n - delta) * (100 / shot.n);
}

const pointsFor = (shot, k) => Math.round(MAX_POINTS * Math.max(0, 1 - distance(shot, k) / shot.reach));

// O quadro que estava na tela quando o botão foi apertado. `sentAt[k]` = hora em que o quadro k ficou no ar
function frameAt(sentAt, now) {
  const t = now + ANTICIPATE_MS;
  let k = 0;
  for (let i = 0; i < sentAt.length; i++) if (sentAt[i] <= t) k = i;
  return k;
}

module.exports = { MAX_POINTS, SHOTS, ANTICIPATE_MS, rollShot, position, distance, pointsFor, frameAt };
