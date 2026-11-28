// Spin de grimório: gasta 1 spin e sorteia um grimório novo (nunca o mesmo) no lugar do atual. O trevo continua o mesmo.
// As magias do grimório antigo são esquecidas e os pontos de habilidade gastos nelas voltam.
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const C = require('../src/combat/config');
const { getSetting } = require('../src/settings');
const { getProfile, save } = require('../src/combat/profiles');
const { getGrimoire, RARITIES } = require('../src/combat/grimoires');
const { abilities } = require('../src/combat/abilities');
const { spentSkillPoints } = require('../src/combat/characters');
const { rollGrimoire, renderCeremony, rarityHex, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');
const { treeHint } = require('../src/web/links');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spingrimorio')
    .setDescription('Gasta 1 spin de grimório e sorteia um grimório novo no lugar do seu'),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const channelId = getSetting('torreChannelId');
    if (!channelId) return fail('A Torre dos Grimórios ainda não foi aberta: a staff precisa usar `/canaltorre` no canal da cerimônia.');
    if (interaction.channelId !== channelId) return fail(`Os spins de grimório acontecem na Torre dos Grimórios: <#${channelId}>.`);

    if (isAnimating(interaction.user.id)) return fail(BUSY_TEXT);
    const profile = getProfile(interaction.user.id);
    if (!profile.grimoire) return fail('Você ainda não tem um grimório. Receba o seu primeiro na cerimônia, com `/cerimonia`.');
    const spins = profile.spins?.grimoire ?? 0;
    if (spins < 1) return fail('Você não tem nenhum **spin de grimório**.');

    // Sorteia e salva antes da animação (se algo falhar no meio, o resultado fica)
    const old = getGrimoire(profile.grimoire);
    const grimoire = rollGrimoire(profile.grimoire);
    const refund = spentSkillPoints(profile);
    profile.spins = { ...profile.spins, grimoire: spins - 1 };
    profile.grimoire = grimoire.id;
    profile.skillPoints = (profile.skillPoints ?? 0) + refund;
    profile.learned = [];
    profile.ranks = {};
    save();

    const name = profile.name ?? interaction.user.displayName;
    lockAnimation(interaction.user.id); // liberada só quando a animação termina (no finally)
    try {
      await interaction.deferReply();
      const { gif, png } = renderCeremony(grimoire); // só a roleta do grimório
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
          `💎 **Raridade:** ${rarity.name} (${rarity.chance} de chance)`,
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
  },
};
