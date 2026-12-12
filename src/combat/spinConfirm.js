// Aviso antes de um spin que faria o jogador perder um grimório, uma linhagem ou um traço épico ou melhor.
// Botões: sp:<tipo>:ok:<jogador>:<id do que ele tem> e sp:<tipo>:no:<jogador>
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, TextDisplayBuilder, MessageFlags } = require('discord.js');
const { rarityHex } = require('./ceremony');

const PROTECTED = ['epico', 'lendario', 'mitico'];
const needsConfirm = rarity => PROTECTED.includes(rarity);

const KINDS = { grimorio: 'spingrimorio', linhagem: 'spinlinhagem', traco: 'spintraco' }; // tipo -> comando que faz o spin

const note = content => new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));

// `current`: o grimório ou a linhagem em risco ({ id, rarity }); `lines`: o texto do aviso
function askConfirm(interaction, kind, current, lines) {
  const userId = interaction.user.id;
  const container = note(lines.join('\n'))
    .setAccentColor(rarityHex(current.rarity))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`sp:${kind}:ok:${userId}:${current.id}`).setLabel('Rodar mesmo assim').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`sp:${kind}:no:${userId}`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
    ));
  return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 });
}

// Troca o aviso por um texto sem botões
const closeConfirm = (interaction, content) => interaction.update({ components: [note(content)], flags: MessageFlags.IsComponentsV2 });

function handleSpinButton(interaction) {
  const [, kind, action, userId, currentId] = interaction.customId.split(':');
  if (interaction.user.id !== userId) {
    return interaction.reply({ content: 'Só quem pediu o spin pode responder.', flags: MessageFlags.Ephemeral });
  }
  if (action === 'no') return closeConfirm(interaction, '❎ Spin cancelado. Nada mudou e o seu spin continua guardado.');
  return require(`../../commands/${KINDS[kind]}`).confirm(interaction, currentId);
}

// O sorteio responde ao comando com uma mensagem nova; quando vem do botão, ele ocupa o lugar do aviso
const deferSpin = interaction => (interaction.isButton?.() ? interaction.deferUpdate() : interaction.deferReply());

module.exports = { needsConfirm, askConfirm, closeConfirm, handleSpinButton, deferSpin };
