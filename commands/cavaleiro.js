// /cavaleiro: o rank de Cavaleiro Mágico de uma pessoa, as estrelas dela, o esquadrão e quanto falta para subir.
// As telas e os botões ficam em src/merits/view.js; as regras dos ranks, em src/merits/ranks.js.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const view = require('../src/merits/view');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cavaleiro')
    .setDescription('Mostra o rank de Cavaleiro Mágico, as estrelas e o esquadrão de alguém')
    .addUserOption(o => o.setName('jogador').setDescription('De quem (padrão: você)')),

  async execute(interaction) {
    if (!interaction.guild) return interaction.reply({ content: 'Os Cavaleiros Mágicos só aparecem dentro do servidor.', flags: MessageFlags.Ephemeral });
    await interaction.deferReply();
    const user = interaction.options.getUser('jogador') ?? interaction.user;
    return interaction.editReply(await view.knightPage(interaction.guild, user.id));
  },
};
