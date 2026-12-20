// /x1: na fase do x1 do Exame de Admissão, o candidato escolhe quem quer enfrentar (o outro precisa aceitar). Só funciona durante essa fase.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('x1')
    .setDescription('Exame de Admissão: escolha quem você quer enfrentar no x1')
    .addUserOption(o => o.setName('oponente').setDescription('Quem você quer enfrentar').setRequired(true)),

  async execute(interaction) {
    const content = await require('../src/exame/dueloRun').choose(interaction);
    return interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },
};
