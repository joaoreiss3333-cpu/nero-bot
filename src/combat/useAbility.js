// O que acontece quando o jogador escolhe uma ação nos menus do painel. Se a magia precisar de mais alguma coisa
// (mira, direção, casas, qual magia copiar), o bot pergunta numa mensagem que só o jogador vê; depois usa a ação.
// Golpes no inimigo passam pela mira (aim.js): o jogador não escolhe o alvo, e sim as casas.
const { ActionRowBuilder, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const {
  lineageHit, getBattle, currentPlayer, enemiesOf, needsTarget, findPlayer, abilitiesOf, abilityOf, hpCostOf, planBonus, applyBonus,
  boostMovement, enemySummons, summonDistance, abilityCost, resourceLabel, spend, siphon, startActions,
} = require('./battle');
const { canReach, getMods, applyAbilityEffects, applyAbilityActive, removeActive } = require('./effects');
const { panelPayload, asEdit } = require('./render');
const { playAction } = require('./actions');
const { blocker } = require('./actionMenu');
const { needsAim, cellsFor, hitsIn, canConfirm, startCursor, moveCursor } = require('./aim');
const { aimPayload, aimClosed } = require('./aimView');
const { getProfile, save } = require('./profiles');
const { usesLeft, spendUse } = require('./equipment');
const { distance } = require('./grid');

const DIRECTION_OPTIONS = [
  { label: 'Cima', value: 'up', emoji: '⬆️' },
  { label: 'Baixo', value: 'down', emoji: '⬇️' },
  { label: 'Esquerda', value: 'left', emoji: '⬅️' },
  { label: 'Direita', value: 'right', emoji: '➡️' },
];

// Resposta só para o jogador: no primeiro passo é uma mensagem nova, depois a mesma mensagem é atualizada
const answer = (interaction, content, components = []) => (interaction.customId.startsWith('ab:')
  ? interaction.update({ content, components })
  : interaction.followUp({ content, components, ephemeral: true }));

// Redesenha o painel com o mesmo texto, para o menu voltar a ficar sem nada escolhido
const resetPanel = async (interaction, battle) => {
  if (!interaction.customId.startsWith('bt:')) return;
  await battle.message.edit(asEdit(await panelPayload(battle, battle.lastText)));
};

async function stop(interaction, battle, content) {
  await answer(interaction, content);
  return resetPanel(interaction, battle);
}

// Pergunta `name` ao jogador, com um menu
async function ask(interaction, battle, name, content, options) {
  const select = new StringSelectMenuBuilder().setCustomId(`ab:${battle.turn.choice.id}:${name}`).addOptions(options.slice(0, 25));
  await answer(interaction, content, [new ActionRowBuilder().addComponents(select)]);
  return resetPanel(interaction, battle);
}

// Magias em aliados (Pólen Mágico, Captura de Fumaça) não têm mira: o jogador escolhe a pessoa (`p:<id>`)
function targetsFor(battle, me, ability) {
  const allies = () => battle.players.filter(p => p !== me && p.team === me.team && p.hp > 0 && canReach(me, p));
  const person = p => ({
    value: `p:${p.id}`,
    label: (p === me ? `${p.name} (você)` : p.name).slice(0, 100),
    description: `Vida ${p.hp}/${p.maxHp} · a ${distance(me.pos, p.pos)} casa(s)`,
  });
  if (ability.allyRange !== undefined) return [me, ...allies()].map(person); // em você ou num aliado
  // `targetsAllies` (Captura de Fumaça): o alvo também pode ser um aliado
  return [...enemiesOf(battle, me), ...(ability.targetsAllies ? allies() : [])].map(person);
}

// Confere a ação escolhida, pergunta o que ainda falta e, com tudo respondido, usa
async function advance(interaction, battle, me) {
  const { abilityId, picks } = battle.turn.choice;
  const ability = abilityOf(me, abilityId);
  const owned = ability && ability.type !== 'reaction' && abilitiesOf(me, ability.type).some(a => a.id === ability.id);
  if (!owned) return stop(interaction, battle, 'Você não possui essa habilidade.');
  const why = blocker(battle, me, ability);
  if (why) return stop(interaction, battle, why);
  if (ability.consumes && !usesLeft(getProfile(me.id), ability.item)) return stop(interaction, battle, `Você não tem mais **${ability.name}**.`);
  if (ability.type === 'attack' && battle.turn.attacked) return stop(interaction, battle, 'Você já usou sua ação de ataque neste turno.');

  // Golpe no inimigo: antes de usar, o jogador mira e confirma
  if (needsAim(ability) && !picks.cells) {
    battle.turn.choice.cursor = startCursor(battle, me, ability);
    await interaction.followUp(await aimPayload(battle, me, ability));
    return resetPanel(interaction, battle);
  }

  if (!needsAim(ability) && !picks.target && (ability.allyRange !== undefined || needsTarget(ability))) {
    const targets = targetsFor(battle, me, ability);
    if (!targets.length) return stop(interaction, battle, 'Os inimigos estão presos num **Duelo da Corrente de Almas**: você não consegue alcançá-los.');
    if (targets.length > 1) return ask(interaction, battle, 'target', `**${ability.name}**: em quem?`, targets);
    picks.target = targets[0].value;
  }
  const foe = picks.target ? findPlayer(battle, picks.target.slice(2)) : null;

  if (ability.copyable && !picks.copy) {
    const spells = ability.copyable(me, foe);
    if (spells.length > 1) {
      return ask(interaction, battle, 'copy', `**${ability.name}**: qual magia de ${foe.name} copiar?`, spells.map(a => ({
        label: `${ability.copyBlocker(me, a) ? '🔒 ' : ''}${a.name}`.slice(0, 100),
        description: ability.copyBlocker(me, a) ? `Precisa do nível ${a.minLevel}` : undefined,
        value: a.id,
      })));
    }
  }

  // Teleportes pedem direção e casas; invocações que nascem onde você escolher também (ou "perto de mim")
  const placed = !!ability.summon?.placed;
  if ((ability.teleport || placed) && !picks.dir) {
    const near = placed ? [{ label: 'Perto de mim', value: 'near', emoji: '📍' }] : [];
    return ask(interaction, battle, 'dir', `**${ability.name}**: para onde?`, [...near, ...DIRECTION_OPTIONS]);
  }
  if (picks.dir && picks.dir !== 'near' && !picks.steps) {
    const cells = Array.from({ length: Math.min(ability.destRange, 10) }, (_, i) => ({ label: `${i + 1} casa(s)`, value: `${i + 1}` }));
    return ask(interaction, battle, 'steps', `**${ability.name}**: quantas casas?`, cells);
  }

  return use(interaction, battle, me, ability, foe);
}

async function use(interaction, battle, me, ability, foe) {
  const { picks } = battle.turn.choice;
  const mods = getMods(me);
  const cost = abilityCost(me, ability);
  const channel = battle.message.channel;

  // O alvo escolhido ainda precisa estar de pé
  if (picks.target && ability.type !== 'attack' && (!foe || foe.hp <= 0 || (foe !== me && !canReach(me, foe)))) return stop(interaction, battle, 'Esse alvo não está mais ao seu alcance. Escolha a ação de novo.');
  if (ability.allyRange !== undefined && foe !== me && distance(me.pos, foe.pos) > ability.allyRange) {
    return stop(interaction, battle, `Aliado fora de alcance: **${ability.name}** alcança ${ability.allyRange} casas (sem diagonal).`);
  }

  if (ability.type === 'attack') {
    const hits = hitsIn(battle, me, picks.cells);
    if (!hits.foes.length && !hits.summons.length) return stop(interaction, battle, 'Ninguém está mais na área mirada. Escolha a ação de novo.');
    // O ataque só é resolvido quando o atacante encerra o turno (aí cada um que estiver nas casas reage)
    startActions(battle); // agir fecha o movimento
    battle.turn.attacked = true;
    battle.turn.queuedAttack = ability;
    battle.turn.aim = { cells: picks.cells, cursor: picks.cursor };
    battle.turn.choice = null;
    if (ability.cooldown) me.cooldowns[ability.id] = ability.cooldown;
    const lifeCost = hpCostOf(me, ability); // Apocalypra Astrauza: a magia consome também parte da vida
    spend(me, ability);
    if (ability.consumesActive) removeActive(me, ability.consumesActive); // a Lua Negra é gasta no golpe
    const lifeText = lifeCost ? ` e ❤️ ${lifeCost} de vida` : '';
    const names = [...hits.foes, ...hits.summons].map(t => t.name).join(', ');
    await answer(interaction, `✅ **${ability.name}** preparado em ${names} (-${cost} ${resourceLabel(ability)}${lifeText}). O dano e as reações acontecem quando você encerrar o turno.`);
    // O GIF do golpe aparece na hora (como na ação bônus); o dano e a reação ficam para o fim do turno
    await playAction(channel, me.name, ability, { block: false });
    return battle.message.edit(asEdit(await panelPayload(battle, `👊 ${me.name} preparou **${ability.name}** contra ${names} (-${cost} ${resourceLabel(ability)}${lifeText}). O golpe acontece ao fim do turno.${ability.hpCostText ? `\n${ability.hpCostText(me)}` : ''}`)));
  }

  // bonus (as ofensivas, com `usesAttack`, agem na hora igual, mas gastam a ação de ataque no lugar da bônus)
  const onEnemy = ability.usesAttack || (ability.targetsAllies && foe && foe.team !== me.team); // Captura de Fumaça num inimigo age nele: gasta o ataque
  const slot = onEnemy ? 'attacked' : 'bonusUsed';
  if (battle.turn[slot]) return stop(interaction, battle, onEnemy ? 'Você já usou sua ação de ataque neste turno.' : 'Você já usou sua ação bônus neste turno.');
  // Alcance e teleporte são conferidos antes de gastar mana ou a ação
  const dir = picks.dir === 'near' ? null : picks.dir ?? null;
  // área no alvo (Rede de Fios): o alcance vale para a casa mirada
  const aimed = ability.area?.atTarget && picks.cursor ? { pos: picks.cursor } : foe;
  const plan = planBonus(battle, me, ability, dir, picks.steps ? Number(picks.steps) : null, aimed);
  if (plan.error) return stop(interaction, battle, plan.error);
  // Ação bônus em área (`area`): atinge todos os inimigos dentro do raio, a partir de quem usou
  // (`area.atTarget`, ex: Rede de Fios: o raio é em volta do alvo, que precisa estar no alcance `targetRange`)
  const center = ability.area?.atTarget ? picks.cursor ?? foe.pos : me.pos;
  const inArea = ability.area ? enemiesOf(battle, me).filter(e => distance(center, e.pos) <= ability.area.radius) : null;
  // Magias de área com dano também valem só contra invocações inimigas dentro da área
  const summonsInArea = ability.area && ability.damage ? enemySummons(battle, me).filter(s => summonDistance(s, center) <= ability.area.radius) : [];
  if (ability.area && !inArea.length && !summonsInArea.length) return stop(interaction, battle, `Nenhum inimigo dentro da área de **${ability.name}** (${ability.area.radius} casas).`);
  // Checagem própria da habilidade antes de gastar mana (ex: a Cópia precisa de uma magia para copiar)
  const opts = { copyId: picks.copy ?? null };
  const blocked = ability.canUse?.(battle, me, foe, opts);
  if (blocked) return stop(interaction, battle, blocked);
  startActions(battle); // antes de usar: um transporte reabre o movimento logo abaixo
  battle.turn[slot] = true;
  battle.turn.choice = null;
  if (ability.cooldown) me.cooldowns[ability.id] = ability.cooldown;
  spend(me, ability);
  if (ability.once) me.abilities = me.abilities.filter(id => id !== ability.id); // item: uma vez por batalha
  let itemLine = '';
  if (ability.consumes) {
    const profile = getProfile(me.id);
    spendUse(profile, ability.item);
    save();
    const left = usesLeft(profile, ability.item);
    itemLine = left ? `🎒 Restam ${left} uso(s) de **${ability.name}**.` : `🎒 **${ability.name}** acabou.`;
  }
  // Ação bônus: usa a função própria da habilidade (use) e/ou aplica os efeitos dela (applies) em quem usou
  const lines = [];
  const foes = enemiesOf(battle, me);
  const before = foes.map(e => e.hp);
  if (ability.use) lines.push(ability.use(battle, me, foe, opts));
  // Linhagem: o que acontece quando a magia fere (roubo de vida, mana de volta, veneno)
  const hurt = foes.filter((e, i) => e.hp < before[i]);
  lines.push(...lineageHit(me, hurt, foes.reduce((sum, e, i) => sum + Math.max(0, before[i] - e.hp), 0), ability));
  lines.push(...foes.map((e, i) => siphon(e, ability, before[i] - e.hp)).filter(Boolean));
  lines.push(...applyBonus(battle, me, ability, plan.dest, foe));
  if (inArea) for (const e of inArea) lines.push(...applyAbilityEffects(ability, me, e, { defaultTo: 'self' }));
  else lines.push(...applyAbilityEffects(ability, me, foe, { defaultTo: 'self' }));
  const activeLine = applyAbilityActive(ability, me); // a magia ativa liga uma vez só, mesmo em área
  if (activeLine) lines.push(activeLine);
  lines.push(...boostMovement(battle, me, ability)); // transporte: passageiros e movimento reaberto com as casas extras
  if (itemLine) lines.push(itemLine);
  const text = lines.join('\n') || `${me.name} usou **${ability.name}**.`;
  await answer(interaction, `✅ Você usou **${ability.name}**.`);
  // A ação bônus acontece na hora: o GIF roda e some sozinho, sem travar o turno
  await playAction(channel, me.name, ability, { block: false });
  return battle.message.edit(asEdit(await panelPayload(battle, text)));
}

// Botões da janela da mira (`am:<escolha>:<seta, ok ou no>`)
async function handleAim(interaction, battle, me, id, action) {
  const choice = battle.turn.choice;
  if (choice?.id !== id || choice.picks.cells) return interaction.update(aimClosed('Essa mira não vale mais. Escolha a ação de novo no painel.'));
  if (action === 'no') {
    battle.turn.choice = null;
    return interaction.update(aimClosed('✖️ Mira cancelada.'));
  }
  const ability = abilityOf(me, choice.abilityId);
  if (action !== 'ok') {
    choice.cursor = moveCursor(battle, me, ability, choice.cursor, action) ?? choice.cursor;
    await interaction.deferUpdate(); // desenhar o mapa pode passar de 3s
    const payload = await aimPayload(battle, me, ability);
    return interaction.editReply({ ...payload, flags: MessageFlags.IsComponentsV2, attachments: [] });
  }
  const cells = cellsFor(battle, me, ability, choice.cursor);
  const hits = hitsIn(battle, me, cells);
  if (!canConfirm(battle, me, ability, choice.cursor, hits)) return interaction.reply({ content: 'Não há ninguém nessa mira.', ephemeral: true });
  choice.picks.cells = cells; // a partir daqui a mira está travada (clique duplo não usa duas vezes)
  choice.picks.cursor = choice.cursor;
  // Magias que agem numa pessoa só (ex: teleportar o inimigo) pegam quem está na casa mirada
  const main = hits.foes.find(e => distance(e.pos, choice.cursor) === 0) ?? hits.foes[0];
  if (main && ability.type !== 'attack' && !(ability.area && !ability.area.atTarget)) choice.picks.target = `p:${main.id}`;
  await interaction.update(aimClosed(`🎯 Mira de **${ability.name}** confirmada.`));
  return advance(interaction, battle, me);
}

// Menus do painel (`bt:atk`, `bt:bonus`), das perguntas (`ab:<escolha>:<pergunta>`) e botões da mira (`am:`)
async function handleActionMenu(interaction) {
  const [prefix, arg, name] = interaction.customId.split(':');
  const fromPanel = prefix === 'bt';
  const fail = content => (prefix === 'ab' ? interaction.update({ content, components: [] }) : interaction.reply({ content, ephemeral: true }));

  const battle = getBattle(interaction.channelId);
  if (!battle || (fromPanel && battle.message?.id !== interaction.message.id)) return fail('Este painel não está mais ativo.');
  const me = findPlayer(battle, interaction.user.id);
  if (!me) return fail('Você não está nessa batalha.');
  if (battle.phase !== 'combat') return fail('A batalha ainda não começou.');
  if (battle.pending || battle.ending) return fail('Aguarde a ação que está acontecendo.');
  if (currentPlayer(battle).id !== me.id) return fail('Não é o seu turno.');
  if (battle.dungeon) require('../dungeon/run').awake(battle);

  if (prefix === 'am') return handleAim(interaction, battle, me, arg, name);
  if (fromPanel) {
    await interaction.deferUpdate(); // desenhar o painel pode passar de 3s
    if (interaction.values[0] === 'menu') return; // a própria linha do título do menu
    battle.turn.choice = { id: interaction.id, abilityId: interaction.values[0], picks: {} };
  } else {
    if (battle.turn.choice?.id !== arg) return fail('Essa escolha não vale mais. Escolha a ação de novo no painel.');
    battle.turn.choice.picks[name] = interaction.values[0];
  }
  return advance(interaction, battle, me);
}

module.exports = { handleActionMenu };
