// Staff: dá (ou tira, com quantidade negativa) itens de um jogador. Para testes e recompensas de eventos.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { box, view, viewWithArt, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { ITEMS, CATEGORIES, RARITIES, getItem, addItem, ownerOf } = require('../src/combat/items');

const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); // sem acentos e em minúsculas

module.exports = {
  data: new SlashCommandBuilder()
    .setName('daritem')
    .setDescription('Staff: dá ou tira itens de um jogador')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem recebe').setRequired(true))
    .addStringOption(o => o.setName('item').setDescription('Qual item').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (negativo tira)').setRequired(true)),

  async autocomplete(interaction) {
    // Cada palavra digitada pode estar no nome, na categoria ou na raridade ("roupa yami", "lendario", "calca"), com ou sem acento
    const words = plain(interaction.options.getFocused()).split(/\s+/).filter(Boolean);
    return interaction.respond(Object.keys(ITEMS).map(getItem)
      .filter(i => {
        const about = plain(`${i.name} ${CATEGORIES[i.category].name} ${RARITIES[i.rarity].name}`);
        return words.every(w => about.includes(w));
      })
      .map(i => ({ name: `${i.emoji} ${i.name}${i.outfit ? ` (${RARITIES[i.rarity].name})` : ''}`, value: i.id }))
      .slice(0, 25)); // o Discord mostra no máximo 25 opções
  },

  async execute(interaction) {
    const user = interaction.options.getUser('jogador');
    const item = getItem(interaction.options.getString('item'));
    if (!item) return interaction.reply(fail('Item não encontrado. Escolha um da lista.'));
    const qty = interaction.options.getInteger('quantidade');
    const owner = item.unique && qty > 0 ? ownerOf(item.id) : null;
    if (owner && owner !== user.id) return interaction.reply({ ...fail(`${item.emoji} **${item.name}** é única e já está com <@${owner}>. Tire dela antes (quantidade negativa).`), allowedMentions: { users: [] } });
    const profile = getProfile(user.id);
    const before = profile.inventory[item.id] ?? 0;
    const after = addItem(profile, item.id, qty);
    save();
    const container = box(`${item.emoji} ${user}: **${item.name}** ${before} → **${after}**.`);
    // Quem ganha uma roupa vê o desenho dela, como no /abrir
    return interaction.reply({ ...(after > before ? viewWithArt(container, item) : view(container)), allowedMentions: { users: [] } });
  },
};
