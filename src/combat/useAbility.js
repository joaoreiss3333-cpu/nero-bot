// O que acontece quando o jogador escolhe uma ação nos menus do painel. Se a magia precisar de mais alguma coisa
// (mira, direção, casas, qual magia copiar), o bot pergunta numa mensagem que só o jogador vê; depois usa a ação.
// Golpes no inimigo passam pela mira (aim.js): o jogador não escolhe o alvo, e sim as casas.
const { ActionRowBuilder, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const {
  lineageHit, getBattle, currentPlayer, enemiesOf, needsTarget, findPlayer, abilitiesOf, abilityOf, hpCostOf, planBonus, applyBonus,
  boostMovement, enemySummons, summonDistance, abilityCost, resourceLabel, spend, siphon, startActions, collectFallen,
} = require('./battle');
const { canReach, getMods, applyAbilityEffects, applyAbilityActive, removeActive } = require('./effects');
const { panelPayload, asEdit } = require('./render');
const { playAction } = require('./actions');
const { blocker, actionList } = require('./actionMenu');
const { endTurn, passTurn } = require('./panel');
const { needsAim, cellsFor, hitsIn, canConfirm, startCursor, moveCursor } = require('./aim');
const { aimPayload, aimClosed } = require('./aimView');
const { getProfile, save } = require('./profiles');
const { usesLeft, spendUse } = require('./equipment');
const { distance } = require('./grid');
const terreno = require('./terreno');
const ash = require('./armadilhas');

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

const stop = (interaction, content) => answer(interaction, content);

// Pergunta `name` ao jogador, com um menu
async function ask(interaction, battle, name, content, options) {
  const select = new StringSelectMenuBuilder().setCustomId(`ab:${battle.turn.choice.id}:${name}`).addOptions(options.slice(0, 25));
  return answer(interaction, content, [new ActionRowBuilder().addComponents(select)]);
}

// A ação ofensiva encerra o turno sozinha. `ending` trava os outros botões enquanto isso acontece.
async function closeTurn(battle, finish) {
  battle.ending = true;
  try { await finish(); } finally { battle.ending = false; }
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
  if (!owned) return stop(interaction, 'Você não possui essa habilidade.');
  const why = blocker(battle, me, ability);
  if (why) return stop(interaction, why);
  if (ability.consumes && !usesLeft(getProfile(me.id), ability.item)) return stop(interaction, `Você não tem mais **${ability.name}**.`);
  if (ability.type === 'attack' && battle.turn.attacked) return stop(interaction, 'Você já usou sua ação de ataque neste turno.');

  // Golpe no inimigo: antes de usar, o jogador mira e confirma
  if (needsAim(ability) && !picks.cells) {
    battle.turn.choice.cursor = startCursor(battle, me, ability);
    if (interaction.customId.startsWith('ab:')) await interaction.update({ content: `🎯 Mirando **${ability.name}**…`, components: [] });
    return interaction.followUp(await aimPayload(battle, me, ability));
  }

  if (!needsAim(ability) && !picks.target && (ability.allyRange !== undefined || needsTarget(ability))) {
    const targets = targetsFor(battle, me, ability);
    if (!targets.length) return stop(interaction, 'Os inimigos estão presos num **Duelo da Corrente de Almas**: você não consegue alcançá-los.');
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
  if (picks.target && ability.type !== 'attack' && (!foe || foe.hp <= 0 || (foe !== me && !canReach(me, foe)))) return stop(interaction, 'Esse alvo não está mais ao seu alcance. Escolha a ação de novo.');
  if (ability.allyRange !== undefined && foe !== me && distance(me.pos, foe.pos) > ability.allyRange) {
    return stop(interaction, `Aliado fora de alcance: **${ability.name}** alcança ${ability.allyRange} casas (sem diagonal).`);
  }

  if (ability.type === 'attack') {
    const hits = hitsIn(battle, me, picks.cells);
    if (!hits.foes.length && !hits.summons.length) return stop(interaction, 'Ninguém está mais na área mirada. Escolha a ação de novo.');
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
    battle.ending = true; // ninguém clica em mais nada até o golpe ser resolvido
    await answer(interaction, `✅ **${ability.name}** em ${names} (-${cost} ${resourceLabel(ability)}${lifeText}). Seu turno acabou.${ability.hpCostText ? `\n${ability.hpCostText(me)}` : ''}`);
    // O GIF do golpe roda até o fim; só depois o turno se encerra e quem foi atingido reage
    return closeTurn(battle, async () => {
      await playAction(channel, me.name, ability);
      if (!battle.over) await endTurn(battle, me, { deferUpdate: async () => {} });
    });
  }

  // bonus (as ofensivas, com `usesAttack`, agem na hora igual, mas gastam a ação de ataque no lugar da bônus)
  const onEnemy = ability.usesAttack || (ability.targetsAllies && foe && foe.team !== me.team); // Captura de Fumaça num inimigo age nele: gasta o ataque
  const slot = onEnemy ? 'attacked' : 'bonusUsed';
  if (battle.turn[slot]) return stop(interaction, onEnemy ? 'Você já usou sua ação de ataque neste turno.' : 'Você já usou sua ação bônus neste turno.');
  // Alcance e teleporte são conferidos antes de gastar mana ou a ação
  const dir = picks.dir === 'near' ? null : picks.dir ?? null;
  // área no alvo (Rede de Fios): o alcance vale para a casa mirada
  const aimed = ability.area?.atTarget && picks.cursor ? { pos: picks.cursor } : foe;
  const plan = planBonus(battle, me, ability, dir, picks.steps ? Number(picks.steps) : null, aimed);
  if (plan.error) return stop(interaction, plan.error);
  // Ação bônus em área (`area`): atinge todos os inimigos dentro do raio, a partir de quem usou
  // (`area.atTarget`, ex: Rede de Fios: o raio é em volta do alvo, que precisa estar no alcance `targetRange`)
  const center = ability.area?.atTarget ? picks.cursor ?? foe.pos : me.pos;
  // (quem está escondido no mato alto ou na névoa, longe, escapa: terreno.js)
  const inArea = ability.area ? enemiesOf(battle, me).filter(e => distance(center, e.pos) <= ability.area.radius && !terreno.escondido(battle, e, me)) : null;
  // Magias de área com dano também valem só contra invocações inimigas dentro da área
  const summonsInArea = ability.area && ability.damage ? enemySummons(battle, me).filter(s => summonDistance(s, center) <= ability.area.radius) : [];
  if (ability.area && !inArea.length && !summonsInArea.length) return stop(interaction, `Nenhum inimigo dentro da área de **${ability.name}** (${ability.area.radius} casas).`);
  // Checagem própria da habilidade antes de gastar mana (ex: a Cópia precisa de uma magia para copiar)
  const opts = { copyId: picks.copy ?? null };
  const blocked = ability.canUse?.(battle, me, foe, opts)
    ?? (ability.trap ? ash.motivoPlantar(battle, me, picks.cursor) : null); // alguém pode ter entrado na casa da armadilha
  if (blocked) return stop(interaction, blocked);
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
  // Magia escondida (armadilhas.js): o canal só fica sabendo que foi "algo em segredo"; o resto vai só para quem usou
  let secret = '';
  if (ability.hidden) {
    const r = ability.trap ? ash.plantar(battle, me, ability, picks.cursor) : { publico: ash.textoEscondido(me), privado: ability.use(battle, me, foe, opts) };
    lines.push(r.publico);
    secret = `\n${r.privado}`;
  } else if (ability.use) lines.push(ability.use(battle, me, foe, opts));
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
  // O chão das casas que a magia pegou (poça, chamas, árvore derrubada...): a mira, a área inteira ou a casa do alvo
  if (onEnemy) {
    const area = ability.area && !picks.cells
      ? Array.from({ length: battle.cols * battle.rows }, (_, i) => ({ col: i % battle.cols, row: Math.floor(i / battle.cols) }))
        .filter(c => distance(c, center) <= ability.area.radius && distance(c, me.pos) > 0)
      : null;
    lines.push(...terreno.aposMagia(battle, me, ability, picks.cells ?? area ?? (foe?.pos ? [foe.pos] : [])));
  }
  if (itemLine) lines.push(itemLine);
  const text = lines.join('\n') || `${me.name} usou **${ability.name}**.`;
  if (onEnemy) battle.ending = true;
  await answer(interaction, `✅ Você usou **${ability.name}**.${onEnemy ? ' Seu turno acabou.' : ''}${secret}`);
  // O GIF roda até o fim antes do resultado aparecer; enquanto isso os botões ficam travados
  return closeTurn(battle, async () => {
    await playAction(channel, me.name, ability.hidden ? ash.ESCONDIDA : ability); // escondida: sem nome e sem GIF
    if (battle.over) return;
    if (onEnemy) return passTurn(battle, [text, ...collectFallen(battle)].join('\n'));
    return battle.message.edit(asEdit(await panelPayload(battle, text)));
  });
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
  if (!canConfirm(battle, me, ability, choice.cursor, hits)) {
    const why = ability.trap ? require('./armadilhas').motivoPlantar(battle, me, choice.cursor) : 'Não há ninguém nessa mira.';
    return interaction.reply({ content: why, ephemeral: true });
  }
  choice.picks.cells = cells; // a partir daqui a mira está travada (clique duplo não usa duas vezes)
  choice.picks.cursor = choice.cursor;
  // Magias que agem numa pessoa só (ex: teleportar o inimigo) pegam quem está na casa mirada
  const main = hits.foes.find(e => distance(e.pos, choice.cursor) === 0) ?? hits.foes[0];
  if (main && ability.type !== 'attack' && !(ability.area && !ability.area.atTarget)) choice.picks.target = `p:${main.id}`;
  await interaction.update(aimClosed(`🎯 Mira de **${ability.name}** confirmada.`));
  return advance(interaction, battle, me);
}

// Botões do painel (`bt:atk`, `bt:bonus`), listas e perguntas (`ab:<escolha>:<pergunta>`) e botões da mira (`am:`)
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
    const rows = actionList(battle, me, arg, interaction.id);
    if (!rows) return fail('Você não tem nenhuma ação desse tipo para usar agora.');
    battle.turn.choice = { id: interaction.id, abilityId: null, picks: {} };
    return interaction.reply({ components: rows, ephemeral: true });
  }
  if (battle.turn.choice?.id !== arg) return fail('Essa escolha não vale mais. Clique de novo no botão do painel.');
  if (name === 'pick') battle.turn.choice.abilityId = interaction.values[0];
  else battle.turn.choice.picks[name] = interaction.values[0];
  return advance(interaction, battle, me);
}

module.exports = { handleActionMenu };
