// O menu do /treinar e o roteador dos botões `tr:` (menu, explicação e começar da sombra; a concentração abre a Atividade do Discord).
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder } = require('discord.js');
const { getProfile } = require('../combat/profiles');
const R = require('./regras');

const text = content => new TextDisplayBuilder().setContent(content);

// A tela inicial: os dois treinos, quanto cada um rende no nível do jogador e quantos ainda dá para fazer hoje
function menuPayload(userId) {
  const profile = getProfile(userId);
  const left = kind => R.remaining(profile, kind);
  // Treino da concentração em andamento (a Atividade foi fechada no meio) ainda pode ser reaberto, mesmo sem treinos sobrando
  const open = kind => left(kind) > 0 || (kind === 'concentracao' && require('./concentracao').status(userId).emAndamento);
  const line = (emoji, name, kind, what) => `${emoji} **${name}** — ${what}\n-# ${open(kind) ? (R.xpFor(profile.level, kind) ? `Até **${R.xpFor(profile.level, kind)} XP** no seu nível · disponível hoje` : 'Você está no nível máximo: não rende mais XP · disponível hoje') : '✅ **Esgotado** por hoje: volte amanhã'}`;
  const c = new ContainerBuilder().setAccentColor(0xf2c94c)
    .addTextDisplayComponents(text('## 🥋 Campo de Treino\nTreinar rende um pouco de XP, mas bem menos que masmorras e missões. O que cada treino rende cresce junto com o seu nível.'))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      text(line('🧘', 'Treinamento de Concentração', 'concentracao', 'uma Atividade: toque as bolinhas de luz o mais rápido que puder e fuja das pretas.')),
      text(line('👻', 'Treinamento de Sombra', 'sombra', 'vença uma cópia sua, com as mesmas magias e um pouco mais fraca.')),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`tr:m:${userId}:c`).setLabel('Concentração').setEmoji('🧘').setStyle(ButtonStyle.Primary).setDisabled(!open('concentracao')),
      new ButtonBuilder().setCustomId(`tr:m:${userId}:s`).setLabel('Sombra').setEmoji('👻').setStyle(ButtonStyle.Danger).setDisabled(!open('sombra')),
    ));
  return { components: [c], flags: MessageFlags.IsComponentsV2, attachments: [], files: [], allowedMentions: { parse: [] } };
}

// Botões `tr:<ação>:...`. m = escolher um treino, b = voltar ao menu, go = começar a sombra.
async function handleTrainingButton(interaction) {
  const [, action, owner, arg] = interaction.customId.split(':');
  if (interaction.user.id !== owner) return interaction.reply({ content: 'Esse menu é de outra pessoa. Use `/treinar` para abrir o seu.', flags: MessageFlags.Ephemeral });
  const profile = getProfile(owner);
  if (action === 'b') return interaction.update(menuPayload(owner));
  if (action === 'm' && arg === 'c') { // a concentração é uma Atividade do Discord (site/atividade): o clique abre ela
    try { return await interaction.launchActivity(); } catch (err) {
      console.error('[treino] launchActivity:', err.message);
      return interaction.reply({ content: 'Não consegui abrir a Atividade. Entre num canal de voz e tente de novo (ou avise a staff: ela precisa estar ligada no Developer Portal).', flags: MessageFlags.Ephemeral });
    }
  }
  if (action === 'm') return interaction.update(require('./sombra').introPayload(owner, profile));
  if (action === 'go') return require('./sombra').start(interaction);
}

module.exports = { menuPayload, handleTrainingButton };
