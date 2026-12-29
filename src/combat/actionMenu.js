// Os botões Ação Ofensiva e Ação Bônus do painel e a lista de ações que cada um abre, só para quem está na vez
// (um menu no próprio painel deixaria o adversário abrir e ver os golpes). O que a escolha faz fica em useAbility.js.
const { ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { currentPlayer, abilitiesOf, abilityCost, resourceLabel, resourceOf, canAfford, hpCostOf } = require('./battle');
const { getMods, hasActive } = require('./effects');
const { getAbility } = require('./abilities');
const { getItem } = require('./items');
const { abilityEmoji, menuEmoji } = require('./abilityIcons');

// Ofensiva: ataques e magias que agem no inimigo (`usesAttack`). O resto das ações bônus é suporte.
const isOffensive = a => a.type === 'attack' || !!a.usesAttack;

// Motivo para não poder usar agora (ou null). Vale para o menu e para a hora de usar.
function blocker(battle, me, ability) {
  const cost = abilityCost(me, ability);
  if (!canAfford(me, ability)) {
    return `${resourceOf(ability) === 'mana' ? 'Mana' : 'Energia'} insuficiente: **${ability.name}** custa ${cost} e você tem ${me[resourceOf(ability)]}.`;
  }
  if (me.cooldowns[ability.id] > 0) return `**${ability.name}** ainda está em recarga: faltam ${me.cooldowns[ability.id]} turno(s) seu(s).`;
  if (ability.requiresActive && !hasActive(me, ability.requiresActive)) {
    return `**${ability.name}** só pode ser usada com **${getAbility(ability.requiresActive)?.name}** ativo.`;
  }
  const mods = getMods(me);
  if (mods.noAct) return 'Você não consegue agir neste turno por causa de um efeito (atordoado, dormindo...).';
  if (mods.noMagic && ability.magic) return 'Você está **Selado**: não consegue usar magias agora (golpes físicos ainda funcionam).';
  if (mods.oneAction && (battle.turn.attacked || battle.turn.bonusUsed)) return 'O **Sonolento** só deixa você fazer uma ação por turno.';
  return null;
}

// Marca curta no nome da opção quando ela não pode ser usada agora (menus do Discord não têm opção desativada)
function lockMark(battle, me, ability) {
  if (!blocker(battle, me, ability)) return '';
  if (me.cooldowns[ability.id] > 0) return ` (em recarga: ${me.cooldowns[ability.id]})`;
  if (!canAfford(me, ability)) return ` (sem ${resourceLabel(ability)})`;
  return ' (indisponível)';
}

// "Dano base 6–9 · gasto 16 de mana · recarga 2"
function describe(me, ability) {
  const range = r => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
  const parts = [];
  if (ability.damage) parts.push(`Dano base ${range(ability.damage)}`);
  else if (ability.summon?.damage) parts.push(`Dano base ${range(ability.summon.damage)} (invocação)`);
  else if (ability.heal) parts.push(`Cura base ${range(ability.heal)}`);
  else parts.push('Sem dano direto');
  const life = hpCostOf(me, ability);
  parts.push(`gasto ${abilityCost(me, ability)} de ${resourceLabel(ability)}${life ? ` e ${life} de vida` : ''}`);
  parts.push(ability.cooldown ? `recarga ${ability.cooldown}` : 'sem recarga');
  return parts.join(' · ').slice(0, 100);
}

// Ícone da opção: o desenho da magia; golpes sem desenho usam o emoji do item ou um soco
const iconOf = a => abilityEmoji(a.id) ?? (a.item && getItem(a.item)?.emoji) ?? a.emoji ?? (a.magic ? '✨' : '👊');

const MENUS = {
  atk: { title: 'Ação Ofensiva', icon: 'ofensiva', emoji: '⚔️', style: ButtonStyle.Danger, offensive: true, used: t => t.attacked },
  bonus: { title: 'Ação Bônus', icon: 'bonus', emoji: '✨', style: ButtonStyle.Success, offensive: false, used: t => t.bonusUsed },
};

const actionsOf = (me, kind) => [...abilitiesOf(me, 'attack'), ...abilitiesOf(me, 'bonus')].filter(a => isOffensive(a) === MENUS[kind].offensive);

// Os dois botões do painel
function actionRow(battle) {
  const me = currentPlayer(battle);
  return new ActionRowBuilder().addComponents(Object.entries(MENUS).map(([kind, m]) => new ButtonBuilder()
    .setCustomId(`bt:${kind}`).setLabel(m.title).setStyle(m.style).setEmoji(menuEmoji(m.icon) ?? m.emoji)
    .setDisabled(!!m.used(battle.turn) || !!getMods(me).noAct || !actionsOf(me, kind).length)));
}

// A lista de ações de um botão (`ab:<escolha>:pick`), ou null se não houver nenhuma
function actionList(battle, me, kind, choiceId) {
  const m = MENUS[kind];
  const list = actionsOf(me, kind);
  if (m.used(battle.turn) || !list.length) return null;
  const options = list.slice(0, 25).map(a => ({
    label: `${me.copied?.[a.id] && !me.abilities.includes(a.id) ? '📋 ' : ''}${a.name}${a.rank > 1 ? ` (rank ${a.rank})` : ''}${lockMark(battle, me, a)}`.slice(0, 100),
    description: describe(me, a),
    value: a.id,
    emoji: iconOf(a),
  }));
  return [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`ab:${choiceId}:pick`).setPlaceholder(m.title).addOptions(options))];
}

module.exports = { iconOf, actionRow, actionList, blocker };
