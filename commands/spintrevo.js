// Spin de trevo: gasta 1 spin e sorteia o trevo de novo (com as mesmas chances da cerimônia; pode repetir). O grimório continua o mesmo.
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const C = require('../src/combat/config');
const { getSetting } = require('../src/settings');
const { getProfile, save } = require('../src/combat/profiles');
const { getGrimoire } = require('../src/combat/grimoires');
const { cloversOf, cloverName } = require('../src/combat/clovers');
const { rollClovers, renderCeremony, CLOVER_LINES, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));
const CLOVER_ACCENT = { 3: 0x3fbf5a, 4: 0x2fd08a, 5: 0xc0392b };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spintrevo')
    .setDescription('Gasta 1 spin de trevo e sorteia o trevo do seu grimório de novo'),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const channelId = getSetting('torreChannelId');
    if (!channelId) return fail('A Torre dos Grimórios ainda não foi aberta: a staff precisa usar `/canaltorre` no canal da cerimônia.');
    if (interaction.channelId !== channelId) return fail(`Os spins de trevo acontecem na Torre dos Grimórios: <#${channelId}>.`);

    if (isAnimating(interaction.user.id)) return fail(BUSY_TEXT);
    const profile = getProfile(interaction.user.id);
    if (!profile.grimoire) return fail('Você ainda não tem um grimório. Receba o seu primeiro na cerimônia, com `/cerimonia`.');
    const spins = profile.spins?.clover ?? 0;
    if (spins < 1) return fail('Você não tem nenhum **spin de trevo**.');

    // Sorteia e salva antes da animação (se algo falhar no meio, o resultado fica)
    const old = cloversOf(profile);
    const clovers = rollClovers();
    profile.spins = { ...profile.spins, clover: spins - 1 };
    profile.clovers = clovers;
    save();

    const name = profile.name ?? interaction.user.displayName;
    const grimoire = getGrimoire(profile.grimoire);
    lockAnimation(interaction.user.id); // liberada só quando a animação termina (no finally)
    try {
      await interaction.deferReply();
      const { gif, png } = renderCeremony(null, clovers); // só a roleta do trevo
      const roulette = new ContainerBuilder()
        .setAccentColor(0xe8c97a)
        .addTextDisplayComponents(text([
          '# 🍀 Spin de Trevo',
          `As folhas do grimório de **${grimoire?.name ?? '???'}** de **${name}** começam a brilhar e a se transformar...`,
        ].join('\n')))
        .addMediaGalleryComponents(gallery('attachment://sorteio.gif'));
      await interaction.editReply({
        components: [roulette], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })],
      });
      await sleep(C.CEREMONY_SPIN_MS);

      const headline = clovers === old
        ? `As folhas brilharam, mas o trevo de **${name}** continuou com **${clovers} folhas**.`
        : `O trevo de **${name}** passou de **${old}** para **${clovers} folhas**!`;
      const result = new ContainerBuilder()
        .setAccentColor(CLOVER_ACCENT[clovers])
        .addTextDisplayComponents(text(`# 🍀 ${cloverName(clovers)}\n${headline}`))
        .addMediaGalleryComponents(gallery('attachment://trevo.png'))
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(text([
          `-# ${CLOVER_LINES[clovers]}`,
          `🍀 Spins de trevo restantes: **${spins - 1}**`,
        ].join('\n')));
      await interaction.editReply({ components: [result], files: [new AttachmentBuilder(png, { name: 'trevo.png' })], attachments: [] });
    } catch (err) {
      console.error('Falha no spin de trevo:', err);
      await interaction.editReply({
        components: [new ContainerBuilder().addTextDisplayComponents(text(`🍀 **${name}** agora tem um ${cloverName(clovers)}.`))],
        flags: MessageFlags.IsComponentsV2, files: [], attachments: [],
      }).catch(() => {});
    } finally {
      releaseAnimation(interaction.user.id);
    }
  },
};
