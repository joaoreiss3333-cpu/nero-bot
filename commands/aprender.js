const { SlashCommandBuilder } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { getAbility } = require('../src/combat/abilities');
const { grimoireTree, learnBlocker, nextStep, learn } = require('../src/combat/characters');
const { inAnyBattle } = require('../src/combat/battle');
const { getGrimoire } = require('../src/combat/grimoires');

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

// Aprender/evoluir magias sem o site: a mesma regra da árvore (pontos, nível, atributos, magia anterior)
module.exports = {
  data: new SlashCommandBuilder()
    .setName('aprender')
    .setDescription('Aprende uma magia do seu grimório (ou evolui o rank dela) com pontos de habilidade')
    .addStringOption(o => o.setName('magia').setDescription('Qual magia aprender ou evoluir').setRequired(true).setAutocomplete(true)),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused().toLowerCase();
    const profile = getProfile(interaction.user.id);
    const choices = grimoireTree(profile)
      .filter(a => nextStep(profile, a) && a.name.toLowerCase().includes(focused))
      .map(a => {
        const { rank } = nextStep(profile, a);
        const blocked = learnBlocker(profile, a);
        const label = `${blocked ? '🔒 ' : '✅ '}${a.name}${rank > 1 ? ` (rank ${ROMAN[rank] ?? rank})` : ''}`;
        return { name: label.slice(0, 100), value: a.id, blocked: !!blocked };
      })
      .sort((a, b) => a.blocked - b.blocked); // as que dá para aprender agora vêm primeiro
    await interaction.respond(choices.slice(0, 25).map(({ name, value }) => ({ name, value })));
  },

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    if (!profile.grimoire) return interaction.reply({ content: 'Você ainda não tem um grimório. Peça à staff para definir o seu.', ephemeral: true });
    if (inAnyBattle(interaction.user.id)) return interaction.reply({ content: 'Você não pode aprender magias no meio de uma batalha.', ephemeral: true });
    const ability = getAbility(interaction.options.getString('magia'));
    if (!ability) return interaction.reply({ content: 'Magia não encontrada. Escolha uma da lista.', ephemeral: true });
    const { error, rank, cost } = learn(profile, ability);
    if (error) return interaction.reply({ content: `Não dá para aprender **${ability.name}** agora: ${error}.`, ephemeral: true });
    save();
    const what = rank === 1 ? `aprendeu **${ability.name}**` : `evoluiu **${ability.name}** para o rank **${ROMAN[rank] ?? rank}**`;
    return interaction.reply({
      content: `📖 ${interaction.user} ${what} (−${cost} ponto(s) de habilidade, restam **${profile.skillPoints}**).`,
      allowedMentions: { users: [] },
    });
  },
};
