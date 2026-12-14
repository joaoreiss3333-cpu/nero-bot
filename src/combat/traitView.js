// Mensagens do Discord sobre traços (usadas pelo /traco e pelo /spintraco)
const { AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder } = require('discord.js');
const C = require('./config');
const T = require('./traits');
const { renderTrait, rarityHex } = require('./ceremony');
const { deferSpin } = require('./spinConfirm');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));

const traitText = t => [
  `💎 **Raridade:** ${T.RARITIES[t.rarity].name} (${T.chanceText(t.rarity)} de chance)`,
  `-# ${t.flavor}`,
  ...t.effects.map(e => `✨ ${e}`),
].join('\n');

function resultContainer(t, title, image, extra = []) {
  const container = new ContainerBuilder().setAccentColor(rarityHex(t.rarity)).addTextDisplayComponents(text(title));
  if (image) container.addMediaGalleryComponents(gallery(image)).addSeparatorComponents(new SeparatorBuilder());
  return container.addTextDisplayComponents(text([traitText(t), ...extra].join('\n')));
}

// Mostra o traço que alguém já tem
function showTrait(interaction, t, name) {
  const file = T.iconPath(t.id);
  const container = resultContainer(t, `# ✨ Traço ${t.name}\nUma qualidade de **${name}**.`, file && 'attachment://traco.png');
  return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [new AttachmentBuilder(file, { name: 'traco.png' })] : [] });
}

// A roleta e o resultado de um sorteio já salvo na ficha
async function revealTrait(interaction, t, { intro, headline, extra = [] }) {
  try {
    await deferSpin(interaction);
    const { gif, png } = await renderTrait(t);
    const roulette = new ContainerBuilder().setAccentColor(0xe8c97a)
      .addTextDisplayComponents(text(intro))
      .addMediaGalleryComponents(gallery('attachment://sorteio.gif'));
    await interaction.editReply({ components: [roulette], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })] });
    await sleep(C.CEREMONY_SPIN_MS);
    const container = resultContainer(t, headline, 'attachment://traco.png', extra);
    await interaction.editReply({ components: [container], files: [new AttachmentBuilder(png, { name: 'traco.png' })], attachments: [] });
  } catch (err) {
    console.error('Falha no sorteio de traço:', err);
    // O sorteio já foi salvo: avisa o resultado mesmo sem a animação
    await interaction.editReply({
      components: [resultContainer(t, headline, null, extra)], flags: MessageFlags.IsComponentsV2, files: [], attachments: [],
    }).catch(() => {});
  }
}

module.exports = { traitText, showTrait, revealTrait };
