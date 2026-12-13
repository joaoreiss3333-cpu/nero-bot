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

async function smallMap(battle, aim) {
  const big = await loadImage(await renderMapImage(battle, { aim }));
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

  const tip = shape.kind === 'around' ? 'Este golpe sai em volta de você.' : 'Use as setas para mover a mira.';
  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(text(`### 🎯 ${ability.name}\n-# Golpe ${SHAPE_NAMES[shape.kind]}. ${tip}`))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://mira.jpg')))
    .addTextDisplayComponents(text(names.length ? `Vai atingir: ${names.join(', ')}` : 'Ninguém na área.'))
    .addActionRowComponents(...rows);

  return {
    components: [container],
    files: [new AttachmentBuilder(await smallMap(battle, { cells, cursor: shape.kind === 'around' ? null : cursor }), { name: 'mira.jpg' })],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  };
}

// Troca a janela da mira por uma frase (confirmada ou cancelada)
const aimClosed = message => ({
  components: [new ContainerBuilder().setAccentColor(EMBED_COLOR).addTextDisplayComponents(text(message))],
  attachments: [],
  flags: MessageFlags.IsComponentsV2,
});

module.exports = { aimPayload, aimClosed };
