// /procurar: as missões que se pegam neste canal (um NPC do local, ou o mural do CT do seu esquadrão).
const { SlashCommandBuilder } = require('discord.js');
const procurar = require('../src/missions/procurar');

module.exports = {
  data: new SlashCommandBuilder().setName('procurar').setDescription('Veja as missões que dá para pegar neste lugar (NPC do local ou mural do seu esquadrão)'),
  async execute(interaction) {
    return procurar.abrir(interaction);
  },
};
