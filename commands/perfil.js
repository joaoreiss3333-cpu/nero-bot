const {
  SlashCommandBuilder, MessageFlags, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const { EMBED_COLOR } = require('../src/combat/config');
const { getProfile } = require('../src/combat/profiles');
const { profileAttachment } = require('../src/combat/profileView');

// Mensagem do perfil numa das duas páginas: 'personagem' (atributos físicos) ou 'grimorio' (atributos mágicos).
// O botão troca de página e leva o id do dono do perfil (customId pf:<página>:<id>).
async function profileMessage(user, member, view) {
  const other = view === 'grimorio'
    ? new ButtonBuilder().setCustomId(`pf:personagem:${user.id}`).setLabel('Personagem').setEmoji('👤').setStyle(ButtonStyle.Secondary)
    : new ButtonBuilder().setCustomId(`pf:grimorio:${user.id}`).setLabel('Grimório').setEmoji('📖').setStyle(ButtonStyle.Primary);
  const container = new ContainerBuilder()
    .setAccentColor(EMBED_COLOR)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://perfil.png')))
    .addActionRowComponents(new ActionRowBuilder().addComponents(other));
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    files: [await profileAttachment(user, member, view)],
  };
}

// Botões "Grimório" / "Personagem" do /perfil: qualquer um pode trocar a página que está vendo
async function handleProfileButton(interaction) {
  const [, view, userId] = interaction.customId.split(':');
  await interaction.deferUpdate(); // desenhar a imagem pode passar de 3s
  const user = await interaction.client.users.fetch(userId);
  const member = await interaction.guild?.members.fetch({ user: userId, force: true }).catch(() => null); // cargos atuais (esquadrão)
  return interaction.editReply({ ...await profileMessage(user, member, view === 'grimorio' ? 'grimorio' : 'personagem'), attachments: [] });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('perfil')
    .setDescription('Mostra o perfil de um personagem (e a página do grimório, pelo botão)')
    .addUserOption(o => o.setName('jogador').setDescription('De quem (padrão: você)')),

  async execute(interaction) {
    await interaction.deferReply(); // baixar as imagens e desenhar pode passar de 3s
    const user = interaction.options.getUser('jogador') ?? interaction.user;
    const member = user.id === interaction.user.id ? interaction.member : interaction.options.getMember('jogador'); // vem com os cargos atuais
    if (!getProfile(user.id).name) {
      const msg = user.id === interaction.user.id
        ? 'Você ainda não tem um perfil. Crie a sua ficha com `/ficha` primeiro.'
        : `${user.displayName} ainda não criou a ficha.`;
      return interaction.editReply({ content: msg });
    }
    return interaction.editReply(await profileMessage(user, member, 'personagem'));
  },

  handleProfileButton,
};
