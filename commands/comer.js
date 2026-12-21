// Come uma comida do inventário para recuperar a fome. Come só o necessário para encher.
const { SlashCommandBuilder } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { inventoryOf } = require('../src/combat/items');
const { eat, stateOf } = require('../src/combat/hunger');
const C = require('../src/combat/config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('comer')
    .setDescription('Come uma comida do seu inventário')
    .addStringOption(o => o.setName('comida').setDescription('O que comer').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantas (padrão: 1)').setMinValue(1)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(inventoryOf(getProfile(interaction.user.id)).filter(e => e.item.food)
      .map(({ item, qty }) => ({ name: `${item.emoji} ${item.name} ×${qty} (+${item.food.hunger})`, value: item.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const r = eat(profile, interaction.options.getString('comida'), interaction.options.getInteger('quantidade') ?? 1);
    if (!r.ok) return interaction.reply(fail(r.reason));
    save();
    require('../src/missions/eventos').registrar(interaction.user.id, 'comer'); // missões diárias/semanais
    return interaction.reply(say(`## 🍽️ Refeição
Você comeu ${r.item.emoji} **${r.item.name}** ×${r.eaten}: **+${r.gained}** de saciedade.
-# Saciedade: ${r.value}/${C.HUNGER_MAX} · ${stateOf(r.value).name}`));
  },
};
