const {
  AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const { currentPlayer, findPlayer, checkStep, abilitiesOf, abilityCost, resourceLabel, reactionBlock, guardOptions, recoverBlocker, fleeLeader, sideOf } = require('./battle');
const { describeEffects, getMods } = require('./effects');
const { actionRow, iconOf } = require('./actionMenu');
const { renderMapImage, renderPanelImage } = require('./image');
const { EMBED_COLOR } = require('./config');
const { getAbility } = require('./abilities');

const btn = (id, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setStyle(style);
const spacer = id => btn(id).setLabel('·').setDisabled(true);

// Setas de movimento, os botões de Ação Ofensiva e Ação Bônus e, embaixo, Recuperar, Fugir e Encerrar turno.
// As setas só funcionam enquanto há movimento; a primeira ação fecha o movimento.
function controlRows(battle) {
  const cur = currentPlayer(battle);
  const arrow = (dir, emoji) => btn(`mv:${dir}`).setEmoji(emoji).setDisabled(!!checkStep(battle, cur, dir).error);

  return [
    new ActionRowBuilder().addComponents(spacer('sp1'), arrow('up', '⬆️'), spacer('sp2')),
    new ActionRowBuilder().addComponents(arrow('left', '⬅️'), arrow('down', '⬇️'), arrow('right', '➡️')),
    actionRow(battle),
    new ActionRowBuilder().addComponents(
      btn('rec').setLabel('Recuperar').setEmoji('🔷').setDisabled(!!recoverBlocker(battle, cur)),
      // Só quem lidera o grupo tenta fugir, e isso gasta o turno
      btn('flee').setLabel('Fugir').setEmoji('🚪').setDisabled(cur.id !== fleeLeader(battle, cur)),
      btn('end', ButtonStyle.Primary).setLabel('Encerrar turno').setEmoji('⏭️'),
      // Armadilhas de cinzas: aparece sempre que alguém da luta tem magias de armadilha (aparecer só com armadilha
      // plantada entregaria o segredo). Qualquer um clica; cada um vê só as que enxerga.
      ...(battle.players.some(p => p.abilities?.some(id => getAbility(id)?.hidden))
        ? [btn('trp').setLabel('Armadilhas').setEmoji('🪤')] : []),
    ),
  ];
}

// Botões com as reações que o defensor possui (desativadas se faltar energia)
function reactionRow(battle) {
  const defender = findPlayer(battle, battle.pending.defenderId);
  const buttons = abilitiesOf(defender, 'reaction').map(a =>
    btn(`react:${a.id}`, a.kind === 'dodge' ? ButtonStyle.Primary : ButtonStyle.Success)
      .setLabel(defender.cooldowns[a.id] > 0 ? `${a.name} (recarga: ${defender.cooldowns[a.id]})` : `${a.name} (-${abilityCost(defender, a)} ${resourceLabel(a)})`)
      .setEmoji(iconOf(a))
      .setDisabled(!!reactionBlock(defender, a, battle.pending.attack)));
  buttons.push(btn('react:nenhuma').setLabel('Não reagir'));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  return rows;
}

// Botões dos aliados que podem proteger o defensor (reações com `guardsAllies`); só o dono de cada botão pode usá-lo
function guardRow(battle) {
  const defender = findPlayer(battle, battle.pending.defenderId);
  const options = guardOptions(battle, defender, battle.pending.attack).slice(0, 5);
  if (!options.length) return null;
  return new ActionRowBuilder().addComponents(options.map(({ guardian, reaction }) =>
    btn(`guard:${guardian.id}:${reaction.id}`, ButtonStyle.Success)
      .setLabel(`${guardian.name}: ${reaction.name} (-${abilityCost(guardian, reaction)} ${resourceLabel(reaction)})`.slice(0, 80))
      .setEmoji(iconOf(reaction))));
}

// Monta a mensagem do painel num container (Components V2): texto, as imagens (mapa e status, que
// ocupam a largura toda) e os botões, tudo dentro do mesmo bloco. Com `frozen` os botões não aparecem.
// Na vez de um jogador (agir ou reagir), ele é mencionado fora do container; `mention: false` desliga.
// Obs: mensagens V2 não aceitam `content` nem embeds, e não dá para mandar `components: []` (ficaria vazia).
async function panelPayload(battle, text = '', { frozen = false, mention = true } = {}) {
  const placing = battle.phase === 'placement';
  let rows;
  if (battle.over || frozen) rows = [];
  else if (placing) rows = [new ActionRowBuilder().addComponents(
    btn('pl:open', ButtonStyle.Primary).setLabel('Escolher setor').setEmoji('📍'),
  )];
  else if (battle.pending) rows = [...reactionRow(battle), guardRow(battle)].filter(Boolean);
  else if (currentPlayer(battle).npc) rows = []; // turno da criatura: o bot joga sozinho
  else rows = controlRows(battle);

  let title;
  if (battle.over) title = 'Batalha encerrada';
  else if (placing) title = 'Posicionamento';
  else if (battle.pending) title = `Reação de ${findPlayer(battle, battle.pending.defenderId).name}`;
  else title = `Turno de ${currentPlayer(battle).name}`;

  let footer = '';
  if (placing) footer = 'Clique em "Escolher setor" e digite onde quer começar, do seu lado da linha.';
  else if (battle.pending) footer = guardRow(battle) ? 'Escolha como reagir ao ataque, ou um aliado perto pode proteger você.' : 'Escolha como reagir ao ataque.';
  else if (!battle.over && currentPlayer(battle).npc) footer = `${currentPlayer(battle).name} está agindo...`;
  else if (!battle.over) {
    footer = battle.turn.phase === 'move'
      ? 'Movimente-se com as setas e escolha sua ação. A ofensiva encerra o turno: use a bônus antes.'
      : 'Use a ação ofensiva (ela encerra o turno) ou clique em Encerrar turno.';
  }

  // Posicionamento: quem começa de cada lado da linha do meio
  if (placing) {
    const sides = [0, 1].map(team => {
      const side = sideOf(battle, team);
      const names = battle.players.filter(p => p.team === team).map(p => `**${p.name}**`).join(', ');
      return `${team === 0 ? '⬅️' : '➡️'} Lado ${side.name} (colunas ${side.letters}): ${names}`;
    });
    text = [text, ...sides].filter(Boolean).join('\n');
  }

  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text ? `## ${title}\n${text.slice(0, 2500)}` : `## ${title}`))
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://mapa.jpg')),
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://painel.jpg')),
    );
  // Efeitos ativos de cada jogador (só aparece se alguém tiver algum)
  const active = battle.phase === 'combat' ? battle.players.filter(p => p.hp > 0 && describeEffects(p)) : [];
  if (active.length) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      active.map(p => `**${p.name}:** ${describeEffects(p)}`).join('\n'),
    ));
  }
  // Masmorra: as criaturas não têm cartão no painel, então a vida delas vai escrita aqui
  const creatures = battle.dungeon || battle.shadow ? battle.players.filter(p => p.npc && p.hp > 0) : [];
  if (creatures.length) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `**Inimigos:** ${creatures.map(p => `${p.name} (❤️ ${p.hp}/${p.maxHp}${p.maxMana > 0 ? ` · 🔷 ${p.mana}/${p.maxMana}` : ''})`).join(' • ')}`,
    ));
  }
  if (footer) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));
  if (rows.length) {
    container.addSeparatorComponents(new SeparatorBuilder());
    container.addActionRowComponents(...rows);
  }

  // De quem é a vez agora (criaturas e quem está Atordoado não são chamados)
  let turn = null;
  if (mention && !frozen && !battle.over && !placing) {
    const who = battle.pending ? findPlayer(battle, battle.pending.defenderId) : currentPlayer(battle);
    if (!who.npc && (battle.pending || !getMods(who).skipTurn)) turn = who;
  }
  const call = turn && new TextDisplayBuilder().setContent(`<@${turn.id}>, ${battle.pending ? 'é a sua vez de reagir!' : 'é o seu turno!'}`);

  require('./terreno').arrumar(battle); // ninguém começa em cima de uma parede (posições postas direto: caçada, missões...)
  const [mapJpg, panelJpg] = await Promise.all([renderMapImage(battle), renderPanelImage(battle)]);
  return {
    components: call ? [call, container] : [container],
    allowedMentions: { users: turn ? [turn.id] : [] },
    flags: MessageFlags.IsComponentsV2,
    files: [new AttachmentBuilder(mapJpg, { name: 'mapa.jpg' }), new AttachmentBuilder(panelJpg, { name: 'painel.jpg' })],
  };
}

// Ao editar uma mensagem existente, `attachments: []` faz as imagens novas substituírem as antigas;
// `content` e `embeds` vazios limpam o que a mensagem tinha antes (ex: o convite do desafio)
const asEdit = payload => ({ ...payload, content: '', embeds: [], attachments: [] });

module.exports = { panelPayload, asEdit };
