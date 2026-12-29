// Os cavaleiros de outros reinos usam grimórios do servidor: as mesmas magias dos jogadores, com o mesmo custo de mana.
// Só o dano é o da criatura (para acompanhar o nível da masmorra). Aqui se escolhe quais magias cada um leva.
const { abilities, resolveAbility } = require('../combat/abilities');

const COUNT = { combate: 2, elite: 3, boss: 4 };
const HARD_CONTROL = ['atordoado', 'imobilizado', 'paralisado']; // sem chance de falhar, só chefes usam

// As magias de ataque mais baratas do grimório (as primeiras da árvore). Ficam de fora as que dependem de outra
// magia, gastam vida ou armam bomba, que a criatura não saberia usar.
function spellsFor(grimoire, kind) {
  if (grimoire === 'antimagia') return []; // os golpes dela gastam energia, e a criatura só tem mana
  return Object.values(abilities)
    .filter(a => a.grimoire === grimoire && a.type === 'attack' && !a.requiresActive && !a.consumesActive && !a.hpCost && !a.detonate)
    .filter(a => kind === 'boss' || !a.applies?.some(e => HARD_CONTROL.includes(e.effect) && e.chance === undefined))
    .sort((a, b) => a.manaCost - b.manaCost)
    .slice(0, COUNT[kind])
    .map(a => resolveAbility(a, 1));
}

module.exports = { spellsFor, COUNT };
