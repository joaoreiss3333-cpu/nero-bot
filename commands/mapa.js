// /mapa: mostra, num container, o nome do local e o cenário de luta do canal com as estruturas do terreno (terreno.js).
// Canal sem cenário próprio mostra o mapa padrão da batalha.
const {
  SlashCommandBuilder, MessageFlags, AttachmentBuilder, ContainerBuilder, TextDisplayBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { EMBED_COLOR } = require('../src/combat/config');
const { desenharCenario } = require('../src/combat/terrenoArte');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mapa')
    .setDescription('Mostra o cenário de luta deste canal'),

  async execute(interaction) {
    await interaction.deferReply();
    const imagem = await desenharCenario(interaction.channelId);
    const container = new ContainerBuilder().setAccentColor(EMBED_COLOR)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# 🗺️ ${interaction.channel?.name ?? 'Mapa'}`))
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://mapa.jpg')));
    return interaction.editReply({
      components: [container], flags: MessageFlags.IsComponentsV2,
      files: [new AttachmentBuilder(imagem, { name: 'mapa.jpg' })], allowedMentions: { parse: [] },
    });
  },
};
