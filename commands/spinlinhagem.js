// Spin de linhagem: gasta 1 spin e sorteia uma linhagem nova (nunca a mesma) no lugar da atual
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { getGrimoire, syncEvolution, evolutionText } = require('../src/combat/grimoires');
const { syncSegundo, segundoText } = require('../src/combat/segundoGrimorio');
const { rollLineage, getLineage, RARITIES } = require('../src/combat/lineages');
const { needsConfirm, askConfirm, closeConfirm } = require('../src/combat/spinConfirm');
const { inAnyBattle } = require('../src/combat/battle');
const { revealLineage } = require('../src/combat/lineageView');
const { isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

const fail = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

// O que o jogador precisa para rodar: { error } ou { profile, old, spins }
function check(id) {
  if (isAnimating(id)) return { error: BUSY_TEXT };
  const profile = getProfile(id);
  const old = getLineage(profile.lineage);
  if (!profile.name) return { error: 'Crie a sua ficha com `/ficha` primeiro.' };
  // Ficha antiga sem linhagem: o primeiro sorteio é de graça
  const spins = profile.spins?.lineage ?? 0;
  if (old && spins < 1) return { error: 'Você não tem nenhum **spin de linhagem**.' };
  if (inAnyBattle(id)) return { error: 'Você não pode trocar de linhagem no meio de uma batalha.' };
  return { profile, old, spins };
}

async function spin(interaction, { profile, old, spins }) {
  const id = interaction.user.id;
  // Sorteia e salva antes da animação (e antes de qualquer espera: um segundo clique já encontra a linhagem trocada)
  const l = rollLineage(old?.id);
  if (old) profile.spins = { ...profile.spins, lineage: spins - 1 };
  profile.lineage = l.id;
  const evolution = evolutionText(syncEvolution(profile)); // o Fogo evolui com o sangue Vermillion (e volta ao comum sem ele)
  const lost = segundoText(syncSegundo(profile)); // a Magia de Comida depende do sangue Anão
  save();
  const name = profile.name ?? interaction.user.displayName;
  lockAnimation(id);
  try {
    await revealLineage(interaction, l, profile, name, {
      intro: old ? `# 🔄 Spin de Linhagem\nO sangue **${old.name}** adormece em **${name}**... e outro desperta.` : `## 🧬 O sangue de ${name}\nA árvore genealógica se acende e começa a revelar de onde vem a sua magia...`,
      headline: old ? `# 🧬 Linhagem ${l.name}\n**${name}** trocou o sangue **${old.name}** pelo **${l.name}**!` : `# 🧬 Linhagem ${l.name}\n**${name}** descobriu que carrega o sangue **${l.name}**!`,
      extra: [evolution, lost, old ? `🔄 Spins de linhagem restantes: **${spins - 1}**` : '-# Esse primeiro sorteio não gastou spin.'],
    });
  } finally {
    releaseAnimation(id);
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spinlinhagem')
    .setDescription('Gasta 1 spin de linhagem e sorteia uma linhagem nova no lugar da sua'),

  async execute(interaction) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (!c.old || !needsConfirm(c.old.rarity)) return spin(interaction, c);
    return askConfirm(interaction, 'linhagem', c.old, [
      `## ⚠️ Você já tem uma linhagem ${RARITIES[c.old.rarity].name}`,
      `A sua linhagem é a **${c.old.name}**. Se rodar, você **vai perder essa linhagem**, e a que vier pode ser pior.`,
      ...(getGrimoire(c.profile.grimoire)?.lineage === c.old.id ? [`${getGrimoire(c.profile.grimoire).emoji} O seu grimório de **${getGrimoire(c.profile.grimoire).name}** depende desse sangue: sem ele, volta ao comum e as magias dele são esquecidas (os pontos voltam).`] : []),
      `🔄 Spins de linhagem: **${c.spins}**`,
      '**Quer mesmo rodar?**',
    ]);
  },

  // Botão "Rodar mesmo assim" do aviso
  async confirm(interaction, currentId) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (c.old?.id !== currentId) return closeConfirm(interaction, 'Este aviso não vale mais: a sua linhagem já mudou. Use `/spinlinhagem` de novo.');
    return spin(interaction, c);
  },
};
