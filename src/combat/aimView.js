// A janelinha da mira, que só quem está atacando vê: o mapa com as casas do golpe em vermelho, quem vai ser
// atingido, as setas para mover a mira e os botões de confirmar e cancelar.
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { shapeOf, SHAPE_NAMES, cellsFor, hitsIn, canConfirm, moveCursor } = require('./aim');
const { renderMapImage } = require('./image');
const { EMBED_COLOR } = require('./config');

const WIDTH = 640;

// `viewer`: quem vai ver a imagem (as armadilhas de cinzas que ele enxerga aparecem)
async function smallMap(battle, aim, viewer = null) {
  const big = await loadImage(await renderMapImage(battle, { aim, viewer }));
  const canvas = createCanvas(WIDTH, Math.round((big.height * WIDTH) / big.width));
  canvas.getContext('2d').drawImage(big, 0, 0, canvas.width, canvas.height);
  return canvas.toBuffer('image/jpeg', 85);
}

const text = content => new TextDisplayBuilder().setContent(content);

async function aimPayload(battle, me, ability) {
  const { id, cursor } = battle.turn.choice;
  const shape = shapeOf(ability);
  const cells = cellsFor(battle, me, ability, cursor);
  const hits = hitsIn(battle, me, cells);
  const ok = canConfirm(battle, me, ability, cursor, hits);
  // Na explosão com respingo, quem está fora da casa mirada (contorno dourado) leva só uma parte do dano
  const weak = pos => (shape.kind === 'burst' && ability.splash && ability.type === 'attack' && (pos.col !== cursor.col || pos.row !== cursor.row)
    ? ` — só ${Math.round(ability.splash.share * 100)}% do dano` : '');
  const names = [
    ...hits.foes.map(e => `**${e.name}** (❤️ ${e.hp}/${e.maxHp})${weak(e.pos)}`),
    ...hits.summons.map(s => `**${s.name}** (invocação, ❤️ ${s.hp}/${s.maxHp})`),
  ];

  const btn = (action, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`am:${id}:${action}`).setStyle(style);
  const arrow = (dir, emoji) => btn(dir).setEmoji(emoji).setDisabled(!moveCursor(battle, me, ability, cursor, dir));
  const spacer = n => btn(`sp${n}`).setLabel('·').setDisabled(true);
  const confirm = btn('ok', ButtonStyle.Success).setLabel('Confirmar').setEmoji('✅').setDisabled(!ok);
  const cancel = btn('no', ButtonStyle.Danger).setLabel('Cancelar').setEmoji('✖️');

  const rows = shape.kind === 'around'
    ? [new ActionRowBuilder().addComponents(confirm, cancel)]
    : [
      new ActionRowBuilder().addComponents(spacer(1), arrow('up', '⬆️'), spacer(2), confirm),
      new ActionRowBuilder().addComponents(arrow('left', '⬅️'), arrow('down', '⬇️'), arrow('right', '➡️'), cancel),
    ];

  const tip = shape.kind === 'around' ? 'Não precisa mirar.' : 'Use as setas para mover a mira.';
  // Armadilha de cinzas: a mira escolhe a casa onde ela fica escondida (os círculos cinza são as que você já plantou)
  const trapWhy = ability.trap && require('./armadilhas').motivoPlantar(battle, me, cursor);
  const header = ability.trap
    ? `### 🪤 ${ability.name}\n-# Escolha a casa onde a armadilha fica escondida. Só você vê este mapa.`
    : `### 🎯 ${ability.name}\n-# Golpe ${SHAPE_NAMES[shape.kind]}. ${tip}`;
  const footer = ability.trap
    ? (trapWhy ?? 'A armadilha fica nesta casa. Quem pisar nela dispara.')
    : names.length ? `Vai atingir: ${names.join(', ')}` : 'Ninguém na área.';
  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(text(header))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://mira.jpg')))
    .addTextDisplayComponents(text(footer))
    .addActionRowComponents(...rows);

  return {
    components: [container],
    files: [new AttachmentBuilder(await smallMap(battle, { cells, cursor: shape.kind === 'around' ? null : cursor }, me), { name: 'mira.jpg' })],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  };
}

// Troca a janela da mira por uma frase (confirmada ou cancelada)
const aimClosed = message => ({
  components: [new ContainerBuilder().setAccentColor(EMBED_COLOR).addTextDisplayComponents(text(message))],
  attachments: [],
  flags: MessageFlags.IsComponentsV2,
});

// Botão Armadilhas do painel: o mapa com as armadilhas de cinzas que `me` enxerga (as dele e as de quem o tocou com a
// Revelação do Covarde), numa mensagem que só ele vê
async function trapsView(battle, me) {
  const ash = require('./armadilhas');
  const traps = ash.visiveisPara(battle, me);
  const wards = Object.keys(me.wards ?? {}).map(id => require('./battle').abilityOf(me, id)?.name).filter(Boolean);
  const nameOf = id => battle.players.find(p => p.id === id)?.name ?? '?';
  const lines = traps.length
    ? traps.map(t => `🪤 **${t.name}**${t.ownerId === me.id ? '' : ` (de ${nameOf(t.ownerId)})`}`)
    : ['Você não enxerga nenhuma armadilha de cinzas no campo.'];
  if (wards.length) lines.push(`🔘 Círculo armado em você: ${wards.map(n => `**${n}**`).join(', ')}`);
  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(text('### 🪤 Armadilhas de cinzas\n-# Só você vê esta mensagem.'))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://armadilhas.jpg')))
    .addTextDisplayComponents(text(lines.join('\n')));
  return {
    components: [container],
    files: [new AttachmentBuilder(await smallMap(battle, null, me), { name: 'armadilhas.jpg' })],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  };
}

module.exports = { aimPayload, aimClosed, trapsView };
