// Magias de armadilha escondidas no chão das lutas da masmorra. Ninguém vê o símbolo antes de pisar: quando um
// explorador anda para a casa, a armadilha dispara uma vez e o símbolo fica à mostra (já gasto).
// Só quem explora dispara (as criaturas moram ali e sabem onde pisar). Armadilha nunca derruba: sobra 1 de vida.
const fx = require('../combat/effects');
const { trapDodge } = require('./rules');

// `damage`: fração da vida máxima. `color` e `id` também definem o símbolo desenhado no mapa (image.js).
// Números provisórios (revisão geral depois).
const TRAPS = {
  fogo: { name: 'Armadilha de Chamas', emoji: '🔥', color: '#ff6a2b', element: 'fogo', damage: 0.06, applies: [{ effect: 'queimadura', turns: 2 }] },
  agua: { name: 'Armadilha de Água', emoji: '💧', color: '#3fa9ff', element: 'agua', damage: 0.05, applies: [{ effect: 'encharcado', turns: 2 }] },
  gelo: { name: 'Armadilha de Gelo', emoji: '🧊', color: '#9fe8ff', element: 'gelo', damage: 0.04, applies: [{ effect: 'congelado', turns: 2 }] },
  relampago: { name: 'Armadilha de Relâmpago', emoji: '⚡', color: '#ffe14a', element: 'relampago', damage: 0.08 },
  vinhas: { name: 'Armadilha de Vinhas', emoji: '🌿', color: '#5fd46a', damage: 0.04, applies: [{ effect: 'preso', turns: 2 }] },
  lava: { name: 'Armadilha de Lava', emoji: '🔥', color: '#ff2a12', element: 'fogo', damage: 0.1, applies: [{ effect: 'queimadura', turns: 2 }], special: true }, // só onde a masmorra pede
  veneno: { name: 'Armadilha de Veneno', emoji: '☠️', color: '#b46cff', damage: 0.03, applies: [{ effect: 'envenenado', turns: 2 }] },
};

const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = list => list[Math.floor(Math.random() * list.length)];

// Sorteia as casas com armadilha no meio do mapa (nunca nas duas colunas de cada ponta, onde a luta começa)
// `types`: os tipos da masmorra (padrão: todos, menos os especiais)
const COMMON = Object.keys(TRAPS).filter(id => !TRAPS[id].special);
function placeTraps(battle, [min, max], types = COMMON) {
  const free = [];
  for (let col = 2; col < battle.cols - 2; col++) {
    for (let row = 0; row < battle.rows; row++) {
      if (!battle.players.some(p => p.pos?.col === col && p.pos?.row === row)) free.push({ col, row });
    }
  }
  const count = Math.min(rand(min, max), free.length);
  battle.traps = Array.from({ length: count }, () => {
    const [cell] = free.splice(rand(0, free.length - 1), 1);
    return { ...cell, type: pick(types), sprung: false };
  });
}

// Dano e efeitos de uma armadilha em um explorador (`s`: qualquer coisa com hp, maxHp e name). Retorna as linhas.
function strike(player, type) {
  const trap = TRAPS[type];
  // Esquiva: Destreza ajuda; quem não consegue esquivar (Congelado, Imobilizado...) cai direto
  if (!fx.getMods(player).noDodge && Math.random() < trapDodge(player.attrs?.destreza ?? 0, player.level ?? 1)) {
    return [`🍃 **${trap.name}**! ${player.name} saltou para fora a tempo: nenhum dano.`];
  }
  const damage = Math.max(0, Math.min(player.hp - 1, Math.max(1, Math.round(player.maxHp * trap.damage))));
  player.hp -= damage;
  const lines = [`${trap.emoji} **${trap.name}**! ${player.name} sofreu **${damage}** de dano.`];
  if (trap.element) lines.push(...fx.onHit(player, trap.element));
  // veneno e queimadura acompanham o tamanho da vida de quem pisou
  const power = Math.max(1, Math.round(player.maxHp * 0.01));
  for (const e of trap.applies ?? []) {
    const line = fx.applyEffect(player, e.effect, { ...e, power: e.effect === 'envenenado' || e.effect === 'queimadura' ? power : undefined });
    if (line) lines.push(line);
  }
  return lines;
}

// O explorador acabou de andar para player.pos. Se havia uma armadilha, dispara. Retorna o texto ou ''.
function spring(battle, player) {
  const trap = battle.traps?.find(t => !t.sprung && t.col === player.pos.col && t.row === player.pos.row);
  if (!trap) return '';
  trap.sprung = true;
  return strike(player, trap.type).join('\n');
}

module.exports = { TRAPS, COMMON, placeTraps, spring, strike };
