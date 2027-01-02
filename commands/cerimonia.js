// Cerimônia dos Grimórios: o jogador vai à Torre dos Grimórios e recebe, uma única vez, o grimório e o trevo sorteados.
// 1) container com o GIF da torre (o grimório descendo até ele); 2) a roleta animada; 3) o resultado.
const path = require('path');
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const C = require('../src/combat/config');
const { getSetting } = require('../src/settings');
const { getProfile, save } = require('../src/combat/profiles');
const { syncEvolution, evolutionText, RARITIES } = require('../src/combat/grimoires');
const { abilities } = require('../src/combat/abilities');
const { cloverName } = require('../src/combat/clovers');
const { rollAndReveal } = require('../src/combat/demonView');
const { rollGrimoire, rollClovers, renderCeremony, rarityHex, CLOVER_LINES, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('../src/combat/ceremony');
const { treeHint } = require('../src/web/links');

const TOWER_GIF = path.join(__dirname, '..', 'assets', 'ceremony', 'torre.gif');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));


module.exports = {
  data: new SlashCommandBuilder()
    .setName('cerimonia')
    .setDescription(`Cerimônia dos Grimórios: recebe o seu grimório e o seu trevo (uma única vez, a partir do nível ${C.CEREMONY_MIN_LEVEL})`),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, ephemeral: true });
    const channelId = getSetting('torreChannelId');
    if (!channelId) return fail('A Torre dos Grimórios ainda não foi aberta: a staff precisa usar `/canaltorre` no canal da cerimônia.');
    if (interaction.channelId !== channelId) return fail(`A Cerimônia dos Grimórios acontece em ${require('../src/viagem/lugares').ondeFica(channelId)}. Use \`/viajar\` para chegar lá.`);

    if (isAnimating(interaction.user.id)) return fail(BUSY_TEXT);
    const profile = getProfile(interaction.user.id);
    if (!profile.name) return fail('Crie a sua ficha com `/ficha` antes de ir à Torre dos Grimórios.');
    if (profile.ceremonyDone || profile.grimoire) return fail('Você já recebeu o seu grimório. A cerimônia só acontece uma vez.');
    if (profile.level < C.CEREMONY_MIN_LEVEL) {
      return fail(`Os grimórios só descem para magos a partir do **nível ${C.CEREMONY_MIN_LEVEL}**. Você está no nível ${profile.level}.`);
    }

    // Sorteia e salva antes da animação: mesmo se algo falhar no meio, o resultado fica e o comando não pode ser repetido
    const rolled = rollGrimoire();
    const clovers = rollClovers();
    profile.grimoire = rolled.id;
    const evolution = syncEvolution(profile); // Fogo + sangue Vermillion
    const grimoire = evolution?.to ?? rolled;
    profile.clovers = clovers;
    profile.ceremonyDone = true;
    save();

    const name = profile.name;
    lockAnimation(interaction.user.id); // liberada só quando a animação termina (no finally)
    try {
      await interaction.deferReply();
      // 1) A torre: o grimório se solta das estantes e desce até o jogador
      const intro = new ContainerBuilder()
        .setAccentColor(0xe8c97a)
        .addTextDisplayComponents(text([
          '# 🏛️ Torre dos Grimórios',
          '*Entre milhares de estantes, os grimórios esperam em silêncio pelo mago que vão escolher.*',
          '',
          `**${name}** subiu até o salão no alto da torre. Tudo está quieto... até que uma luz se desprende das prateleiras e começa a descer na sua direção.`,
        ].join('\n')))
        .addMediaGalleryComponents(gallery('attachment://torre.gif'))
        .addTextDisplayComponents(text('-# Não é o mago quem escolhe o grimório. É o grimório quem escolhe o mago.'));
      await interaction.editReply({
        components: [intro], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(TOWER_GIF, { name: 'torre.gif' })],
      });

      const { gif, png } = await renderCeremony(rolled, clovers, evolution?.to); // desenha enquanto a torre roda
      await sleep(C.CEREMONY_INTRO_MS);

      // 2) A roleta: o grimório e o trevo se revelam
      const roulette = new ContainerBuilder()
        .setAccentColor(0xe8c97a)
        .addTextDisplayComponents(text(`## ✨ Um grimório desceu até ${name}\nAs páginas se abrem sozinhas e a magia dele começa a se revelar...`))
        .addMediaGalleryComponents(gallery('attachment://sorteio.gif'));
      await interaction.editReply({ components: [roulette], files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })], attachments: [] });
      await sleep(C.CEREMONY_ROULETTE_MS);

      // 3) O resultado
      const rarity = RARITIES[grimoire.rarity];
      const spells = Object.values(abilities).filter(a => a.grimoire === grimoire.id).length;
      const result = new ContainerBuilder()
        .setAccentColor(rarityHex(grimoire.rarity))
        .addTextDisplayComponents(text(`# 📖 Grimório de ${grimoire.name}\n**${name}** foi escolhido pelo grimório de **${grimoire.name}**!`))
        .addMediaGalleryComponents(gallery('attachment://grimorio.png'))
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(text([
          `💎 **Raridade:** ${rarity.name}${evolution ? '' : ` (${rarity.chance} de chance)`}`,
          evolutionText(evolution),
          `🍀 **Trevo:** ${cloverName(clovers)}`,
          `-# ${CLOVER_LINES[clovers]}`,
          spells
            ? `📜 **Magias:** ${spells} para aprender com pontos de habilidade ${treeHint()}.`
            : '📜 **Magias:** as magias deste grimório ainda estão sendo escritas e chegam em breve.',
        ].filter(Boolean).join('\n')))
        .addTextDisplayComponents(text('-# A cerimônia acontece uma única vez. No futuro, será possível trocar de grimório e de trevo com giros.'));
      await interaction.editReply({ components: [result], files: [new AttachmentBuilder(png, { name: 'grimorio.png' })], attachments: [] });
    } catch (err) {
      console.error('Falha na Cerimônia dos Grimórios:', err);
      // O sorteio já foi salvo: avisa o resultado mesmo sem a animação
      await interaction.editReply({
        components: [new ContainerBuilder().addTextDisplayComponents(text(`📖 **${name}** recebeu o grimório de **${grimoire.name}** (${RARITIES[grimoire.rarity].name}, 🍀 ${cloverName(clovers)}).`))],
        files: [], attachments: [],
      }).catch(() => {});
    } finally {
      releaseAnimation(interaction.user.id);
    }
    // Trevo de 5 folhas: sorteia o poder demoníaco (Liebe, Lúcifero ou Megicula)
    await rollAndReveal(interaction, profile, name).catch(err => console.error('Falha ao sortear o demônio:', err));
  },
};
