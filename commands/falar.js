// /falar: o que o jogador diz ao NPC da conversa aberta no canal (a conversa abre pelo botão "Falar com…" do painel da missão).
const { SlashCommandBuilder } = require('discord.js');
const runtime = require('../src/missions/runtime');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('falar')
    .setDescription('Diga algo ao personagem com quem você está conversando numa missão')
    .addStringOption(o => o.setName('texto').setDescription('O que você diz (ou faz, entre **asteriscos**)').setRequired(true).setMaxLength(800)),
  async execute(interaction) {
    return runtime.falar(interaction, interaction.options.getString('texto'));
  },
};
