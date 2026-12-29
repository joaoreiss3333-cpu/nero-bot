// Mensagens dos poderes demoníacos (demons.js): o sorteio que acontece quando o trevo de 5 folhas sai e o /demonio.
const fs = require('fs');
const path = require('path');
const {
  AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder,
} = require('discord.js');
const { save } = require('./profiles');
const { getGrimoire } = require('./grimoires');
const { cloversOf } = require('./clovers');
const { DEMONS, rollDemon, grantDemon, demonAbilities } = require('./demons');
const { antiMagicBonus } = require('./progression');
const { MAX_LEVEL } = require('./config');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const COLORS = { liebe: 0xc0392b, lucifero: 0x7a4dd8, megicula: 0x4a62c9 };
const EMOJI = { liebe: '🌑', lucifero: '🌀', megicula: '💀' };
const bannerFile = id => path.join(__dirname, '..', '..', 'site', 'img', 'demonios', `${id}.jpg`);

// O que o poder dá, em frases
function givesText(d, profile) {
  if (d.grimoire) {
    const g = getGrimoire(d.grimoire);
    const old = profile?.formerGrimoire && getGrimoire(profile.formerGrimoire);
    return [`O seu grimório virou o **Grimório ${g.name}** (${g.rarity === 'mitico' ? 'mítico' : g.rarity}), só dele: magias de espada, defesa e formas contra a magia.`,
      `Você deixa de ter atributos mágicos e, em troca, ganha pontos físicos a mais conforme sobe de nível (**+${antiMagicBonus(MAX_LEVEL)}** no nível ${MAX_LEVEL}).`,
      old ? `-# Se o seu trevo perder as 5 folhas, o poder vai embora e o Grimório ${old.name} volta.` : '-# Se o seu trevo perder as 5 folhas, o poder vai embora.'].join('\n');
  }
  const n = demonAbilities(d.id).length;
  return [
    n ? `Uma árvore própria de **${n} magias de ${d.power}**, na aba **Demônio** da árvore de habilidades no site, ao lado do seu grimório. Elas valem entre um grimório lendário e um mítico (escala ×${String(d.scale).replace('.', ',')}).`
      : `Uma árvore própria de **${d.power}**, na aba **Demônio** da árvore de habilidades. As magias dela ainda serão definidas.`,
    '-# Se o seu trevo perder as 5 folhas, o poder vai embora (os pontos gastos voltam).',
  ].join('\n');
}

// Caixa com o banner do demônio (anexo) e os textos
function demonBox(d, lines) {
  const container = new ContainerBuilder().setAccentColor(COLORS[d.id] ?? 0x888888);
  const file = bannerFile(d.id);
  const out = { components: [container], flags: MessageFlags.IsComponentsV2, files: [], attachments: [] };
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines[0]));
  if (fs.existsSync(file)) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${d.id}.jpg`)));
    out.files.push(new AttachmentBuilder(file, { name: `${d.id}.jpg` }));
  }
  if (lines.length > 1) container.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.slice(1).join('\n')));
  return out;
}

const mineLines = (d, profile) => [`## ${EMOJI[d.id]} ${d.name}\n*${d.title}* · poder: **${d.power}**`, d.story, givesText(d, profile)];

// Quem acabou de tirar o trevo de 5 folhas (e ainda não tem demônio) sorteia o poder demoníaco, com uma pausa de suspense.
// `interaction` já respondeu (editReply feito): a revelação vai numa mensagem nova.
async function rollAndReveal(interaction, profile, name) {
  if (cloversOf(profile) !== 5 || profile.demon) return null;
  const d = grantDemon(profile, rollDemon());
  save();
  const wait = await interaction.followUp({
    components: [new ContainerBuilder().setAccentColor(0x3a3a48).addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `# 🍀 Cinco folhas...\n*Nos grimórios de cinco folhas habita um demônio. O trevo de **${name}** escurece e algo responde ao chamado...*`))],
    flags: MessageFlags.IsComponentsV2,
  });
  await sleep(4000);
  await interaction.webhook.editMessage(wait.id, demonBox(d, [`# 😈 Um demônio despertou!\n**${name}** recebeu o poder de **${d.name}**.`, ...mineLines(d, profile).slice(0)]));
  return d;
}

module.exports = { rollAndReveal, demonBox, mineLines, bannerFile, COLORS, EMOJI };
