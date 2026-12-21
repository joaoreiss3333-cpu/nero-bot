// /missoes: o painel de missões do jogador (História, Eventos, Em andamento e, aos poucos, as outras abas).
const { SlashCommandBuilder } = require('discord.js');
const hub = require('../src/missions/hub');

module.exports = {
  data: new SlashCommandBuilder().setName('missoes').setDescription('Veja e aceite missões, e acompanhe as que você está fazendo'),
  async execute(interaction) {
    return hub.abrir(interaction);
  },
};
