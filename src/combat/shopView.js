// Telas da loja (container com botões): vitrine -> produto (quantidade) -> compra feita.
// customId dos botões: sh:<loja>:<ação>:<jogador>:<item>:<quantidade>   (ações: home, view, qty, buy)
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, SeparatorBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('./profiles');
const { getItem, RARITIES } = require('./items');
const { SHOPS, buy, fmt, moneyOf } = require('./economy');
const { text, view } = require('./ui');
const { EMBED_COLOR } = require('./config');

const MAX_QTY = 99;
const id = (shop, action, user, item = '', qty = 1) => `sh:${shop}:${action}:${user}:${item}:${qty}`;
const button = (customId, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const header = shop => `## ${shop.emoji} ${shop.name}\n${shop.vendor.emoji} **${shop.vendor.name}**`;
const maxQtyOf = item => Math.min(MAX_QTY, item.maxStack ?? MAX_QTY);

// Vitrine: boas-vindas do vendedor e um produto por linha, cada um com seu botão
function storefront(shopId, profile, userId) {
  const shop = SHOPS[shopId];
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(text(`${header(shop)}\n*${shop.vendor.greeting}*`))
    .addSeparatorComponents(new SeparatorBuilder());
  for (const item of shop.stock.map(getItem)) {
    const extra = item.food ? ` · sacia ${item.food.hunger}` : '';
    c.addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(text(`${item.emoji} **${item.name}** ${RARITIES[item.rarity].emoji}\n${item.description}\n-# ${fmt(item.value)}${extra}`))
      .setButtonAccessory(button(id(shopId, 'view', userId, item.id), 'Comprar', ButtonStyle.Primary)));
  }
  return c.addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(`-# Seu saldo: ${fmt(moneyOf(profile))} · para vender use \`/vender\``));
}

// Tela de um produto: o vendedor comenta, o jogador escolhe a quantidade e confirma
function productView(shopId, profile, userId, itemId, qty) {
  const shop = SHOPS[shopId];
  const item = getItem(itemId);
  const max = maxQtyOf(item);
  qty = Math.max(1, Math.min(max, qty));
  const total = item.value * qty;
  const money = moneyOf(profile);
  const poor = total > money;
  const have = profile.inventory?.[itemId] ?? 0;
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR)
    .addTextDisplayComponents(text(`${header(shop)}\n*${shop.vendor.ask}*`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text([
      `${item.emoji} **${item.name}** ${RARITIES[item.rarity].emoji} *${RARITIES[item.rarity].name}*`,
      item.description + (item.food ? ` Sacia ${item.food.hunger} de fome.` : ''),
      `-# Preço: ${fmt(item.value)} cada · você tem ${have}`,
    ].join('\n')))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(`**Quantidade: ${qty}** · Total: **${fmt(total)}**${poor ? ' ❌ moedas insuficientes' : ''}\n-# Seu saldo: ${fmt(money)}`))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      button(id(shopId, 'qty', userId, itemId, qty - 5), '−5').setDisabled(qty <= 1),
      button(id(shopId, 'qty', userId, itemId, qty - 1), '−1').setDisabled(qty <= 1),
      button(id(shopId, 'qty', userId, itemId, qty + 1), '+1').setDisabled(qty >= max),
      button(id(shopId, 'qty', userId, itemId, qty + 5), '+5').setDisabled(qty >= max),
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      button(id(shopId, 'buy', userId, itemId, qty), `Comprar ×${qty}`, ButtonStyle.Success).setDisabled(poor),
      button(id(shopId, 'home', userId), 'Voltar à vitrine'),
    ));
  return c;
}

// Depois da compra: agradecimento, resumo e como seguir
function boughtView(shopId, profile, userId, r) {
  const shop = SHOPS[shopId];
  return new ContainerBuilder().setAccentColor(0x2ecc71)
    .addTextDisplayComponents(text(`${header(shop)}\n*${shop.vendor.thanks}*`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(text(`✅ Você comprou ${r.item.emoji} **${r.item.name}** ×${r.qty} por **${fmt(r.total)}**.\n-# Seu saldo: ${fmt(moneyOf(profile))}`))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      button(id(shopId, 'view', userId, r.item.id), 'Comprar mais', ButtonStyle.Primary),
      button(id(shopId, 'home', userId), 'Voltar à vitrine'),
    ));
}

// Botões da loja. Só quem abriu a vitrine mexe nela.
async function handleShopButton(interaction) {
  const [, shopId, action, userId, itemId, qtyRaw] = interaction.customId.split(':');
  if (interaction.user.id !== userId) {
    return interaction.reply({ content: 'Essa vitrine é de outra pessoa. Use o comando para abrir a sua.', flags: MessageFlags.Ephemeral });
  }
  if (!SHOPS[shopId]) return;
  const profile = getProfile(userId);
  const qty = parseInt(qtyRaw, 10) || 1;
  if (action === 'home') return interaction.update(view(storefront(shopId, profile, userId)));
  if (action === 'view' || action === 'qty') return interaction.update(view(productView(shopId, profile, userId, itemId, qty)));
  if (action === 'buy') {
    const r = buy(profile, itemId, qty, shopId);
    if (!r.ok) return interaction.reply({ content: r.reason, flags: MessageFlags.Ephemeral });
    save();
    require('../missions/eventos').registrar(userId, 'compra'); // missões diárias/semanais
    return interaction.update(view(boughtView(shopId, profile, userId, r)));
  }
}

module.exports = { storefront, handleShopButton };
