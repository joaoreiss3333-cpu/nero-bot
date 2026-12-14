// Equipa armas, acessórios e roupas. O comando mostra o que está equipado e um botão por espaço; o botão abre o menu
// com os itens daquele espaço, cada um com o seu ícone (a lista de autocompletar do Discord não aceita ícone próprio).
// customId: eq:<ação>:<jogador>:<espaço>:<página>   (ações: slot, pick)
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const { box, view, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { inventoryOf, getItem, RARITIES } = require('../src/combat/items');
const { inAnyBattle } = require('../src/combat/battle');
const { SLOTS, equip, equippedOf } = require('../src/combat/equipment');
const { itemIcon } = require('../src/combat/emojiSkin');

const PER_PAGE = 25; // o máximo de um menu do Discord
const order = Object.keys(RARITIES);

// Itens do jogador para um espaço, dos mais raros aos mais comuns
const itemsFor = (profile, slot) => inventoryOf(profile).map(e => e.item).filter(i => i.slot === slot)
  .sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity));

const summary = profile => {
  const equipped = equippedOf(profile);
  return Object.entries(SLOTS)
    .map(([slot, name]) => `**${name}:** ${equipped[slot] ? `${equipped[slot].emoji} ${equipped[slot].name}` : '*vazio*'}`)
    .join('\n');
};

// `slot`: o espaço com o menu aberto (nenhum = só os botões). `notice`: o que acabou de ser equipado.
function screen(profile, userId, { slot, page = 0, notice } = {}) {
  const equipped = equippedOf(profile);
  const container = box([notice, `## 🎒 Seu equipamento\n${summary(profile)}`, '-# Escolha o espaço para ver os seus itens.']);
  container.addActionRowComponents(new ActionRowBuilder().addComponents(Object.entries(SLOTS).map(([id, name]) => new ButtonBuilder()
    .setCustomId(`eq:slot:${userId}:${id}:0`)
    .setLabel(name)
    .setStyle(id === slot ? ButtonStyle.Primary : ButtonStyle.Secondary)
    .setDisabled(!itemsFor(profile, id).length))));

  const items = slot ? itemsFor(profile, slot) : [];
  if (!items.length) return view(container);
  const pages = Math.ceil(items.length / PER_PAGE);
  page = Math.max(0, Math.min(pages - 1, page));
  container.addActionRowComponents(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`eq:pick:${userId}:${slot}:${page}`)
    .setPlaceholder(`${SLOTS[slot]}: escolha o item`)
    .addOptions(items.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(item => ({
      label: item.name.slice(0, 100),
      value: item.id,
      description: `${RARITIES[item.rarity].name}${equipped[slot]?.id === item.id ? ' · equipado' : ''}`,
      emoji: itemIcon(item.id, item.emoji),
    })))));
  if (pages > 1) {
    const turn = (to, label) => new ButtonBuilder().setCustomId(`eq:slot:${userId}:${slot}:${to}`).setLabel(label)
      .setStyle(ButtonStyle.Secondary).setDisabled(to < 0 || to >= pages);
    container.addActionRowComponents(new ActionRowBuilder().addComponents(turn(page - 1, '◀ Anterior'), turn(page + 1, `Próxima ▶ (${page + 1}/${pages})`)));
  }
  return view(container);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('equipar')
    .setDescription('Equipa um item (ou mostra o que está equipado)'),

  async execute(interaction) {
    return interaction.reply(screen(getProfile(interaction.user.id), interaction.user.id));
  },

  async handleEquip(interaction) {
    const [, action, ownerId, slot, pageRaw] = interaction.customId.split(':');
    const userId = interaction.user.id;
    if (userId !== ownerId) return interaction.reply(fail('Esse equipamento é de outra pessoa. Use `/equipar` para ver o seu.'));
    const profile = getProfile(userId);
    const page = Number(pageRaw) || 0;
    if (action === 'slot') return interaction.update(screen(profile, userId, { slot, page }));

    if (inAnyBattle(userId)) return interaction.reply(fail('Você não pode trocar de equipamento no meio de uma batalha.'));
    const id = interaction.values[0];
    if (getItem(id)?.slot !== slot) return interaction.reply(fail('Esse item não vai nesse espaço.'));
    const r = equip(profile, id);
    if (!r.ok) return interaction.reply(fail(r.reason));
    save();
    return interaction.update(screen(profile, userId, { slot, page, notice: `## ✅ Equipado: ${r.item.emoji} ${r.item.name}\n${r.item.description}` }));
  },
};
