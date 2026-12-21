// /treinar: o campo de treino. Duas formas de ganhar um pouco de XP fora das masmorras e das missões: concentração e sombra (src/treino).
const { SlashCommandBuilder } = require('discord.js');
const { menuPayload } = require('../src/treino/menu');

module.exports = {
  data: new SlashCommandBuilder().setName('treinar').setDescription('Treine para ganhar um pouco de XP (concentração ou sombra)'),

  async execute(interaction) {
    return interaction.reply(menuPayload(interaction.user.id));
  },
};
