// Equipa uma arma, um acessório ou o broche. Sem escolher o item, mostra o que está equipado.
const { SlashCommandBuilder } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { inventoryOf } = require('../src/combat/items');
const { inAnyBattle } = require('../src/combat/battle');
const { SLOTS, equip, equippedOf } = require('../src/combat/equipment');

const summary = profile => {
  const equipped = equippedOf(profile);
  return Object.entries(SLOTS)
    .map(([slot, name]) => `**${name}:** ${equipped[slot] ? `${equipped[slot].emoji} ${equipped[slot].name}` : '*vazio*'}`)
    .join('\n');
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('equipar')
    .setDescription('Equipa um item (ou mostra o que está equipado)')
    .addStringOption(o => o.setName('item').setDescription('O que equipar').setAutocomplete(true)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(inventoryOf(getProfile(interaction.user.id)).filter(e => e.item.slot)
      .map(({ item }) => ({ name: `${item.emoji} ${item.name} (${SLOTS[item.slot]})`.slice(0, 100), value: item.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const id = interaction.options.getString('item');
    if (!id) return interaction.reply(say(`## 🎒 Seu equipamento\n${summary(profile)}`));
    if (inAnyBattle(interaction.user.id)) return interaction.reply(fail('Você não pode trocar de equipamento no meio de uma batalha.'));
    const r = equip(profile, id);
    if (!r.ok) return interaction.reply(fail(r.reason));
    save();
    const note = r.item.slot === 'broche' && equippedOf(profile).arma?.id !== 'varinha' ? '\n-# O broche só funciona com a Varinha equipada.' : '';
    return interaction.reply(say(`## 🎒 Equipado: ${r.item.emoji} ${r.item.name}\n${r.item.description}${note}\n\n${summary(profile)}`));
  },
};
