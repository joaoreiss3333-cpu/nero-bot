// Linhagem: o sangue do personagem. Sem opção, sorteia a sua (uma única vez) ou mostra a que você já tem.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { rollLineage, getLineage } = require('../src/combat/lineages');
const { inAnyBattle } = require('../src/combat/battle');
const { showLineage, revealLineage } = require('../src/combat/lineageView');
const { isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('linhagem')
    .setDescription('Descobre a sua linhagem (sorteada uma única vez) ou mostra a de alguém')
    .addUserOption(o => o.setName('jogador').setDescription('De quem (padrão: você)')),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const user = interaction.options.getUser('jogador') ?? interaction.user;
    const self = user.id === interaction.user.id;
    const profile = getProfile(user.id);
    const current = getLineage(profile.lineage);
    if (current) return showLineage(interaction, current, profile, profile.name ?? user.displayName);
    if (!self) return fail(`${user.displayName} ainda não descobriu a linhagem.`);
    if (!profile.name) return fail('Crie a sua ficha com `/ficha` antes de descobrir a sua linhagem.');
    if (isAnimating(user.id)) return fail(BUSY_TEXT);
    if (inAnyBattle(user.id)) return fail('Você não pode descobrir a linhagem no meio de uma batalha.');

    // Sorteia e salva antes da animação: mesmo se algo falhar no meio, o resultado fica e não dá para repetir
    const l = rollLineage();
    profile.lineage = l.id;
    save();
    lockAnimation(user.id);
    try {
      await revealLineage(interaction, l, profile, profile.name, {
        intro: `## 🧬 O sangue de ${profile.name}\nA árvore genealógica se acende e começa a revelar de onde vem a sua magia...`,
        headline: `# 🧬 Linhagem ${l.name}\n**${profile.name}** descobriu que carrega o sangue **${l.name}**!`,
        extra: ['-# A linhagem é descoberta uma única vez. Para trocar, só com um spin de linhagem.'],
      });
    } finally {
      releaseAnimation(user.id);
    }
  },
};
