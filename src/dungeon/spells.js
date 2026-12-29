// Os cavaleiros de outros reinos usam grimórios do servidor: as mesmas magias dos jogadores, com o mesmo custo de mana.
// Só o dano é o da criatura (para acompanhar o nível da masmorra). Aqui se escolhe quais magias cada um leva.
const { abilities, resolveAbility } = require('../combat/abilities');

const COUNT = { combate: 2, elite: 3, boss: 4 };
const HARD_CONTROL = ['atordoado', 'imobilizado', 'paralisado']; // sem chance de falhar, só chefes usam

// As magias de ataque mais baratas do grimório (as primeiras da árvore). Ficam de fora as que dependem de outra
// magia, gastam vida ou armam bomba, que a criatura não saberia usar.
// Com `level` (inimigos de missão), a quantidade não vem do papel: ele sabe todas as que um jogador desse nível poderia
// aprender (`minLevel`). Abaixo do nível da primeira, leva só a primeira, para não ficar sem magia.
function spellsFor(grimoire, kind, level) {
  if (grimoire === 'antimagia') return []; // os golpes dela gastam energia, e a criatura só tem mana
  const known = Object.values(abilities)
    .filter(a => a.grimoire === grimoire && a.type === 'attack' && !a.requiresActive && !a.consumesActive && !a.hpCost && !a.detonate)
    .filter(a => kind === 'boss' || !a.applies?.some(e => HARD_CONTROL.includes(e.effect) && e.chance === undefined))
    .sort((a, b) => a.manaCost - b.manaCost);
  const unlocked = known.filter(a => (a.minLevel ?? 1) <= level);
  const first = [...known].sort((a, b) => (a.minLevel ?? 1) - (b.minLevel ?? 1)).slice(0, 1);
  const chosen = level === undefined ? known.slice(0, COUNT[kind]) : unlocked.length ? unlocked : first;
  return chosen.map(a => resolveAbility(a, 1));
}

module.exports = { spellsFor, COUNT };
