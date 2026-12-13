// Abre uma Caixa de Roupas do inventário: sai uma peça de roupa de personagem, sorteada pela raridade (outfits.js).
const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder, AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const { box, view, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { getItem, addItem, hasItem, RARITIES } = require('../src/combat/items');
const { BOX_ID, OUTFITS, rollBox } = require('../src/combat/outfits');

// Cor da caixa da resposta, a mesma das molduras de raridade do site
const ACCENT = { comum: 0xa9adb5, raro: 0x4a9be0, epico: 0xa673e8, lendario: 0xe8a730, mitico: 0xff4d7d };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('abrir')
    .setDescription('Abre uma Caixa de Roupas do seu inventário'),

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const caixa = getItem(BOX_ID);
    if (!hasItem(profile, BOX_ID)) return interaction.reply(fail(`Você não tem nenhuma ${caixa.emoji} **${caixa.name}**.`));

    const piece = getItem(rollBox());
    const repeated = hasItem(profile, piece.id);
    addItem(profile, BOX_ID, -1);
    addItem(profile, piece.id, 1);
    save();

    const rarity = RARITIES[piece.rarity];
    const left = profile.inventory[BOX_ID] ?? 0;
    const container = box([
      `## ${caixa.emoji} Caixa de Roupas\nSaiu ${piece.emoji} **${piece.name}** ${rarity.emoji} *${rarity.name}*${repeated ? ' (repetida)' : ''}!\n${piece.description}`,
      `-# Peça da ${OUTFITS[piece.outfit].name}. Vista com /equipar.${left ? ` Ainda tem ${left} caixa(s).` : ''}`,
    ], ACCENT[piece.rarity]);

    const art = path.join(__dirname, '..', 'assets', 'roupas', `${piece.id}.png`);
    const files = [];
    if (fs.existsSync(art)) {
      files.push(new AttachmentBuilder(art, { name: `${piece.id}.png` }));
      container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${piece.id}.png`)));
    }
    return interaction.reply({ ...view(container), files });
  },
};
