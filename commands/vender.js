// Vende itens do inventário por moedas. Sem quantidade, vende a pilha inteira.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { inventoryOf } = require('../src/combat/items');
const { sell, sellPrice, fmt, moneyOf } = require('../src/combat/economy');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('vender')
    .setDescription('Vende itens do seu inventário')
    .addStringOption(o => o.setName('item').setDescription('O que vender').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (padrão: todos)').setMinValue(1)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(inventoryOf(getProfile(interaction.user.id)).filter(e => e.item.value)
      .map(({ item, qty }) => ({ name: `${item.emoji} ${item.name} ×${qty} (${sellPrice(item)} cada)`, value: item.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const r = sell(profile, interaction.options.getString('item'), interaction.options.getInteger('quantidade'));
    if (!r.ok) return interaction.reply({ content: r.reason, flags: MessageFlags.Ephemeral });
    save();
    return interaction.reply({
      content: `💰 Você vendeu ${r.item.emoji} **${r.item.name}** ×${r.qty} por **${fmt(r.total)}**. Saldo: **${fmt(moneyOf(profile))}**.`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
