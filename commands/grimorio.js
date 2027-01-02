const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { grimoires, getGrimoire, syncEvolution, RARITIES } = require('../src/combat/grimoires');
const { abilities } = require('../src/combat/abilities');
const { treeHint } = require('../src/web/links');
const { CLOVER_COUNTS, cloversOf, cloverName } = require('../src/combat/clovers');
const { DEMONS, grantDemon, dropDemon } = require('../src/combat/demons');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('grimorio')
    .setDescription('Staff: define o grimório de um jogador')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem recebe o grimório').setRequired(true))
    .addStringOption(o => o.setName('grimorio').setDescription('Qual grimório (ou "Nenhum" para remover)').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('trevos').setDescription('Folhas do trevo do grimório (sem escolher: mantém o atual, ou 3)')
      .addChoices(...CLOVER_COUNTS.map(n => ({ name: cloverName(n), value: n }))))
    .addStringOption(o => o.setName('demonio').setDescription('Poder demoníaco (só vale com trevo de 5 folhas; o normal é sortear no spin de trevo)')
      .addChoices(...Object.values(DEMONS).map(d => ({ name: `${d.name} (${d.power})`, value: d.id })), { name: 'Nenhum (remover)', value: 'nenhum' }))
    .addIntegerOption(o => o.setName('sacrificios').setDescription('Corpos sacrificados no RP (libera as Femcantações Malévolas da Megicula; total, não soma)')
      .setMinValue(0).setMaxValue(2)),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused().toLowerCase();
    // O Discord mostra no máximo 25 opções: os grimórios que já têm magias vêm primeiro, depois do mais raro ao mais comum
    const rarityOrder = Object.keys(RARITIES).reverse();
    const hasSpells = g => Object.values(abilities).some(a => a.grimoire === g.id);
    const sorted = Object.values(grimoires).filter(g => !g.evolvesFrom).sort((a, b) =>
      (hasSpells(b) - hasSpells(a)) || (rarityOrder.indexOf(a.rarity) - rarityOrder.indexOf(b.rarity)));
    const choices = [...sorted.map(g => ({
      name: `${g.name} (${RARITIES[g.rarity].name})${hasSpells(g) ? ' ✨' : ''}`, value: g.id,
    })), { name: 'Nenhum (remover)', value: 'nenhum' }].filter(c => c.name.toLowerCase().includes(focused));
    await interaction.respond(choices.slice(0, 25));
  },

  async execute(interaction) {
    const user = interaction.options.getUser('jogador');
    const id = interaction.options.getString('grimorio');
    const profile = getProfile(user.id);

    if (id === 'nenhum') {
      delete profile.grimoire;
      delete profile.clovers;
      save();
      return interaction.reply({ content: `${user} ficou sem grimório.`, allowedMentions: { users: [] } });
    }
    const chosen = getGrimoire(id);
    if (!chosen) return interaction.reply({ content: 'Grimório não encontrado. Escolha um da lista.', ephemeral: true });

    profile.grimoire = chosen.id;
    profile.clovers = interaction.options.getInteger('trevos') ?? cloversOf(profile);
    const wanted = interaction.options.getString('demonio');
    if (wanted === 'nenhum') dropDemon(profile);
    else if (wanted) { profile.clovers = 5; grantDemon(profile, wanted); } // o poder demoníaco só existe com 5 folhas
    const sacrifices = interaction.options.getInteger('sacrificios');
    if (sacrifices !== null) profile.sacrifices = sacrifices;
    syncEvolution(profile); // Fogo + sangue Vermillion vira Fogo Vermillion
    const grimoire = getGrimoire(profile.grimoire);
    save();
    const spells = Object.values(abilities).filter(a => a.grimoire === grimoire.id);
    const list = spells.length
      ? `Magias: ${spells.map(a => `**${a.name}**`).join(', ')} (compradas com pontos de habilidade ${treeHint()}).`
      : 'Esse grimório ainda não tem magias cadastradas.';
    return interaction.reply({
      content: `📖 ${user} agora possui o grimório de **${grimoire.name}** (${RARITIES[grimoire.rarity].name}, 🍀 ${cloverName(profile.clovers)}).\n${list}`,
      allowedMentions: { users: [] },
    });
  },
};
