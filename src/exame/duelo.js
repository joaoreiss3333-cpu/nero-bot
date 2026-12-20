// Regras da 4ª fase do exame: o x1. Aqui só tem conta (nada de Discord), para dar para testar com um script.
//
// Cada candidato escolhe quem quer enfrentar (comando /x1) e o escolhido precisa aceitar. Quem não escolher até acabar o tempo vai para um
// x1 aleatório contra outro candidato que também ficou sem par. Se sobrar uma pessoa sozinha, ela passa direto ("folga"). Os x1 acontecem um
// de cada vez, em ordem, no motor de batalha de verdade (battle.js). Os números são provisórios (balanceamento fica para a revisão geral).
const POINTS = { win: 60, loss: 15, bye: 40, draw: 30 }; // vitória, derrota, folga (ficou sem par) e empate (tempo esgotado e vida igual)

const shuffle = (list, rng = Math.random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Junta de dois em dois quem ficou sem par (embaralhado). Retorna { pairs: [[a, b]], bye: id | null }
function pairUp(ids, rng = Math.random) {
  const mix = shuffle(ids, rng), pairs = [];
  while (mix.length >= 2) pairs.push([mix.shift(), mix.shift()]);
  return { pairs, bye: mix[0] ?? null };
}

// Quem venceu um x1 que passou do tempo: quem tem mais vida (em %). Retorna 0 (lado A), 1 (lado B) ou null (empate)
function winnerByHp(a, b) {
  const fa = a.hp / a.maxHp, fb = b.hp / b.maxHp;
  return Math.abs(fa - fb) < 0.001 ? null : fa > fb ? 0 : 1;
}

module.exports = { POINTS, shuffle, pairUp, winnerByHp };
