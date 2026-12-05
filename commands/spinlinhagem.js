// Spin de linhagem: gasta 1 spin e sorteia uma linhagem nova (nunca a mesma) no lugar da atual
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { rollLineage, getLineage } = require('../src/combat/lineages');
const { inAnyBattle } = require('../src/combat/battle');
const { revealLineage } = require('../src/combat/lineageView');
const { isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spinlinhagem')
    .setDescription('Gasta 1 spin de linhagem e sorteia uma linhagem nova no lugar da sua'),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const id = interaction.user.id;
    if (isAnimating(id)) return fail(BUSY_TEXT);
    const profile = getProfile(id);
    const old = getLineage(profile.lineage);
    if (!old) return fail('Você ainda não descobriu a sua linhagem. Use `/linhagem` primeiro.');
    const spins = profile.spins?.lineage ?? 0;
    if (spins < 1) return fail('Você não tem nenhum **spin de linhagem**.');
    if (inAnyBattle(id)) return fail('Você não pode trocar de linhagem no meio de uma batalha.');

    const l = rollLineage(old.id);
    profile.spins = { ...profile.spins, lineage: spins - 1 };
    profile.lineage = l.id;
    save();
    const name = profile.name ?? interaction.user.displayName;
    lockAnimation(id);
    try {
      await revealLineage(interaction, l, profile, name, {
        intro: `# 🔄 Spin de Linhagem\nO sangue **${old.name}** adormece em **${name}**... e outro desperta.`,
        headline: `# 🧬 Linhagem ${l.name}\n**${name}** trocou o sangue **${old.name}** pelo **${l.name}**!`,
        extra: [`🔄 Spins de linhagem restantes: **${spins - 1}**`],
      });
    } finally {
      releaseAnimation(id);
    }
  },
};
