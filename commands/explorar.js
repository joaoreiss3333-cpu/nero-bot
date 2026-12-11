// Abre a sala de espera da masmorra deste canal (src/dungeon/run.js)
const { SlashCommandBuilder } = require('discord.js');
const { openLobby } = require('../src/dungeon/run');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('explorar')
    .setDescription('Explorar o mundo')
    .addSubcommand(s => s.setName('masmorra').setDescription('Forma um grupo para a masmorra deste canal')),

  execute: openLobby,
};
