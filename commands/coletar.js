// Coleta recursos naturais num local (madeira, pedra, minérios...). Tem um tempo de espera entre uma coleta e outra.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { LOCATIONS, gather } = require('../src/combat/crafting');
const { RARITIES } = require('../src/combat/items');
const { inAnyBattle } = require('../src/combat/battle');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('coletar')
    .setDescription('Coleta recursos naturais num local')
    .addStringOption(o => o.setName('local').setDescription('Onde coletar').setRequired(true).setAutocomplete(true)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(Object.entries(LOCATIONS)
      .map(([id, l]) => ({ name: `${l.emoji} ${l.name}`, value: id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    if (inAnyBattle(interaction.user.id)) return interaction.reply({ content: 'Você está no meio de uma batalha.', flags: MessageFlags.Ephemeral });
    const profile = getProfile(interaction.user.id);
    const r = gather(profile, interaction.options.getString('local'));
    if (!r.ok) return interaction.reply({ content: r.reason, flags: MessageFlags.Ephemeral });
    save();
    const rarity = RARITIES[r.item.rarity];
    const lost = r.lost ? `\n-# Você não aguentou carregar ${r.lost} (limite de ${r.item.maxStack}).` : '';
    return interaction.reply({
      content: `${r.location.emoji} Você vasculhou a **${r.location.name}** e encontrou ${r.item.emoji} **${r.item.name}** ×${r.qty} ${rarity.emoji} *${rarity.name}*.${lost}`,
    });
  },
};
