// Monta o comando de uma loja de economy.SHOPS: sem item, mostra o que está à venda; com item, compra. Estoque ilimitado.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('./profiles');
const { getItem, RARITIES } = require('./items');
const { SHOPS, buy, fmt, moneyOf } = require('./economy');

module.exports = (shopId, description) => {
  const shop = SHOPS[shopId];
  return {
    data: new SlashCommandBuilder()
      .setName(shopId)
      .setDescription(description)
      .addStringOption(o => o.setName('item').setDescription(`O que comprar (sem escolher, mostra a ${shop.name.toLowerCase()})`).setAutocomplete(true))
      .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (padrão: 1)').setMinValue(1)),

    async autocomplete(interaction) {
      const typed = interaction.options.getFocused().toLowerCase();
      return interaction.respond(shop.stock.map(getItem)
        .map(i => ({ name: `${i.emoji} ${i.name} (${i.value} moedas)`, value: i.id }))
        .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
    },

    async execute(interaction) {
      if (shop.channel && interaction.channelId !== shop.channel) {
        return interaction.reply({ content: `${shop.emoji} A ${shop.name} fica em <#${shop.channel}>. Vá até lá para comprar.`, flags: MessageFlags.Ephemeral });
      }
      const profile = getProfile(interaction.user.id);
      const id = interaction.options.getString('item');
      if (id) {
        const r = buy(profile, id, interaction.options.getInteger('quantidade') ?? 1, shopId);
        if (!r.ok) return interaction.reply({ content: r.reason, flags: MessageFlags.Ephemeral });
        save();
        return interaction.reply({ content: `${shop.emoji} Você comprou ${r.item.emoji} **${r.item.name}** ×${r.qty} por **${fmt(r.total)}**. Saldo: **${fmt(moneyOf(profile))}**.`, flags: MessageFlags.Ephemeral });
      }
      const lines = shop.stock.map(getItem).map(i => `${i.emoji} **${i.name}** ${RARITIES[i.rarity].emoji} — ${fmt(i.value)}\n-# ${i.description}${i.food ? ` · devolve ${i.food.hunger} de fome` : ''}`);
      return interaction.reply({ content: `## ${shop.emoji} ${shop.name}\n-# Seu saldo: ${fmt(moneyOf(profile))} · use \`/${shopId} item:...\` para comprar · \`/vender\` para vender\n\n${lines.join('\n')}`, flags: MessageFlags.Ephemeral });
    },
  };
};
