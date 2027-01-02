// Espíritos elementares (src/combat/spirits.js): mostra o seu espírito e absorve o pergaminho que você achou.
// Botão de absorver: es:<espírito>:<jogador>. Absorver gasta o pergaminho e não tem volta (um espírito por pessoa).
const fs = require('fs');
const path = require('path');
const {
  SlashCommandBuilder, AttachmentBuilder, MessageFlags, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const { box, view, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { getItem, hasItem } = require('../src/combat/items');
const { getGrimoire, baseOf } = require('../src/combat/grimoires');
const { SPIRITS, spiritOf, claimBlocker, claim, strengthFor } = require('../src/combat/spirits');
const C = require('../src/combat/config');

const GREEN = 0x2f9e6a;
const portraitFile = id => path.join(__dirname, '..', 'site', 'img', 'espiritos', `${id}.jpg`);

// O que o espírito dá, em frases
const bonusText = (s, profile) => {
  const g = getGrimoire(baseOf(profile.grimoire) === s.grimoire ? profile.grimoire : s.grimoire);
  const { scale } = strengthFor(s, 1, g.id);
  return `Todas as magias do Grimório ${g.name} ficam muito mais fortes (força ×${C.RARITY_SCALE[g.rarity]} → ×${Math.round((C.RARITY_SCALE[g.rarity] + scale) * 100) / 100} e +${Math.round(s.power * 100)}% de força) e você ganha a árvore de magias do espírito, na aba dele dentro da árvore do grimório no site.`;
};

// Caixa com o retrato do espírito (anexo) e os botões, se houver
function withPortrait(container, id, components = []) {
  const file = portraitFile(id);
  const out = { components: [container], flags: MessageFlags.IsComponentsV2, files: [] };
  if (fs.existsSync(file)) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${id}.jpg`)));
    out.files.push(new AttachmentBuilder(file, { name: `${id}.jpg` }));
  }
  if (components.length) container.addActionRowComponents(new ActionRowBuilder().addComponents(components));
  return out;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('espirito')
    .setDescription('Veja o seu espírito elemental ou absorva um pergaminho de espírito'),

  async execute(interaction) {
    const userId = interaction.user.id;
    const profile = getProfile(userId);
    const mine = spiritOf(profile);
    if (mine) {
      return interaction.reply(withPortrait(box([
        `## 🍃 Espírito ${mine.name}\n*${mine.title}*`,
        mine.story,
        `${bonusText(mine, profile)}\n-# Em batalha, ligue o **Mergulho Espiritual** para usar a maioria das magias dele.`,
      ], GREEN), mine.id));
    }
    // Pergaminhos que o jogador tem e pode usar
    const usable = Object.values(SPIRITS).filter(s => hasItem(profile, s.scroll) && !claimBlocker(profile, s.id));
    if (!usable.length) {
      const g = profile.grimoire && getGrimoire(profile.grimoire);
      return interaction.reply(fail(`Você ainda não tem um espírito${g ? '' : ' (e ainda nem tem um grimório)'}.\nOs espíritos moram em pergaminhos raros, achados em masmorras e missões: só um jogador do servidor tem cada um, e cada pergaminho só atende quem tem o grimório do elemento dele (a ${SPIRITS.silph.name}, o do ${getGrimoire(SPIRITS.silph.grimoire).name}).`));
    }
    const s = usable[0];
    return interaction.reply(withPortrait(box([
      `## 📜 ${getItem(s.scroll).name}\nO pergaminho vibra: ${s.name}, o ${s.title.toLowerCase()}, quer se ligar a você.`,
      `${bonusText(s, profile)}\n**Não tem volta:** o pergaminho some e você só pode ter um espírito.`,
    ], GREEN), s.id, [new ButtonBuilder().setCustomId(`es:${s.id}:${userId}`).setLabel(`Absorver ${s.name}`).setEmoji('🍃').setStyle(ButtonStyle.Success)]));
  },

  async handleSpiritButton(interaction) {
    const [, id, ownerId] = interaction.customId.split(':');
    if (interaction.user.id !== ownerId) return interaction.reply(fail('Esse pergaminho é de outra pessoa. Use `/espirito` para ver o seu.'));
    const profile = getProfile(interaction.user.id);
    const { error, spirit } = claim(profile, id);
    if (error) return interaction.reply(fail(`Não deu para absorver: ${error}.`));
    save();
    return interaction.update({
      ...withPortrait(box([
        `## 🍃 ${spirit.name} despertou!\n${interaction.user} absorveu o pergaminho e agora tem o espírito **${spirit.name}**, ${spirit.title.toLowerCase()}.`,
        `${bonusText(spirit, profile)}`,
        '-# Abra a árvore de habilidades no site e troque para a aba do espírito para comprar as magias dele.',
      ], GREEN), spirit.id),
      attachments: [],
      allowedMentions: { users: [] },
    });
  },
};
