// Viaja de um lugar do mapa para outro (src/viagem). Cada jogador só enxerga os canais do lugar onde está.
const { SlashCommandBuilder } = require('discord.js');
const { fail } = require('../src/combat/ui');

module.exports = {
  data: new SlashCommandBuilder().setName('viajar').setDescription('Viaja para outro lugar do mapa'),
  async execute(interaction) {
    if (!interaction.guild) return interaction.reply(fail('Use este comando dentro do servidor.'));
    return require('../src/viagem/tela').abrir(interaction);
  },
};
