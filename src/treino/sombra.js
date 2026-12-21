// Treinamento de sombra: o jogador enfrenta uma cópia de si mesmo (as mesmas magias e ranks, trevos, espírito e linhagem), só um pouco mais
// fraca (config.TREINO.sombra.power sobre atributos e vida). É uma batalha de verdade do motor de battle.js; a sombra joga sozinha
// com a mesma cabeça das criaturas da masmorra (dungeon/ai.js). Vencer rende XP; perder não rende nada.
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder,
} = require('discord.js');
const { createBattle, getBattle, endBattle, inAnyBattle, currentPlayer } = require('../combat/battle');
const { getChallenge } = require('../combat/challenge');
const { getProfile, save } = require('../combat/profiles');
const { getCombatStats, getKit, getRanks } = require('../combat/characters');
const { speed } = require('../combat/progression');
const { loadAvatar } = require('../combat/image');
const { panelPayload, asEdit } = require('../combat/render');
const { createCanvas } = require('@napi-rs/canvas');
const R = require('./regras');

const ACCENT = 0x6b2bd9;
const IDLE_MS = 10 * 60 * 1000; // sem ninguém agir por esse tempo, a sombra some e o treino se perde
const text = content => new TextDisplayBuilder().setContent(content);

// O personagem da sombra: os números da ficha de `userId`, reduzidos. Sem os itens equipados (só magias e atributos).
function sombraDe(userId, name, avatarUrl) {
  const real = getCombatStats(userId);
  const f = R.T.sombra.power;
  const attrs = Object.fromEntries(Object.entries(real.attrs).map(([k, v]) => [k, Math.floor(v * f)]));
  return {
    id: `npc:sombra:${userId}`,
    name: `Sombra de ${name}`,
    npc: true,
    avatarUrl,
    abilities: getKit(userId),
    ranks: getRanks(userId),
    stats: { ...real, attrs, maxHp: Math.max(1, Math.round(real.maxHp * f)), gear: {}, itemAbilities: [], speed: speed({ attrs }) },
  };
}

// O retrato da sombra: o do jogador, escurecido e tingido de roxo
async function sombraAvatar(url) {
  const base = await loadAvatar(url, { square: true });
  if (!base) return null;
  const canvas = createCanvas(base.width, base.height);
  const x = canvas.getContext('2d');
  x.drawImage(base, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = 'rgba(28,6,52,.58)';
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.fillStyle = 'rgba(123,63,228,.18)';
  x.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---- Mensagem de explicação (usada pelo menu) ----
function introPayload(userId, profile) {
  const T = R.T.sombra;
  const c = new ContainerBuilder().setAccentColor(ACCENT)
    .addTextDisplayComponents(text([
      '## 🌑 Treinamento de Sombra',
      `Você enfrenta **uma cópia sua**: ela tem as **mesmas magias** que você e luta sozinha, mas é um pouco mais fraca (**${Math.round(T.power * 100)}%** da sua vida e dos seus atributos, sem itens).`,
      '🏆 **Vencer** rende XP. 💀 **Perder** não rende nada (e o treino do dia é gasto).',
      '-# É uma batalha de verdade, no canal: mova-se, ataque e reaja como sempre. Fugir também gasta o treino.',
      `Hoje restam **${R.remaining(profile, 'sombra')}** treino(s) de sombra. XP da vitória no seu nível: **${R.xpFor(profile.level, 'sombra')}**.`,
    ].join('\n')))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`tr:go:${userId}:s`).setLabel('Enfrentar minha sombra').setEmoji('🌑').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`tr:b:${userId}`).setLabel('Voltar').setStyle(ButtonStyle.Secondary),
    ));
  return { components: [c], flags: MessageFlags.IsComponentsV2, attachments: [], files: [], allowedMentions: { parse: [] } };
}

// ---- A luta ----
async function start(interaction) {
  const userId = interaction.user.id;
  const profile = getProfile(userId);
  const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!R.remaining(profile, 'sombra')) return fail('Você já fez todos os treinos de sombra de hoje. Volte amanhã!');
  if (inAnyBattle(userId)) return fail('Você já está no meio de uma batalha.');
  if (getBattle(interaction.channelId) || getChallenge(interaction.channelId)) return fail('Já existe uma batalha neste canal. Espere ela acabar para treinar.');

  await interaction.deferUpdate(); // baixar o retrato e desenhar o mapa pode passar de 3s
  R.consume(profile, 'sombra');
  save();
  const name = profile.name ?? interaction.user.displayName;
  const avatarUrl = profile.portraitUrl ?? interaction.user.displayAvatarURL({ extension: 'png', size: 256 });
  const battle = createBattle(interaction.channelId, [{ id: userId, name, avatarUrl }], [sombraDe(userId, name, avatarUrl)]);
  const me = battle.players.find(p => !p.npc);
  const shadow = battle.players.find(p => p.npc);
  me.avatar = await loadAvatar(avatarUrl, { square: false });
  shadow.avatar = await sombraAvatar(avatarUrl);
  const mid = Math.floor(battle.rows / 2);
  me.pos = { col: 1, row: mid };
  shadow.pos = { col: battle.cols - 2, row: mid };
  battle.phase = 'combat';
  battle.shadow = {
    userId,
    resolve: () => clearTimeout(battle.idleTimer),
    // O texto que fecha o painel final: a vitória rende XP, a derrota não rende nada
    outcome: team => {
      if (team !== 0) return '🌑 A sua sombra levou a melhor desta vez. Sem XP: tente de novo quando quiser.';
      const p = getProfile(userId);
      const text = R.giveXp(p, R.xpFor(p.level, 'sombra'));
      save();
      return `🌑 **Você venceu a própria sombra!**\n${text}`;
    },
  };
  const first = currentPlayer(battle);
  battle.message = await interaction.editReply(asEdit(await panelPayload(
    battle,
    `🌑 Uma sombra se levanta diante de **${name}**, com o mesmo rosto e as mesmas magias. ${first.npc ? 'Ela ataca primeiro.' : 'Você tem a iniciativa.'}`,
  )));
  armIdle(battle);
  if (first.npc) require('../dungeon/ai').runEnemyTurn(battle, 3000);
}

// A sombra some se ninguém agir por um tempo
function armIdle(battle) {
  clearTimeout(battle.idleTimer);
  battle.idleTimer = setTimeout(async () => {
    if (battle.over) return;
    endBattle(battle);
    await battle.message?.edit(asEdit(await panelPayload(battle, '💨 A sombra se dissolveu: ninguém agiu por um bom tempo. O treino se perdeu.', { frozen: true }))).catch(() => {});
  }, IDLE_MS);
}

// A sombra também reage aos golpes: com chance de 45%, usa uma esquiva ou defesa que consiga pagar
function reactionFor(shadow, attack) {
  const { abilitiesOf, reactionBlock } = require('../combat/battle');
  if (Math.random() > 0.45) return null;
  const options = abilitiesOf(shadow, 'reaction').filter(a => !reactionBlock(shadow, a, attack));
  return options.length ? options[Math.floor(Math.random() * options.length)] : null;
}

module.exports = { start, introPayload, armIdle, reactionFor, sombraDe };
