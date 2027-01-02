// Spin de grimório: gasta 1 spin e sorteia um grimório novo (nunca o mesmo) no lugar do atual. O trevo continua o mesmo.
// As magias do grimório antigo são esquecidas e os pontos de habilidade gastos nelas voltam.
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const C = require('../src/combat/config');
const { getProfile, save } = require('../src/combat/profiles');
const { getGrimoire, baseOf, syncEvolution, evolutionText, RARITIES } = require('../src/combat/grimoires');
const { abilities } = require('../src/combat/abilities');
const { spentSkillPoints } = require('../src/combat/characters');
const { rollGrimoire, renderCeremony, rarityHex, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');
const { treeHint } = require('../src/web/links');
const { needsConfirm, askConfirm, closeConfirm, deferSpin } = require('../src/combat/spinConfirm');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));

const fail = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

// O que o jogador precisa para rodar: { error } ou { profile, old, spins }
function check(id) {
  if (isAnimating(id)) return { error: BUSY_TEXT };
  const profile = getProfile(id);
  if (!profile.grimoire) return { error: 'Você ainda não tem um grimório. Receba o seu primeiro na cerimônia, com `/cerimonia`.' };
  const spins = profile.spins?.grimoire ?? 0;
  if (spins < 1) return { error: 'Você não tem nenhum **spin de grimório**.' };
  return { profile, old: getGrimoire(profile.grimoire), spins };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spingrimorio')
    .setDescription('Gasta 1 spin de grimório e sorteia um grimório novo no lugar do seu'),

  async execute(interaction) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (!needsConfirm(c.old?.rarity)) return spin(interaction, c);
    const learned = c.profile.learned?.length ?? 0;
    return askConfirm(interaction, 'grimorio', c.old, [
      `## ⚠️ Você já tem um grimório ${RARITIES[c.old.rarity].name}`,
      `O seu grimório é o de **${c.old.name}**. Se rodar, você **vai perder esse grimório**, e o que vier pode ser pior.`,
      learned ? `📜 As **${learned}** magia(s) aprendida(s) serão esquecidas (os pontos de habilidade voltam).` : null,
      `🔄 Spins de grimório: **${c.spins}**`,
      '**Quer mesmo rodar?**',
    ].filter(Boolean));
  },

  // Botão "Rodar mesmo assim" do aviso
  async confirm(interaction, currentId) {
    const c = check(interaction.user.id);
    if (c.error) return fail(interaction, c.error);
    if (c.profile.grimoire !== currentId) return closeConfirm(interaction, 'Este aviso não vale mais: o seu grimório já mudou. Use `/spingrimorio` de novo.');
    return spin(interaction, c);
  },
};

async function spin(interaction, { profile, old, spins }) {
  // Sorteia e salva antes da animação e antes de qualquer espera (um segundo clique já encontra o grimório trocado)
  const rolled = rollGrimoire(baseOf(profile.grimoire)); // o Fogo Vermillion também não devolve o Fogo
  const refund = spentSkillPoints(profile);
  profile.spins = { ...profile.spins, grimoire: spins - 1 };
  profile.grimoire = rolled.id;
  profile.skillPoints = (profile.skillPoints ?? 0) + refund;
  profile.learned = [];
  profile.ranks = {};
  const evolution = syncEvolution(profile); // Fogo + sangue Vermillion
  const grimoire = evolution?.to ?? rolled;
  save();

  const name = profile.name ?? interaction.user.displayName;
  lockAnimation(interaction.user.id); // liberada só quando a animação termina (no finally)
  try {
    await deferSpin(interaction);
    const { gif, png } = await renderCeremony(rolled, undefined, evolution?.to); // só a roleta do grimório
    const roulette = new ContainerBuilder()
      .setAccentColor(0xe8c97a)
      .addTextDisplayComponents(text([
        '# 🔄 Spin de Grimório',
        `O grimório de **${old?.name ?? '???'}** volta para as estantes da torre... e outro desce até **${name}**.`,
      ].join('\n')))
      .addMediaGalleryComponents(gallery('attachment://sorteio.gif'));
    await interaction.editReply({
      components: [roulette], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })],
    });
    await sleep(C.CEREMONY_SPIN_MS);

    const rarity = RARITIES[grimoire.rarity];
    const spells = Object.values(abilities).filter(a => a.grimoire === grimoire.id).length;
    const result = new ContainerBuilder()
      .setAccentColor(rarityHex(grimoire.rarity))
      .addTextDisplayComponents(text(`# 📖 Grimório de ${grimoire.name}\n**${name}** trocou o grimório de **${old?.name ?? '???'}** pelo de **${grimoire.name}**!`))
      .addMediaGalleryComponents(gallery('attachment://grimorio.png'))
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text([
        `💎 **Raridade:** ${rarity.name}${evolution ? '' : ` (${rarity.chance} de chance)`}`,
        evolutionText(evolution),
        spells
          ? `📜 **Magias:** ${spells} para aprender com pontos de habilidade ${treeHint()}.`
          : '📜 **Magias:** as magias deste grimório ainda estão sendo escritas e chegam em breve.',
        refund ? `✨ As magias do grimório antigo foram esquecidas e **${refund}** ponto(s) de habilidade voltaram para você.` : null,
        `🔄 Spins de grimório restantes: **${spins - 1}**`,
      ].filter(Boolean).join('\n')));
    await interaction.editReply({ components: [result], files: [new AttachmentBuilder(png, { name: 'grimorio.png' })], attachments: [] });
  } catch (err) {
    console.error('Falha no spin de grimório:', err);
    await interaction.editReply({
      components: [new ContainerBuilder().addTextDisplayComponents(text(`🔄 **${name}** trocou de grimório: agora tem o de **${grimoire.name}** (${RARITIES[grimoire.rarity].name}).`))],
      flags: MessageFlags.IsComponentsV2, files: [], attachments: [],
    }).catch(() => {});
  } finally {
    releaseAnimation(interaction.user.id);
  }
}
