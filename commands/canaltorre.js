const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { setSetting } = require('../src/settings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('canaltorre')
    .setDescription('Staff: define este canal como a Torre dos Grimórios (/cerimonia só funciona nele)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    setSetting('torreChannelId', interaction.channelId);
    return interaction.reply({ content: `✅ A Cerimônia dos Grimórios (\`/cerimonia\`) agora acontece em ${interaction.channel}.`, ephemeral: true });
  },
};
