// Mensagens do Discord sobre linhagens (usadas pela ficha e pelo /spinlinhagem)
const { AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder } = require('discord.js');
const C = require('./config');
const lineage = require('./lineages');
const { getGrimoire } = require('./grimoires');
const { ATTRIBUTES } = require('./progression');
const { renderLineage, rarityHex } = require('./ceremony');
const { deferSpin } = require('./spinConfirm');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = content => new TextDisplayBuilder().setContent(content);
const gallery = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));

// Os dados de uma linhagem em linhas. `holder` (ficha): avisa se a afinidade vale para o grimório dele
function lineageText(l, holder) {
  const r = lineage.RARITIES[l.rarity];
  const bonus = Object.entries(lineage.lineagePct(l)).map(([a, n]) => `**+${n}%** ${ATTRIBUTES[a]}`).join(' e ');
  const names = l.affinity.map(id => getGrimoire(id)).filter(Boolean).map(g => `${g.name} (+${lineage.affinityGain(l.rarity, g.rarity)}%)`);
  const demons = lineage.demonAffinity(l);
  const demonMatches = demons.some(d => d.id === holder?.demon);
  const matches = holder?.grimoire && l.affinity.includes(holder.grimoire);
  return [
    `💎 **Raridade:** ${r.name} (${lineage.chanceText(l.rarity)} de chance)`,
    `-# O sangue de ${l.members}.`,
    `💪 **Atributos:** ${bonus}`,
    ...l.traits.map(t => `🧬 ${t}`),
    names.length
      ? `📖 **Afinidade:** ${names.join(', ')}${matches ? ' ✅ **vale para o seu grimório!**' : ''}\n-# O número é quanto as magias do grimório ficam mais fortes, aproximadamente.`
      : '📖 **Afinidade:** nenhum grimório; a força dela está nos atributos e vantagens.',
    ...(demons.length ? [`😈 **Afinidade demoníaca:** ${demons.map(d => `${d.power}, de ${d.name} (+${d.gain}%)`).join('; ')}${demonMatches ? ' ✅ **vale para o seu demônio!**' : ''}`] : []),
  ].join('\n');
}

function resultContainer(l, holder, title, extra = []) {
  const container = new ContainerBuilder().setAccentColor(rarityHex(l.rarity)).addTextDisplayComponents(text(title));
  return (image) => {
    if (image) container.addMediaGalleryComponents(gallery(image)).addSeparatorComponents(new SeparatorBuilder());
    container.addTextDisplayComponents(text([lineageText(l, holder), ...extra].filter(Boolean).join('\n')));
    return container;
  };
}

// Mostra a linhagem que alguém já tem
function showLineage(interaction, l, holder, name) {
  const file = lineage.crestPath(l.id);
  const container = resultContainer(l, holder, `# 🧬 Linhagem ${l.name}\nO sangue de **${name}**.`)(file ? 'attachment://brasao.png' : null);
  return interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [new AttachmentBuilder(file, { name: 'brasao.png' })] : [] });
}

// A roleta e o resultado de um sorteio já salvo na ficha
async function revealLineage(interaction, l, holder, name, { intro, headline, extra = [] }) {
  try {
    await deferSpin(interaction);
    const { gif, png } = await renderLineage(l);
    const roulette = new ContainerBuilder().setAccentColor(0xe8c97a)
      .addTextDisplayComponents(text(intro))
      .addMediaGalleryComponents(gallery('attachment://sorteio.gif'));
    await interaction.editReply({ components: [roulette], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })] });
    await sleep(C.CEREMONY_SPIN_MS);
    const container = resultContainer(l, holder, headline, extra)('attachment://linhagem.png');
    await interaction.editReply({ components: [container], files: [new AttachmentBuilder(png, { name: 'linhagem.png' })], attachments: [] });
  } catch (err) {
    console.error('Falha no sorteio de linhagem:', err);
    // O sorteio já foi salvo: avisa o resultado mesmo sem a animação
    await interaction.editReply({
      components: [resultContainer(l, holder, headline, extra)(null)], flags: MessageFlags.IsComponentsV2, files: [], attachments: [],
    }).catch(() => {});
  }
}

module.exports = { lineageText, showLineage, revealLineage };
