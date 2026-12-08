// A loja: sem item, mostra o que está à venda; com item, compra. Estoque ilimitado.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { getItem, RARITIES } = require('../src/combat/items');
const { SHOP, buy, fmt, moneyOf } = require('../src/combat/economy');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('loja')
    .setDescription('Veja o que a loja vende ou compre um item')
    .addStringOption(o => o.setName('item').setDescription('O que comprar (sem escolher, mostra a loja)').setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (padrão: 1)').setMinValue(1)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(SHOP.map(getItem)
      .map(i => ({ name: `${i.emoji} ${i.name} (${i.value} moedas)`, value: i.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const id = interaction.options.getString('item');
    if (id) {
      const r = buy(profile, id, interaction.options.getInteger('quantidade') ?? 1);
      if (!r.ok) return interaction.reply({ content: r.reason, flags: MessageFlags.Ephemeral });
      save();
      return interaction.reply({ content: `🛒 Você comprou ${r.item.emoji} **${r.item.name}** ×${r.qty} por **${fmt(r.total)}**. Saldo: **${fmt(moneyOf(profile))}**.`, flags: MessageFlags.Ephemeral });
    }
    const lines = SHOP.map(getItem).map(i => `${i.emoji} **${i.name}** ${RARITIES[i.rarity].emoji} — ${fmt(i.value)}\n-# ${i.description}`);
    return interaction.reply({ content: `## 🛒 Loja\n-# Seu saldo: ${fmt(moneyOf(profile))} · use \`/loja item:...\` para comprar · \`/vender\` para vender\n\n${lines.join('\n')}`, flags: MessageFlags.Ephemeral });
  },
};
