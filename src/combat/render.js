const {
  AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const { currentPlayer, findPlayer, checkStep, abilitiesOf, abilityCost, resourceLabel, reactionBlock, guardOptions, canAfford, enemiesOf } = require('./battle');
const { distance } = require('./grid');
const { describeEffects } = require('./effects');
const { renderMapImage, renderPanelImage } = require('./image');
const { EMBED_COLOR } = require('./config');

const btn = (id, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setStyle(style);
const spacer = id => btn(id).setLabel('·').setDisabled(true);

// Setas de movimento, "Ir para as ações" e encerrar turno. As setas só funcionam na fase de
// movimento; depois que as ações são liberadas elas ficam desativadas.
function controlRows(battle) {
  const cur = currentPlayer(battle);
  const arrow = (dir, emoji) => btn(`mv:${dir}`).setEmoji(emoji).setDisabled(!!checkStep(battle, cur, dir).error);
  const moving = battle.turn.phase === 'move';

  const rows = [
    new ActionRowBuilder().addComponents(
      spacer('sp1'), arrow('up', '⬆️'), spacer('sp2'),
      moving ? btn('act', ButtonStyle.Success).setLabel('Ir para as ações').setEmoji('⚔️') : spacer('sp3'),
    ),
    new ActionRowBuilder().addComponents(
      arrow('left', '⬅️'), arrow('down', '⬇️'), arrow('right', '➡️'),
      btn('end', ButtonStyle.Primary).setLabel('Encerrar turno').setEmoji('⏭️'),
    ),
  ];
  if (battle.hunt) { const hr = huntRow(battle, cur); if (hr.components.length) rows.push(hr); }
  return rows;
}

// Caçada: um botão por golpe do jogador. Fica apagado se o javali está longe, o golpe está em recarga ou falta recurso.
function huntRow(battle, me) {
  const foe = enemiesOf(battle, me)[0];
  const buttons = require('./hunt').huntAttacks(battle, me).map(a => {
    const far = !foe || distance(me.pos, foe.pos) > a.range;
    const blocked = battle.turn.attacked || far || !canAfford(me, a) || me.cooldowns[a.id] > 0;
    return btn(`hk:${a.id}`, ButtonStyle.Danger)
      .setLabel(`${a.name} (-${abilityCost(me, a)} ${resourceLabel(a)}${a.range > 1 ? `, alcance ${a.range}` : ''})`.slice(0, 80))
      .setDisabled(blocked);
  });
  return new ActionRowBuilder().addComponents(buttons);
}

// Botões com as reações que o defensor possui (desativadas se faltar energia)
function reactionRow(battle) {
  const defender = findPlayer(battle, battle.pending.defenderId);
  const buttons = abilitiesOf(defender, 'reaction').map(a =>
    btn(`react:${a.id}`, a.kind === 'dodge' ? ButtonStyle.Primary : ButtonStyle.Success)
      .setLabel(defender.cooldowns[a.id] > 0 ? `${a.name} (recarga: ${defender.cooldowns[a.id]})` : `${a.name} (-${abilityCost(defender, a)} ${resourceLabel(a)})`)
      .setEmoji(a.emoji)
      .setDisabled(!!reactionBlock(defender, a, battle.pending.attack)));
  buttons.push(btn('react:nenhuma').setLabel('Não reagir'));
  return new ActionRowBuilder().addComponents(buttons);
}

// Botões dos aliados que podem proteger o defensor (reações com `guardsAllies`); só o dono de cada botão pode usá-lo
function guardRow(battle) {
  const defender = findPlayer(battle, battle.pending.defenderId);
  const options = guardOptions(battle, defender, battle.pending.attack).slice(0, 5);
  if (!options.length) return null;
  return new ActionRowBuilder().addComponents(options.map(({ guardian, reaction }) =>
    btn(`guard:${guardian.id}:${reaction.id}`, ButtonStyle.Success)
      .setLabel(`${guardian.name}: ${reaction.name} (-${abilityCost(guardian, reaction)} ${resourceLabel(reaction)})`.slice(0, 80))
      .setEmoji(reaction.emoji)));
}

// Monta a mensagem do painel num container (Components V2): texto, as imagens (mapa e status, que
// ocupam a largura toda) e os botões, tudo dentro do mesmo bloco. Com `frozen` os botões não aparecem.
// Obs: mensagens V2 não aceitam `content` nem embeds, e não dá para mandar `components: []` (ficaria vazia).
async function panelPayload(battle, text = '', { frozen = false } = {}) {
  const placing = battle.phase === 'placement';
  let rows;
  if (battle.over || frozen) rows = [];
  else if (placing) rows = [new ActionRowBuilder().addComponents(
    btn('pl:open', ButtonStyle.Primary).setLabel('Escolher setor').setEmoji('📍'),
  )];
  else if (battle.pending) rows = [reactionRow(battle), guardRow(battle)].filter(Boolean);
  else if (currentPlayer(battle).npc) rows = []; // turno da criatura: o bot joga sozinho
  else rows = controlRows(battle);

  let title;
  if (battle.over) title = 'Batalha encerrada';
  else if (placing) title = 'Posicionamento';
  else if (battle.pending) title = `Reação de ${findPlayer(battle, battle.pending.defenderId).name}`;
  else title = `Turno de ${currentPlayer(battle).name}`;

  let footer = '';
  if (placing) footer = 'Clique em "Escolher setor" e digite onde você quer começar (ex: C3).';
  else if (battle.pending) footer = guardRow(battle) ? 'Escolha como reagir ao ataque, ou um aliado perto pode proteger você.' : 'Escolha como reagir ao ataque.';
  else if (!battle.over && currentPlayer(battle).npc) footer = `${currentPlayer(battle).name} está agindo...`;
  else if (!battle.over && battle.hunt) footer = 'Ande com as setas (2 casas por turno) e escolha um golpe: ele ataca e encerra o seu turno. Golpes apagados estão fora de alcance.';
  else if (!battle.over) {
    footer = battle.turn.phase === 'move'
      ? 'Movimente-se com as setas e clique em "Ir para as ações" para atacar ou usar uma ação bônus.'
      : 'Use /habilidade para atacar ou usar uma ação bônus.';
  }

  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text ? `## ${title}\n${text}` : `## ${title}`))
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://mapa.png')),
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://painel.png')),
    );
  // Efeitos ativos de cada jogador (só aparece se alguém tiver algum)
  const active = battle.phase === 'combat' ? battle.players.filter(p => p.hp > 0 && describeEffects(p)) : [];
  if (active.length) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      active.map(p => `**${p.name}:** ${describeEffects(p)}`).join('\n'),
    ));
  }
  if (footer) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));
  if (rows.length) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addActionRowComponents(...rows);
  }

  const [mapPng, panelPng] = await Promise.all([renderMapImage(battle), renderPanelImage(battle)]);
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    files: [new AttachmentBuilder(mapPng, { name: 'mapa.png' }), new AttachmentBuilder(panelPng, { name: 'painel.png' })],
  };
}

// Ao editar uma mensagem existente, `attachments: []` faz as imagens novas substituírem as antigas;
// `content` e `embeds` vazios limpam o que a mensagem tinha antes (ex: o convite do desafio)
const asEdit = payload => ({ ...payload, content: '', embeds: [], attachments: [] });

module.exports = { panelPayload, asEdit };
