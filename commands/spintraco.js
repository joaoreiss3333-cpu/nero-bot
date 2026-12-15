// Spin de traço: gasta 1 spin e sorteia um traço novo (nunca o mesmo) no lugar do atual
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { rollTrait, getTrait, RARITIES } = require('../src/combat/traits');
const { needsConfirm, askConfirm, closeConfirm } = require('../src/combat/spinConfirm');
const { inAnyBattle } = require('../src/combat/battle');
const { revealTrait } = require('../src/combat/traitView');
const { isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

const fail = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

// O que o jogador precisa para rodar: { error } ou { profile, old, spins }
function check(id) {
  if (isAnimating(id)) return { error: BUSY_TEXT };
  const profile = getProfile(id);
  const old = getTrait(profile.trait);
  if (!profile.name) return { error: 'Crie a sua ficha com `/ficha` primeiro.' };
  // Ficha antiga sem traço: o primeiro sorteio é de graça
  const spins = profile.spins?.trait ?? 0;
  if (old && spins < 1) return { error: 'Você não tem nenhum **spin de traço**.' };
  if (inAnyBattle(id)) return { error: 'Você não pode trocar de traço no meio de uma batalha.' };
  return { profile, old, spins };
}

async function spin(interaction, { profile, old, spins }) {
  const id = interaction.user.id;
  // Sorteia e salva antes da animação (e antes de qualquer espera: um segundo clique já encontra o traço trocado)
  const t = rollTrait(old?.id);
  if (old) profile.spins = { ...profile.spins, trait: spins - 1 };
  profile.trait = t.id;
  save();
  const name = profile.name ?? interaction.user.displayName;
  lockAnimation(id);
  try {
    await revealTrait(interaction, t, {
      intro: old ? `# 🔄 Spin de Traço\nO traço **${old.name}** se apaga em **${name}**... e outro desperta.` : `## ✨ A essência de ${name}\nA mana se agita e revela o que há de especial nesse mago...`,
      headline: old ? `# ✨ Traço ${t.name}\n**${name}** trocou o traço **${old.name}** por **${t.name}**!` : `# ✨ Traço ${t.name}\n**${name}** despertou o traço **${t.name}**!`,
      extra: [old ? `🔄 Spins de traço restantes: **${spins - 1}**` : '-# Esse primeiro sorteio não gastou spin.'],
    });
  } finally {
    releaseAnimation(id);
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spintraco')
    .setDescription('Gasta 1 spin de traço e sorteia um traço novo no lugar do seu'),

  async execute(interaction) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (!c.old || !needsConfirm(c.old.rarity)) return spin(interaction, c);
    return askConfirm(interaction, 'traco', c.old, [
      `## ⚠️ Você já tem um traço de raridade ${RARITIES[c.old.rarity].name}`,
      `O seu traço é **${c.old.name}**. Se rodar, você **vai perder esse traço**, e o que vier pode ser pior.`,
      `🔄 Spins de traço: **${c.spins}**`,
      '**Quer mesmo rodar?**',
    ]);
  },

  // Botão "Rodar mesmo assim" do aviso
  async confirm(interaction, currentId) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (c.old?.id !== currentId) return closeConfirm(interaction, 'Este aviso não vale mais: o seu traço já mudou. Use `/spintraco` de novo.');
    return spin(interaction, c);
  },
};
