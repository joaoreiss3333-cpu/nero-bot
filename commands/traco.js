// Traço: uma qualidade do personagem. Sem opção, sorteia o seu (uma única vez) ou mostra o que você já tem.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { rollTrait, getTrait } = require('../src/combat/traits');
const { inAnyBattle } = require('../src/combat/battle');
const { showTrait, revealTrait } = require('../src/combat/traitView');
const { isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('traco')
    .setDescription('Descobre o seu traço (sorteado uma única vez) ou mostra o de alguém')
    .addUserOption(o => o.setName('jogador').setDescription('De quem (padrão: você)')),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const user = interaction.options.getUser('jogador') ?? interaction.user;
    const self = user.id === interaction.user.id;
    const profile = getProfile(user.id);
    const current = getTrait(profile.trait);
    if (current) return showTrait(interaction, current, profile.name ?? user.displayName);
    if (!self) return fail(`${user.displayName} ainda não descobriu o traço.`);
    if (!profile.name) return fail('Crie a sua ficha com `/ficha` antes de descobrir o seu traço.');
    if (isAnimating(user.id)) return fail(BUSY_TEXT);
    if (inAnyBattle(user.id)) return fail('Você não pode descobrir o traço no meio de uma batalha.');

    // Sorteia e salva antes da animação: mesmo se algo falhar no meio, o resultado fica e não dá para repetir
    const t = rollTrait();
    profile.trait = t.id;
    save();
    lockAnimation(user.id);
    try {
      await revealTrait(interaction, t, {
        intro: `## ✨ A essência de ${profile.name}\nA mana se agita e revela o que há de especial nesse mago...`,
        headline: `# ✨ Traço ${t.name}\n**${profile.name}** despertou o traço **${t.name}**!`,
        extra: ['-# O traço é descoberto uma única vez. Para trocar, só com um spin de traço.'],
      });
    } finally {
      releaseAnimation(user.id);
    }
  },
};
