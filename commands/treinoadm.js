// Staff: zera os treinos do dia (/treinar) para testar de novo. Sem escolher jogador, zera os seus.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { say } = require('../src/combat/ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('treinoadm')
    .setDescription('Staff: zera os treinos de hoje para testar de novo')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('De quem (vazio = você)')),

  async execute(interaction) {
    const alvo = interaction.options.getUser('jogador') ?? interaction.user;
    const profile = getProfile(alvo.id);
    delete profile.treino; // some o contador do dia: concentração e sombra voltam a ficar livres
    save();
    const quem = alvo.id === interaction.user.id ? 'Os seus treinos' : `Os treinos de **${alvo.displayName ?? alvo.username}**`;
    return interaction.reply(say(`🔄 ${quem} de hoje foram zerados: concentração e sombra estão livres de novo. Use \`/treinar\`.`, { ephemeral: true }));
  },
};
