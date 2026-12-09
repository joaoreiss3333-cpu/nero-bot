// Guarda no inventário o que está num espaço de equipamento.
const { SlashCommandBuilder } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { inAnyBattle } = require('../src/combat/battle');
const { SLOTS, unequip } = require('../src/combat/equipment');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('desequipar')
    .setDescription('Tira um equipamento')
    .addStringOption(o => o.setName('espaco').setDescription('Qual espaço esvaziar').setRequired(true)
      .addChoices(...Object.entries(SLOTS).map(([value, name]) => ({ name, value })))),

  async execute(interaction) {
    if (inAnyBattle(interaction.user.id)) return interaction.reply(fail('Você não pode trocar de equipamento no meio de uma batalha.'));
    const profile = getProfile(interaction.user.id);
    const item = unequip(profile, interaction.options.getString('espaco'));
    if (!item) return interaction.reply(fail('Não há nada equipado nesse espaço.'));
    save();
    return interaction.reply(say(`${item.emoji} **${item.name}** voltou para o inventário.`));
  },
};
