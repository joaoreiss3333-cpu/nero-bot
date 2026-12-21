// Fabrica itens a partir de outros itens. Itens mais raros pedem mais Inteligência e ingredientes mais raros.
// Sem escolher item, mostra a lista de receitas e o que falta para cada uma.
const { SlashCommandBuilder } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { allRecipes, recipeOf, craftCheck, craft, ingredientsText, intelligence } = require('../src/combat/crafting');
const { RARITIES } = require('../src/combat/items');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('criar')
    .setDescription('Fabrica um item (sem escolher nenhum, mostra as receitas)')
    .addStringOption(o => o.setName('item').setDescription('O que fabricar').setAutocomplete(true)),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    return interaction.respond(allRecipes()
      .map(r => ({ name: `${r.item.emoji} ${r.item.name} (${RARITIES[r.item.rarity].name})`, value: r.id }))
      .filter(c => c.name.toLowerCase().includes(typed)).slice(0, 25));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const id = interaction.options.getString('item');

    if (id) {
      const r = craft(profile, id);
      if (!r.ok) return interaction.reply(fail(r.reason));
      save();
      require('../src/missions/eventos').registrar(interaction.user.id, 'criar'); // missões diárias/semanais
      const { item } = r.recipe;
      return interaction.reply(say(`## 🔨 Fabricação
Você fabricou ${item.emoji} **${item.name}** ×${r.made} ${RARITIES[item.rarity].emoji} *${RARITIES[item.rarity].name}*.`));
    }

    const lines = allRecipes().map(r => {
      const { missing, intNeeded } = craftCheck(profile, r);
      const status = intNeeded ? `🧠 exige ${intNeeded} de Inteligência` : missing.length ? '❌ faltam ingredientes' : '✅ pode fabricar';
      return `${r.item.emoji} **${r.item.name}**${r.qty > 1 ? ` ×${r.qty}` : ''} ${RARITIES[r.item.rarity].emoji} — ${status}\n-# ${ingredientsText(r)} · Inteligência ${r.minInt}+`;
    });
    const head = `## 🔨 Receitas\n-# Sua Inteligência: ${intelligence(profile)}`;
    // As receitas não cabem numa mensagem só: vão em partes, com folga para os emojis desenhados
    const pages = [[head]];
    let size = head.length;
    for (const line of lines) {
      if (size + line.length > 2500) { pages.push([]); size = 0; }
      pages.at(-1).push(line);
      size += line.length;
    }
    await interaction.reply(say(pages[0], { ephemeral: true }));
    for (const page of pages.slice(1)) await interaction.followUp(say(page, { ephemeral: true }));
  },
};
