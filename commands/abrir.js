// Abre uma Caixa de Roupas (rank D, C, B, A ou S): saem 3 peças de roupa avulsas, com a animação do baú.
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { box, view, say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { getItem, addItem, hasItem, RARITIES } = require('../src/combat/items');
const { OUTFITS } = require('../src/combat/outfits');
const { BOXES, boxName, chancesText, rollBox } = require('../src/combat/boxes');
const { renderBoxOpening } = require('../src/combat/boxAnimation');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const opening = new Set(); // quem está com um baú abrindo (uma animação por vez)

const withImage = (container, buffer, name) => {
  container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${name}`)));
  return { components: [container], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(buffer, { name })] };
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('abrir')
    .setDescription('Abre uma Caixa de Roupas do seu inventário')
    .addStringOption(o => o.setName('caixa').setDescription('Qual caixa (o rank)')
      .addChoices(...Object.keys(BOXES).map(key => ({ name: boxName(key), value: key })))),

  async execute(interaction) {
    const userId = interaction.user.id;
    if (opening.has(userId)) return interaction.reply(fail('⏳ Espere o baú anterior terminar de abrir.'));
    const profile = getProfile(userId);
    const owned = Object.keys(BOXES).filter(key => hasItem(profile, BOXES[key].id));
    const key = interaction.options.getString('caixa') ?? (owned.length === 1 ? owned[0] : null);

    if (!owned.length) return interaction.reply(fail('Você não tem nenhuma 🎁 **Caixa de Roupas**. Fabrique uma com `/criar`.'));
    if (!key) {
      return interaction.reply(say([
        '## 🎁 Qual caixa você quer abrir?\nUse `/abrir` escolhendo a caixa.',
        owned.map(k => `🎁 **${boxName(k)}** ×${profile.inventory[BOXES[k].id]}\n-# ${chancesText(k)}`).join('\n'),
      ], { ephemeral: true }));
    }
    const caixa = BOXES[key];
    if (!hasItem(profile, caixa.id)) return interaction.reply(fail(`Você não tem nenhuma 🎁 **${boxName(key)}**.`));

    // Sorteia, entrega e salva antes da animação (um segundo clique já encontra o inventário atualizado)
    const pieces = rollBox(key).map(getItem);
    const repeated = new Set(pieces.filter(p => hasItem(profile, p.id)).map(p => p.id));
    addItem(profile, caixa.id, -1);
    for (const p of pieces) addItem(profile, p.id, 1);
    save();

    const left = profile.inventory[caixa.id] ?? 0;
    const lines = pieces.map(p => `${p.emoji} **${p.name}** ${RARITIES[p.rarity].emoji} *${RARITIES[p.rarity].name}*${repeated.has(p.id) ? ' (repetida)' : ''}\n-# ${OUTFITS[p.outfit].name}`);
    const result = () => box([
      `## 🎁 ${boxName(key)}\n${interaction.user} abriu o baú!`,
      lines.join('\n'),
      `-# Vista com /equipar.${left ? ` Ainda tem ${left} caixa(s) deste rank.` : ''}`,
    ], caixa.color);
    const quiet = { allowedMentions: { users: [] } };

    opening.add(userId);
    try {
      await interaction.deferReply();
      let anim;
      try {
        anim = await renderBoxOpening(key, pieces.map(p => p.id));
      } catch (err) {
        console.error('Animação do baú falhou:', err);
        return await interaction.editReply({ ...view(result()), ...quiet });
      }
      // Durante a animação não aparece o que saiu, para não estragar a surpresa
      const suspense = box(`## 🎁 ${boxName(key)}\n${interaction.user} está abrindo o baú...`, caixa.color);
      await interaction.editReply({ ...withImage(suspense, anim.gif, 'bau.gif'), ...quiet });
      await sleep(anim.duration + 2500); // folga para a imagem carregar
      await interaction.editReply({ ...withImage(result(), anim.png, 'bau.png'), attachments: [], ...quiet });
    } finally {
      opening.delete(userId);
    }
  },
};
