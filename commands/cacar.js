// Caça um javali na Floresta: uma batalha de verdade contra o bicho, com botões no painel.
// Quem vence leva carne, couro e, com sorte, uma presa. Cada jogador só caça de novo depois da espera do local.
const { SlashCommandBuilder } = require('discord.js');
const { getProfile } = require('../src/combat/profiles');
const { getBattle, inAnyBattle } = require('../src/combat/battle');
const { getChallenge } = require('../src/combat/challenge');
const { locationAt, locationsOf, gatherWait, waitText } = require('../src/combat/crafting');
const { startHunt, openHunt } = require('../src/combat/hunt');
const { say, fail } = require('../src/combat/ui');
const { ondeFica } = require('../src/viagem/lugares');

module.exports = {
  data: new SlashCommandBuilder().setName('cacar').setDescription('Caça um javali na Floresta (um combate de verdade)'),

  async execute(interaction) {
    const here = locationAt('caca', interaction.channelId);
    if (!here) return interaction.reply(fail(`Aqui não tem javali. Vá caçar em ${[...new Set(locationsOf('caca').map(([, l]) => ondeFica(l.channel)))].join(', ')}. Use \`/viajar\` para chegar lá.`));
    if (inAnyBattle(interaction.user.id)) return interaction.reply(fail('Você já está no meio de uma batalha.'));
    if (getBattle(interaction.channelId) || getChallenge(interaction.channelId)) return interaction.reply(fail('Já existe uma batalha neste canal. Espere ela acabar para caçar.'));
    const profile = getProfile(interaction.user.id);
    const wait = gatherWait(profile, here[0]);
    if (wait) return interaction.reply(fail(`Os javalis daqui ainda estão escondidos. Volte em **${waitText(wait)}**.`));

    await interaction.deferReply(); // baixar o retrato e desenhar o mapa pode passar de 3s
    const battle = await startHunt(interaction, {
      id: interaction.user.id,
      name: profile.name ?? interaction.member?.displayName ?? interaction.user.displayName,
      avatarUrl: profile.portraitUrl ?? interaction.user.displayAvatarURL({ extension: 'png', size: 256 }),
    });
    return openHunt(interaction, battle);
  },
};
