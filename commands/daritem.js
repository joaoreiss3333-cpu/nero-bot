// Staff: dá (ou tira, com quantidade negativa) itens de um jogador. Para testes e recompensas de eventos.
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { ITEMS, getItem, addItem, ownerOf } = require('../src/combat/items');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('daritem')
    .setDescription('Staff: dá ou tira itens de um jogador')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem recebe').setRequired(true))
    .addStringOption(o => o.setName('item').setDescription('Qual item').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (negativo tira)').setRequired(true)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(Object.keys(ITEMS).map(getItem)
      .map(i => ({ name: `${i.emoji} ${i.name}`, value: i.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const user = interaction.options.getUser('jogador');
    const item = getItem(interaction.options.getString('item'));
    if (!item) return interaction.reply({ content: 'Item não encontrado. Escolha um da lista.', flags: MessageFlags.Ephemeral });
    const qty = interaction.options.getInteger('quantidade');
    const owner = item.unique && qty > 0 ? ownerOf(item.id) : null;
    if (owner && owner !== user.id) return interaction.reply({ content: `${item.emoji} **${item.name}** é única e já está com <@${owner}>. Tire dela antes (quantidade negativa).`, flags: MessageFlags.Ephemeral, allowedMentions: { users: [] } });
    const profile = getProfile(user.id);
    const before = profile.inventory[item.id] ?? 0;
    const after = addItem(profile, item.id, qty);
    save();
    return interaction.reply({ content: `${item.emoji} ${user}: **${item.name}** ${before} → **${after}**.`, allowedMentions: { users: [] } });
  },
};
