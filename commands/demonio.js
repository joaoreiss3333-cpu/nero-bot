// Poderes demoníacos (src/combat/demons.js): mostra o seu demônio. Quem tem o trevo de 5 folhas e ainda não sorteou, sorteia aqui.
const { SlashCommandBuilder } = require('discord.js');
const { getProfile } = require('../src/combat/profiles');
const { cloversOf } = require('../src/combat/clovers');
const { demonOf } = require('../src/combat/demons');
const { demonBox, mineLines, rollAndReveal } = require('../src/combat/demonView');
const { fail } = require('../src/combat/ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('demonio')
    .setDescription('Veja o poder demoníaco que veio com o seu trevo de 5 folhas'),

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const mine = demonOf(profile);
    if (mine) return interaction.reply(demonBox(mine, mineLines(mine, profile)));
    if (cloversOf(profile) === 5 && profile.grimoire) { // tem as 5 folhas mas o sorteio não chegou a acontecer
      await interaction.reply({ content: '🍀 O seu trevo tem cinco folhas: o demônio vai responder ao chamado...' });
      return rollAndReveal(interaction, profile, profile.name ?? interaction.user.displayName);
    }
    return interaction.reply(fail('Você ainda não tem um poder demoníaco.\nEle vem **só com o trevo de 5 folhas** (spin de trevo, `/spintrevo`): quem tira as 5 folhas sorteia Liebe (Anti Magia), Lúcifero (Gravidade) ou Megicula (Proteção de Maldição).'));
  },
};
