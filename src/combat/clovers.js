// Trevos do grimório: além do tipo e da raridade, todo grimório tem 3, 4 ou 5 folhas (profile.clovers, definido pela staff no
// /grimorio; sem valor = 3). As folhas multiplicam a força das magias DO PRÓPRIO grimório (dano, defesa, cura, invocações):
// config.CLOVER_MULT. O de 5 folhas tem a mesma força do de 4; o que o diferencia é a ligação com a magia de demônio (a definir).
const C = require('./config');
const { getGrimoire, grimoireFor } = require('./grimoires');
const lineage = require('./lineages');
const spirits = require('./spirits');
const { addPct, itemPct } = require('./effects');

const CLOVER_COUNTS = [3, 4, 5];
const DEFAULT_CLOVERS = 3;

const cloversOf = holder => (CLOVER_COUNTS.includes(holder?.clovers) ? holder.clovers : DEFAULT_CLOVERS);
const cloverName = n => `Trevo de ${n} folhas`;

// Multiplicador das folhas para `ability` nas mãos de `user` (jogador da batalha). Só vale para magias do grimório de quem lança:
// uma magia copiada de outro grimório não ganha as folhas de quem copiou.
const cloverMult = (user, ability) =>
  (ability?.grimoire && !ability.copied && (grimoireFor(user, ability) === user?.grimoire || (ability.demon && ability.demon === user?.demon)) ? C.CLOVER_MULT[cloversOf(user)] ?? 1 : 1);

// Multiplicador da raridade: `attributeScale` da habilidade, ou o da raridade do grimório dela, ou 1
// (com `user`, a magia de espírito usa a raridade do grimório evoluído dele)
const rarityScale = (ability, user = null) => ability.attributeScale ?? C.RARITY_SCALE[getGrimoire(grimoireFor(user, ability))?.rarity] ?? 1;
// O mesmo, somando a afinidade da linhagem e o espírito de quem usa
const scaleOf = (user, ability) => rarityScale(ability, user) + (lineage.affinityOf(user, ability)?.scale ?? 0) + (spirits.bonusOf(user, ability)?.scale ?? 0);

// Peso: o quanto a magia aproveita o atributo, conforme a base dela (`range`). Magia inicial ~1, magia do fim da árvore ~2.
const weightOf = (ability, range, kind) => {
  if (ability.attributeWeight !== undefined) return ability.attributeWeight;
  if (!range) return 1;
  const W = C.SPELL_WEIGHT;
  return ((range[0] + range[1]) / 2 / (kind === 'block' ? W.blockRef : W.ref)) ** W.exp;
};

// O que o atributo soma à base da habilidade (antes da raridade): atributo × multiplicador do atributo × peso
const attributeBonus = (user, ability, range = null, kind = 'damage') =>
  (user.attrs?.[ability.attribute] ?? 0) * ((kind === 'block' ? C.DEFENSE_PER_POINT : C.DAMAGE_PER_POINT)[ability.attribute] ?? 0) * weightOf(ability, range, kind);

// Multiplicador da força inteira de uma magia: folhas do trevo × linhagem × espírito. `kind`: 'damage', 'heal' ou 'block'
const powerOf = (user, ability, kind) => cloverMult(user, ability) * lineage.powerMult(user, ability, kind) * (1 + (spirits.bonusOf(user, ability)?.power ?? 0));

// A conta de tudo que tem número na batalha: (valor da base + atributo) × raridade × folhas e linhagem
const valueOf = (user, ability, base, range, kind = 'damage') =>
  Math.round((base + attributeBonus(user, ability, range, kind)) * scaleOf(user, ability) * powerOf(user, ability, kind));

const rollRange = ([min, max]) => min + Math.floor(Math.random() * (max - min + 1));

// Força de um golpe, cura ou bloqueio: sorteia a base em `range` e faz a conta (com os itens equipados e os buffs)
const rollPower = (user, ability, range) => {
  const kind = range === ability.damage ? 'damage' : range === ability.absorb ? 'block' : 'heal';
  return addPct(valueOf(user, ability, rollRange(range), range, kind), itemPct(user, ability, kind));
};

module.exports = { CLOVER_COUNTS, DEFAULT_CLOVERS, cloversOf, cloverName, cloverMult, rarityScale, scaleOf, weightOf, attributeBonus, powerOf, valueOf, rollRange, rollPower };
