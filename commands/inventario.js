// Mostra o inventário do jogador (só para ele): os itens agrupados por categoria, com a quantidade de cada um.
const { SlashCommandBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder } = require('discord.js');
const { EMBED_COLOR } = require('../src/combat/config');
const { getProfile } = require('../src/combat/profiles');
const { CATEGORIES, RARITIES, inventoryOf } = require('../src/combat/items');
const { equippedOf, usesLeft } = require('../src/combat/equipment');
const { siteUrl } = require('../src/web/links');
const { fmt, moneyOf } = require('../src/combat/economy');

const text = content => new TextDisplayBuilder().setContent(content);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('inventario')
    .setDescription('Mostra os itens do seu inventário'),

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const entries = inventoryOf(profile);
    const equipped = new Set(Object.values(equippedOf(profile)).map(i => i.id));
    const name = profile.name ?? interaction.member?.displayName ?? interaction.user.displayName;

    const container = new ContainerBuilder()
      .setAccentColor(EMBED_COLOR)
      .addTextDisplayComponents(text(`## 🎒 Inventário de ${name}`));

    if (!entries.length) {
      container.addTextDisplayComponents(text('*Seu inventário está vazio.*\nOs itens que você conseguir pelo caminho aparecem aqui.'));
    } else {
      for (const [catId, cat] of Object.entries(CATEGORIES)) {
        const list = entries.filter(e => e.item.category === catId);
        if (!list.length) continue;
        container
          .addSeparatorComponents(new SeparatorBuilder())
          .addTextDisplayComponents(text([
            `### ${cat.emoji} ${cat.name}`,
            ...list.map(({ item, qty }) => `${item.emoji ?? '•'} **${item.name}** ×${qty} ${RARITIES[item.rarity].emoji}${equipped.has(item.id) ? ' · **equipado**' : ''}${item.uses ? ` · ${usesLeft(profile, item.id)} uso(s)` : ''}${item.description ? `\n-# ${item.description}` : ''}`),
          ].join('\n')));
      }
      const total = entries.reduce((s, e) => s + e.qty, 0);
      container.addTextDisplayComponents(text(`-# ${total} ${total === 1 ? 'item' : 'itens'} no total · Saldo: ${fmt(moneyOf(profile))}`));
    }
    if (siteUrl()) container.addTextDisplayComponents(text(`-# Também no site: ${siteUrl()}/#/inventario`));

    return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  },
};
