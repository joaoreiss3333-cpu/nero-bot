// A expedição no Discord: a sala de espera (4 vagas), o tópico do grupo, as escolhas por botão e as lutas.
// Fica só na memória: se o bot reiniciar no meio, a expedição some e NÃO gasta a exploração do dia.
const path = require('path');
const fs = require('fs');
const {
  AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, PermissionFlagsBits,
} = require('discord.js');
const C = require('../combat/config');
const { getProfile, save } = require('../combat/profiles');
const { getSetting } = require('../settings');
const { createBattle, getBattle, endBattle, inAnyBattle, currentPlayer } = require('../combat/battle');
const { getMods } = require('../combat/effects');
const { panelPayload, asEdit } = require('../combat/render');
const { loadAvatar } = require('../combat/image');
const { effectiveAttrs } = require('../combat/lineages');
const { getGrimoire } = require('../combat/grimoires');
const { ATTRIBUTES, xpToNext } = require('../combat/progression');
const { passTurn } = require('../combat/panel');
const { text, say, fail } = require('../combat/ui');
const { getDungeon } = require('./dungeons');
const scene = require('./scene');
const R = require('./rules');
const { helpRequest, askWary, stealFinds } = require('./pedidos');
const { TRAPS, COMMON, placeTraps } = require('./traps');

const D = C.DUNGEON;
const MAX_PLAYERS = C.PARTY_MAX_SIZE;
const ASSETS = path.join(__dirname, '..', '..', 'assets', 'dungeons');

const { ondeFica } = require('../viagem/lugares');
const lobbies = new Map(); // channelId -> sala de espera
const runs = new Map(); // id da expedição -> expedição
let nextId = 1;

const runOf = userId => [...runs.values()].find(r => r.members.some(m => m.id === userId));
const lobbyOf = userId => [...lobbies.values()].find(l => l.members.some(m => m.id === userId));
const ocupado = userId => !!(runOf(userId) || lobbyOf(userId)); // o /viajar não deixa sair do lugar no meio disso

// Masmorra deste canal: cada uma fica num lugar do mapa (config.DUNGEON.PLACES); a staff pode abrir entradas extras (/masmorra canal)
const dungeonAt = channelId => getDungeon(
  Object.keys(D.PLACES).find(id => D.PLACES[id].channel === channelId) ?? getSetting('dungeonExtra')?.[channelId]);
const placesText = () => Object.entries(D.PLACES).map(([id, p]) => `${getDungeon(id).emoji} **${getDungeon(id).name}**: ${ondeFica(p.channel)}`).join('\n');
const isStaff = interaction => !!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
// Enquanto a staff não liberar (/masmorra acesso), só a staff explora
const allowed = interaction => getSetting('dungeonOpen') === true || isStaff(interaction);

// Respiro entre as mensagens, para dar tempo de ver a imagem antes da próxima
const pause = () => new Promise(resolve => setTimeout(resolve, D.PAUSE_MS));

function art(dungeon, name) {
  const file = path.join(ASSETS, dungeon.id, name);
  return fs.existsSync(file) ? file : null;
}

// Container com título, texto, imagem (opcional) e botões
function card(body, { image, buttons = [] } = {}) {
  const c = new ContainerBuilder().setAccentColor(C.EMBED_COLOR);
  const files = [];
  if (image) {
    const name = image.name ?? path.basename(image);
    files.push(new AttachmentBuilder(image.buffer ?? image, { name }));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${name}`)));
  }
  c.addTextDisplayComponents(text(body));
  if (buttons.length) {
    c.addSeparatorComponents(new SeparatorBuilder());
    for (let i = 0; i < buttons.length; i += 4) c.addActionRowComponents(new ActionRowBuilder().addComponents(buttons.slice(i, i + 4)));
  }
  return { components: [c], flags: MessageFlags.IsComponentsV2, files };
}

const button = (id, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label.slice(0, 80)).setStyle(style);

// ---------- Sala de espera ----------

// Por que este jogador não pode entrar (texto) ou null
function joinBlocker(dungeon, interaction) {
  const userId = interaction.user.id;
  if (!allowed(interaction)) return 'As masmorras ainda estão em teste: só a staff pode explorar por enquanto.';
  const profile = getProfile(userId);
  if (!profile.name) return 'Só quem tem a ficha aprovada explora masmorras. Use `/ficha`.';
  if (profile.level < dungeon.minLevel) return `**${dungeon.name}** exige o nível **${dungeon.minLevel}** (você está no ${profile.level}).`;
  if (R.usedToday(profile)) return 'Você já explorou uma masmorra hoje. Volte amanhã (o dia vira à meia-noite, horário de Brasília).';
  if (runOf(userId)) return 'Você já está numa expedição.';
  if (lobbyOf(userId)) return 'Você já está esperando um grupo.';
  if (inAnyBattle(userId)) return 'Você está no meio de uma batalha.';
  return null;
}

function memberFrom(interaction) {
  const profile = getProfile(interaction.user.id);
  return {
    id: interaction.user.id,
    name: profile.name ?? interaction.member?.displayName ?? interaction.user.displayName,
    avatarUrl: profile.portraitUrl ?? interaction.user.displayAvatarURL({ extension: 'png', size: 256 }),
  };
}

function lobbyText(lobby) {
  const { dungeon, members } = lobby;
  const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const m = members[i];
    return m ? `**${i + 1}.** ${m.name} · nível ${getProfile(m.id).level}${i === 0 ? ' 👑' : ''}` : `**${i + 1}.** *vaga livre*`;
  });
  return `## ${dungeon.emoji} ${dungeon.name}\n${dungeon.description}\n-# Nível mínimo ${dungeon.minLevel} · de 1 a ${MAX_PLAYERS} exploradores · 1 exploração por dia\n-# 🎁 Só aqui: ${require('./fontes').exclusivosDe(dungeon).map(i => `${i.emoji} ${i.name}`).join(' · ')}\n\n${slots.join('\n')}`;
}

function lobbyPayload(lobby) {
  return card(lobbyText(lobby), {
    image: art(lobby.dungeon, 'capa.jpg'),
    buttons: [
      button('dg:lobby:join', 'Entrar', ButtonStyle.Success).setDisabled(lobby.members.length >= MAX_PLAYERS),
      button('dg:lobby:leave', 'Sair'),
      button('dg:lobby:start', 'Começar', ButtonStyle.Primary),
      button('dg:lobby:cancel', 'Cancelar', ButtonStyle.Danger),
    ],
  });
}

// /explorar masmorra
async function openLobby(interaction) {
  const dungeon = dungeonAt(interaction.channelId);
  if (!dungeon) return interaction.reply(fail(`Não há nenhuma masmorra aqui. As entradas ficam nestes lugares do mapa:\n${placesText()}`));
  const blocker = joinBlocker(dungeon, interaction);
  if (blocker) return interaction.reply(fail(blocker));
  if (lobbies.has(interaction.channelId)) return interaction.reply(fail('Já tem um grupo se formando aqui: clique em **Entrar** nele.'));

  const lobby = { dungeon, channelId: interaction.channelId, members: [memberFrom(interaction)], message: null, timer: null };
  lobbies.set(interaction.channelId, lobby);
  await interaction.reply(lobbyPayload(lobby));
  lobby.message = await interaction.fetchReply();
  lobby.timer = setTimeout(() => closeLobby(lobby, '⌛ O grupo demorou demais para partir.'), D.LOBBY_MS);
}

function closeLobby(lobby, reason) {
  clearTimeout(lobby.timer);
  if (lobbies.get(lobby.channelId) !== lobby) return;
  lobbies.delete(lobby.channelId);
  return lobby.message?.edit(asEdit(card(`## ${lobby.dungeon.emoji} ${lobby.dungeon.name}\n${reason}`))).catch(() => {});
}

async function handleLobby(interaction, action) {
  const lobby = lobbies.get(interaction.channelId);
  if (!lobby || lobby.message?.id !== interaction.message.id) return interaction.reply(fail('Este grupo não está mais se formando.'));
  const userId = interaction.user.id;
  const inside = lobby.members.some(m => m.id === userId);
  const leader = lobby.members[0].id === userId;
  const refresh = () => interaction.update(asEdit(lobbyPayload(lobby)));

  if (action === 'join') {
    if (inside) return interaction.reply(fail('Você já está no grupo.'));
    if (lobby.members.length >= MAX_PLAYERS) return interaction.reply(fail('O grupo está cheio.'));
    const blocker = joinBlocker(lobby.dungeon, interaction);
    if (blocker) return interaction.reply(fail(blocker));
    lobby.members.push(memberFrom(interaction));
    return refresh();
  }
  if (!inside) return interaction.reply(fail('Você não está nesse grupo.'));
  if (action === 'leave') {
    lobby.members = lobby.members.filter(m => m.id !== userId);
    if (lobby.members.length) return refresh();
    await interaction.deferUpdate();
    return closeLobby(lobby, 'O grupo se desfez.');
  }
  if (!leader) return interaction.reply(fail('Só quem abriu o grupo (👑) pode fazer isso.'));
  if (action === 'cancel') {
    await interaction.deferUpdate();
    return closeLobby(lobby, 'A exploração foi cancelada.');
  }
  if (action === 'start') {
    clearTimeout(lobby.timer);
    lobbies.delete(lobby.channelId);
    await interaction.update(asEdit(card(`${lobbyText(lobby)}\n\n⚔️ **O grupo entrou na masmorra!**`, { image: art(lobby.dungeon, 'capa.jpg') })));
    return startRun(lobby);
  }
}

// ---------- Expedição ----------

// Cada grupo ganha um tópico; sem permissão para criar, a expedição acontece no próprio canal
async function roomFor(lobby) {
  try {
    return await lobby.message.startThread({ name: `${lobby.dungeon.name} · ${lobby.members[0].name}`.slice(0, 100), autoArchiveDuration: 60 });
  } catch (err) {
    console.error('Não foi possível criar o tópico da masmorra:', err.message);
    const channel = lobby.message.channel;
    if (getBattle(channel.id) || [...runs.values()].some(r => r.channel.id === channel.id)) return null;
    return channel;
  }
}

async function startRun(lobby) {
  const channel = await roomFor(lobby);
  if (!channel) return lobby.message.channel.send(say('Não consegui criar um tópico e este canal está ocupado. Peça à staff para liberar "Criar tópicos" para o bot.'));
  const { dungeon, members } = lobby;
  const run = {
    id: nextId++, dungeon, channel, members,
    level: R.levelFor(dungeon, members.map(m => getProfile(m.id).level)),
    state: Object.fromEntries(members.map(m => [m.id, { fell: false }])), // hp, mana e energy entram na primeira luta
    bag: Object.fromEntries(members.map(m => [m.id, {}])),
    weight: 0, usedFights: new Set(), usedEvents: new Set(), idle: 0, over: false, question: null, battle: null,
  };
  runs.set(run.id, run);
  try {
    await explore(run);
  } catch (err) {
    console.error('Erro na expedição:', err);
    if (run.battle) endBattle(run.battle);
    runs.delete(run.id); // erro do bot não gasta a exploração do dia
    await channel.send(say('💥 A expedição travou por um erro do bot. A exploração de hoje **não** foi gasta.')).catch(() => {});
  }
}

const mentions = run => run.members.map(m => `<@${m.id}>`).join(' ');

// Barra de progresso da expedição: salas feitas, sala atual, chefe
const progress = (run, stage) => {
  const total = run.dungeon.stages.length;
  return '▰'.repeat(stage) + '▱'.repeat(total - stage) + ' 👑';
};

async function explore(run) {
  const { dungeon, channel } = run;
  await channel.send(card([
    `## ${dungeon.emoji} ${dungeon.name}\n${mentions(run)}\nO grupo desceu as escadas. As criaturas aqui têm nível **${run.level}**.`,
    '-# Vida, mana e energia continuam de uma sala para outra. Os itens e o XP só são entregues se o chefe cair.\n-# ⚠️ Há magias de armadilha escondidas no chão: cuidado onde pisa.',
    dungeon.heat && '-# 🔥 O calor castiga a cada sala nova: quanto mais Resistência, menos dói.',
  ].filter(Boolean).join('\n\n'), { image: art(dungeon, 'capa.jpg') }));

  // masmorras com um jeito próprio de andar (mapa.js, raizes.js) cuidam do caminho até o chefe
  if (dungeon.map || dungeon.engine) {
    await require(`./${dungeon.engine ?? 'mapa'}`).explore(run, mapApi);
    return finale(run);
  }

  for (let stage = 0; stage < dungeon.stages.length && !run.over; stage++) {
    await pause();
    const scorched = stage && dungeon.heat ? `\n🔥 **O calor cobra o preço:** ${swelter(run)}` : '';
    const doors = R.doorsFor(dungeon, stage);
    const image = await scene.doorsImage(dungeon, doors).catch(() => null);
    const hints = image ? '' : `\n${doors.map((d, i) => `**Porta ${i + 1}:** ${d.hint}`).join('\n')}`; // sem a imagem, as pistas vão no texto
    const choice = await ask(run, {
      body: `## 🚪 Sala ${stage + 1} de ${dungeon.stages.length}\n${progress(run, stage)}\nPara onde o grupo vai?${hints}${scorched}${status(run)}`,
      options: doors.map((d, i) => ({ id: String(i), label: `Porta ${i + 1}` })),
      image,
    });
    if (run.over) return;
    await ROOMS[doors[Number(choice)].type](run);
  }
  return finale(run);
}

async function finale(run) {
  const { dungeon } = run;
  if (run.over) return;
  await pause();

  const ending = run.expedition?.finale; // o motor da masmorra pode escolher o final
  const bossId = ending?.bossId ?? R.pick(dungeon.bosses);
  const boss = dungeon.enemies[bossId];
  const intro = ending?.title ?? `## 👑 O coração da masmorra\n${dungeon.stages ? progress(run, dungeon.stages.length) : '👑 Os três selos se encaixam na pedra.'}\nUm portão enorme bloqueia o fim do caminho.`;
  await ask(run, {
    body: intro + status(run),
    options: [{ id: 'ir', label: 'Abrir o portão', style: ButtonStyle.Danger }],
    image: art(dungeon, ending?.art ?? 'portal_chefe.jpg'),
  });
  if (run.over) return;
  const portrait = await scene.bossImage(dungeon, bossId).catch(() => null);
  // o nome já está escrito na imagem
  await run.channel.send(card(portrait ? boss.intro : `## 👑 ${boss.name}\n${boss.intro}`, { image: portrait }));
  await pause();
  // a maré das catacumbas e o ânimo da floresta também valem no chefe
  const base = dungeon.map || dungeon.engine ? require(`./${dungeon.engine ?? 'mapa'}`).setup(run) : undefined;
  const prepare = base && (battle => { base(battle); ending?.prepare?.(battle); });
  if (!(await fight(run, 'boss', { enemyId: bossId, intro: `👑 **${boss.name}** se ergue diante do grupo!`, setup: prepare }))) return;
  // O material do chefe: um para cada um, além do baú
  let trophy = '';
  if (boss.drop) {
    // `dropChance` (padrão 1): cada um sorteia o seu
    const got = run.members.filter(() => Math.random() < (boss.dropChance ?? 1));
    for (const m of got) run.bag[m.id][boss.drop] = (run.bag[m.id][boss.drop] ?? 0) + 1;
    if (got.length) trophy = `\nDe **${boss.name}**, ${got.map(m => `**${m.name}**`).join(', ')} tirou: ${R.lootText({ [boss.drop]: 1 })}`;
  }
  // O troféu do chefe (`theme.trophy`): garantido, um para cada explorador
  if (dungeon.theme?.trophy) {
    for (const m of run.members) run.bag[m.id][dungeon.theme.trophy] = (run.bag[m.id][dungeon.theme.trophy] ?? 0) + 1;
    trophy += `\nCada um guardou um troféu do chefe: ${R.lootText({ [dungeon.theme.trophy]: 1 })}`;
  }
  await reveal(run, dungeon.bossLoot ?? 'raro', { title: '🏆 O tesouro da masmorra', text: `Atrás do chefe, o baú que todos queriam.${trophy}`, image: 'bau_chefe.jpg' });
  if (ending?.extra) await reveal(run, ending.extra, { title: '🔥 O que a fúria escondia', text: 'Vencer a floresta furiosa rende um achado a mais.', image: 'bau_aberto.jpg' });
  await pause();
  return finish(run, 'vitoria');
}

// Vida, mana e energia de cada um (só depois da primeira luta ou de algum dano)
function status(run) {
  const lines = run.members.map(m => {
    const s = run.state[m.id];
    if (s.hp === undefined) return null;
    if (s.fell) return `**${m.name}** · ☠️ caiu, fora da expedição`;
    return `**${m.name}** · ❤️ ${s.hp}/${s.maxHp} · 🔷 ${s.mana}/${s.maxMana} · ⚡ ${s.energy}/${s.maxEnergy}`;
  }).filter(Boolean);
  return lines.length ? `\n\n${lines.join('\n')}` : '';
}

// ---------- Escolhas do grupo ----------

// Pergunta ao grupo e espera os votos. Resolve com o id da opção (null se a expedição acabou).
// Todos votaram: vence a maioria; empatou, o voto de quem lidera decide. Acabou o tempo: vale o que já foi votado.
// `clues` ({ idDoJogador: [linhas] }): cada um lê só o seu pedaço, num aviso que só ele vê
// Botões com ordem que faz sentido (esquerda/direita, cores, maior/menor) não são embaralhados
const KEEP_ORDER = /⬅️|➡️|⬆️|⬇️|Porta|Alavanca|Maior|Menor|Vermelho|Azul|Dourado|^\d/;

async function ask(run, { body, options, image, secret, clues }) {
  if (run.over) return null;
  // a ordem dos botões muda a cada vez: ninguém decora "sempre o segundo"
  if (options.length > 1 && !options.some(o => KEEP_ORDER.test(o.label))) options = R.shuffle(options);
  return new Promise((resolve, reject) => {
    const q = { run, body, options, image, secret, clues, votes: new Map(), message: null, timer: null };
    q.resolve = choice => {
      if (run.question !== q) return;
      clearTimeout(q.timer);
      run.question = null;
      const done = choice !== null && !secret ? `\n\n➡️ **${options.find(o => o.id === choice).label}**` : '';
      q.message?.edit({ components: card(body + done, { image }).components, flags: MessageFlags.IsComponentsV2 }).catch(() => {});
      resolve(choice !== null && secret ? new Map(q.votes) : choice);
    };
    run.question = q;
    q.timer = setTimeout(() => {
      if (!q.votes.size && ++run.idle >= D.MAX_IDLE) return abandon(run, 'Ninguém respondeu por muito tempo.');
      q.resolve(tally(q) ?? R.pick(options).id);
    }, D.VOTE_MS);
    run.channel.send(questionPayload(q)).then(message => { q.message = message; }, reject);
  });
}

function tally(q) {
  const count = {};
  for (const id of q.votes.values()) count[id] = (count[id] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(count));
  if (!top) return null;
  const winners = Object.keys(count).filter(id => count[id] === top);
  const leaderVote = q.votes.get(q.run.members[0].id);
  return winners.includes(leaderVote) ? leaderVote : R.pick(winners);
}

function questionPayload(q) {
  const { run, body, options, image, votes } = q;
  const group = run.members.length > 1;
  const footer = group ? `\n\n-# ${votes.size}/${run.members.length} votaram. ${q.secret ? 'Os votos são secretos.' : `Empate: decide ${run.members[0].name}.`}` : '';
  return card(body + footer, {
    image,
    buttons: [
      ...options.map(o => {
        const n = [...votes.values()].filter(v => v === o.id).length;
        return button(`dg:vote:${run.id}:${o.id}`, group && n && !q.secret ? `${o.label} (${n})` : o.label, o.style ?? ButtonStyle.Primary);
      }),
      ...(q.clues ? [button(`dg:clue:${run.id}`, '🔮 Ver meu fragmento', ButtonStyle.Secondary)] : []),
    ],
  });
}

async function handleVote(interaction, runId, choice) {
  const run = runs.get(Number(runId));
  const q = run?.question;
  if (!q || q.message?.id !== interaction.message.id) return interaction.reply(fail('Essa escolha já passou.'));
  if (!run.members.some(m => m.id === interaction.user.id)) return interaction.reply(fail('Você não faz parte dessa expedição.'));
  if (!q.options.some(o => o.id === choice)) return interaction.reply(fail('Essa opção não existe.'));
  run.idle = 0;
  q.votes.set(interaction.user.id, choice);
  if (q.votes.size < run.members.length) return interaction.update(asEdit(questionPayload(q)));
  await interaction.deferUpdate();
  return q.resolve(tally(q));
}

function handleClue(interaction, runId) {
  const q = runs.get(Number(runId))?.question;
  if (!q?.clues || q.message?.id !== interaction.message.id) return interaction.reply(fail('Essa escolha já passou.'));
  const mine = q.clues[interaction.user.id];
  if (!mine) return interaction.reply(fail('Você não faz parte dessa expedição.'));
  return interaction.reply(say(`## 🔮 Seu fragmento\n${mine.join('\n') || 'Sua lembrança veio em branco.'}`, { ephemeral: true }));
}

// ---------- Salas ----------

// Os números de cada explorador fora da batalha (antes da primeira luta, a ficha cheia)
function ensureState(run) {
  const { getCombatStats } = require('../combat/characters');
  for (const m of run.members) {
    const s = run.state[m.id];
    const stats = getCombatStats(m.id);
    Object.assign(s, { maxHp: stats.maxHp, maxMana: stats.maxMana, maxEnergy: stats.maxEnergy });
    s.hp = Math.min(s.hp ?? stats.maxHp, stats.maxHp);
    s.mana = Math.min(s.mana ?? stats.maxMana, stats.maxMana);
    s.energy = Math.min(s.energy ?? stats.maxEnergy, stats.maxEnergy);
  }
}

// Quem caiu numa luta fica fora do resto da expedição (só volta a explorar amanhã)
const alive = run => run.members.filter(m => !run.state[m.id].fell);

const recover = (s, key, max, fraction) => { s[key] = Math.min(s[max], s[key] + Math.round(s[max] * fraction)); };

// Cada um sorteia o seu e guarda na mochila da expedição. Retorna o texto.
function fillBags(run, kind) {
  return run.members.map(m => {
    const loot = R.rollLoot(run.dungeon, kind);
    for (const [id, qty] of Object.entries(loot)) run.bag[m.id][id] = (run.bag[m.id][id] ?? 0) + qty;
    return `**${m.name}:** ${R.lootText(loot)}`;
  }).join('\n');
}

// Mostra o que veio de um baú (uma cena com a imagem e o que cada um pegou)
const reveal = (run, kind, { title, text: story, image }) => run.channel.send(card(
  `## ${title}\n${story}\n\n${fillBags(run, kind)}\n-# Os itens são entregues quando a masmorra for vencida.`,
  { image: art(run.dungeon, image) },
));

// Quem do grupo é melhor num atributo
function best(run, attr) {
  return (alive(run).length ? alive(run) : run.members)
    .map(m => ({ member: m, points: effectiveAttrs(getProfile(m.id))[attr] ?? 0 }))
    .sort((a, b) => b.points - a.points)[0];
}

// Dano de armadilha/evento: nunca derruba (sobra pelo menos 1 de vida)
function hurt(run, fraction, members = alive(run)) {
  ensureState(run);
  return members.filter(m => !run.state[m.id].fell).map(m => {
    const s = run.state[m.id];
    const damage = Math.min(s.hp - 1, Math.max(1, Math.round(s.maxHp * fraction)));
    s.hp -= damage;
    return `**${m.name}** -${damage} ❤️`;
  }).join(' · ');
}

// O calor das masmorras de lava (`dungeon.heat`): cada um perde um pouco de vida, menos quanto mais Resistência
function swelter(run) {
  ensureState(run);
  return alive(run).map(m => hurt(run, R.heatDamage(run.dungeon.heat, effectiveAttrs(getProfile(m.id)).resistencia ?? 0, run.level), [m])).join(' · ');
}

// Teste em que cada um tenta por si (`option.each`): quem passa leva o prêmio de `success`, quem falha leva o `fail`
function eachTest(run, option) {
  ensureState(run);
  const results = alive(run).map(m => {
    const points = effectiveAttrs(getProfile(m.id))[option.attr] ?? 0;
    const chance = Math.min(0.95, R.testChance(points, run.level) * (option.mult ?? 1));
    const who = `**${m.name}** (${points} de ${ATTRIBUTES[option.attr]})`;
    if (Math.random() >= chance) return `❌ ${who} não conseguiu: ${hurt(run, option.fail.damage, [m])}`;
    if (!option.success.loot) return `✅ ${who} passou.`;
    const loot = R.rollLoot(run.dungeon, option.success.loot);
    for (const [id, qty] of Object.entries(loot)) run.bag[m.id][id] = (run.bag[m.id][id] ?? 0) + qty;
    return `✅ ${who} passou e pegou: ${R.lootText(loot)}`;
  });
  return [option.text, ...results].join('\n');
}

// Uma escolha do grupo. `next` no resultado abre outra escolha em seguida; `forfeit` devolve a mochila ao que era
// antes do evento (`before`).
// Cada vez que o evento aparece, a sorte de cada opção muda: não existe um caminho que seja sempre o melhor
const luck = () => 0.6 + Math.random() * 0.65;

async function playEvent(run, event, image, before) {
  event = { ...event, options: event.options.map(o => (o.chance !== undefined
    ? { ...o, chance: Math.min(0.95, Math.max(0.1, o.chance * luck())) }
    : o.attr ? { ...o, mult: (o.mult ?? 1) * luck() } : o)) };
  // às vezes uma opção esconde uma surpresa: uma armadilha ou um achado a mais (ninguém sabe qual)
  const hidden = event.options.filter(o => !o.each && !o.betray && !o.next && (o.attr || o.chance !== undefined || o.success?.loot));
  const twist = hidden.length && Math.random() < 0.4 ? { id: R.pick(hidden).id, kind: R.pick(['trap', 'bonus']) } : null;
  const options = event.options.map(o => ({ id: o.id, label: o.label }));
  const trick = Math.max(0, ...event.options.map(o => o.betray?.chance ?? 0));
  const traitor = Math.random() < trick;
  const choice = trick
    ? await askWary(run, mapApi, { body: `## 📜 ${event.title}\n${event.text}`, options, image, traitor })
    : await ask(run, { body: `## 📜 ${event.title}\n${event.text}${status(run)}`, options, image });
  if (run.over) return;
  const option = event.options.find(o => o.id === choice);
  if (option.each) return void (await run.channel.send(card(eachTest(run, option), { image })));

  let success = true;
  let who = '';
  if (option.attr) {
    const hero = best(run, option.attr);
    success = Math.random() < Math.min(0.95, R.testChance(hero.points, run.level) * (option.mult ?? 1));
    who = `-# ${hero.member.name} tentou com ${hero.points} de ${ATTRIBUTES[option.attr]}: ${success ? 'deu certo!' : 'não deu.'}\n`;
  } else if (option.chance !== undefined) success = Math.random() < option.chance;
  const outcome = success ? option.success : option.fail;
  if (outcome.forfeit) for (const m of run.members) run.bag[m.id] = { ...before[m.id] };
  await run.channel.send(card(who + applyOutcome(run, outcome), { image: success && outcome.loot ? art(run.dungeon, 'bau_aberto.jpg') : image }));
  // `ambush`: o resultado desperta uma luta (como os impostores do viajante). `ambush.loot`: bolsa de quem vence
  if (twist?.id === option.id && success && !outcome.ambush && !run.over && alive(run).length) {
    await pause();
    if (twist.kind === 'trap') await run.channel.send(card(`## ⚠️ Havia uma armadilha escondida\nNinguém viu o mecanismo até ele estalar.\n${hurt(run, 0.12)}`, { image }));
    else await reveal(run, 'raro', { title: '✨ Havia mais escondido', text: 'Atrás do que o grupo pegou, tinha isto:', image: 'bau_aberto.jpg' });
  }
  if (outcome.ambush && !run.over) {
    await pause();
    const won = await fight(run, 'combate', { fight: outcome.ambush, intro: `⚔️ ${outcome.ambush.intro}` });
    if (won && outcome.ambush.loot) await reveal(run, outcome.ambush.loot, { title: '🎒 O que sobrou da briga', text: 'Entre os destroços, havia isto:', image: 'bau_aberto.jpg' });
  }
  if (success && traitor && option.betray && !run.over && alive(run).length) {
    await pause();
    const b = option.betray;
    const lines = [b.text, b.steal && stealFinds(run, mapApi).join('\n'), b.damage && hurt(run, b.damage)].filter(Boolean);
    await run.channel.send(card(`## 🗡️ Passaram a perna em vocês\n${lines.join('\n')}`, { image }));
    if (b.ambush && !run.over) {
      await pause();
      await fight(run, 'combate', { fight: b.ambush, intro: `⚔️ ${b.ambush.intro}` });
    }
  }
  if (outcome.next && !run.over) {
    await pause();
    await playEvent(run, outcome.next, image, before);
  }
}

function applyOutcome(run, outcome) {
  ensureState(run);
  const lines = [outcome.text];
  if (outcome.damage) lines.push(hurt(run, outcome.damage));
  if (outcome.heal) {
    for (const m of alive(run)) recover(run.state[m.id], 'hp', 'maxHp', outcome.heal);
    lines.push(`❤️ O grupo recuperou ${Math.round(outcome.heal * 100)}% da vida.`);
  }
  for (const [key, fraction] of Object.entries(outcome.restore ?? {})) {
    const max = key === 'mana' ? 'maxMana' : 'maxEnergy';
    for (const m of alive(run)) recover(run.state[m.id], key, max, fraction);
    lines.push(`${key === 'mana' ? '🔷' : '⚡'} O grupo recuperou ${Math.round(fraction * 100)}% de ${key === 'mana' ? 'mana' : 'energia'}.`);
  }
  for (const [key, fraction] of Object.entries(outcome.drain ?? {})) {
    const max = key === 'mana' ? 'maxMana' : 'maxEnergy';
    for (const m of alive(run)) run.state[m.id][key] = Math.max(0, run.state[m.id][key] - Math.round(run.state[m.id][max] * fraction));
    lines.push(`-# Cada um gastou ${Math.round(fraction * 100)}% de ${key === 'mana' ? 'mana' : 'energia'}.`);
  }
  if (outcome.loot) lines.push(`🎁 **O que vocês acharam:**\n${fillBags(run, outcome.loot)}`);
  return lines.join('\n');
}

const ROOMS = {
  async combate(run) {
    let options = run.dungeon.fights.filter(f => !run.usedFights.has(f.id));
    if (!options.length) options = run.dungeon.fights;
    const chosen = R.pick(options);
    run.usedFights.add(chosen.id);
    await fight(run, 'combate', { fight: chosen, intro: `⚔️ ${chosen.text}` });
  },

  async elite(run) {
    const enemyId = R.pick(run.dungeon.elites);
    await fight(run, 'elite', { enemyId, intro: `☠️ **${run.dungeon.enemies[enemyId].name}** bloqueia a passagem!` });
  },

  async bau(run) {
    const trapped = Math.random() < 0.35;
    const fancy = Math.random() < 0.2;
    const image = art(run.dungeon, fancy ? 'bau_enfeitado.jpg' : 'bau_velho.jpg');
    const open = { id: 'abrir', label: 'Abrir o baú', style: ButtonStyle.Success };
    const leave = { id: 'deixar', label: 'Deixar para lá', style: ButtonStyle.Secondary };
    const intro = `## 🎁 Um baú\n${fancy ? 'Um baú de ouro pálido, trabalhado. Parece valioso.' : 'Um baú velho, coberto de poeira.'}`;
    let choice = await ask(run, { body: intro + status(run), options: [open, { id: 'examinar', label: 'Examinar (Inteligência)' }, leave], image });
    if (choice === 'examinar') {
      const who = best(run, 'inteligencia');
      const thinksTrapped = R.reading(trapped, who.points, run.level);
      const sure = Math.round(R.readChance(who.points, run.level) * 100);
      const finding = thinksTrapped
        ? `${who.member.name} acha que **tem algo errado** com esse baú. **${sure}%** de chance de estar certo.`
        : `${who.member.name} acha que o baú **parece seguro**. **${sure}%** de chance de estar certo.`;
      choice = await ask(run, { body: `${intro}\n\n🔮 ${finding}\n-# É só um palpite: quanto mais Inteligência, mais ele acerta.`, options: [open, leave], image });
    }
    if (run.over) return;
    if (choice !== 'abrir') return void (await run.channel.send(say('O grupo deixou o baú para trás.')));
    if (!trapped) return void (await reveal(run, fancy ? 'raro' : 'comum', { title: '🎁 O baú se abriu!', text: 'Dentro, havia isto:', image: 'bau_aberto.jpg' }));
    if (Math.random() < 0.7) {
      await run.channel.send(card('## 🫀 O baú está vivo!\nA tampa se abre e lá dentro há tripas pulsando e uma fileira de dentes.', { image: art(run.dungeon, 'mimico.png') }));
      await pause();
      if (await fight(run, 'mimico', { intro: '🫀 O **Baú Devorador** ataca!' })) {
        await reveal(run, fancy ? 'raro' : 'comum', { title: '🎁 O que o Devorador guardava', text: 'No meio das tripas havia coisas de outros exploradores.', image: 'bau_aberto.jpg' });
      }
      return;
    }
    // magia de armadilha na tampa: pega o grupo inteiro (só o dano; efeito de turno é coisa de luta)
    ensureState(run);
    const type = R.pick(run.dungeon.traps?.types ?? COMMON);
    const jumped = alive(run).filter(m => Math.random() < R.trapDodge(effectiveAttrs(getProfile(m.id)).destreza ?? 0, run.level));
    const hit = alive(run).filter(m => !jumped.includes(m));
    const lines = [
      hit.length && hurt(run, TRAPS[type].damage + 0.02, hit),
      jumped.length && `🍃 ${jumped.map(m => m.name).join(' e ')} ${jumped.length > 1 ? 'saltaram' : 'saltou'} para fora a tempo.`,
    ].filter(Boolean).join('\n');
    await run.channel.send(card(`## ${TRAPS[type].emoji} ${TRAPS[type].name}!\nUm círculo mágico se acende na tampa.\n${lines}`, { image: art(run.dungeon, 'armadilha.jpg') }));
  },

  async evento(run) {
    // às vezes, no lugar do evento, alguém pede ajuda (até duas vezes por expedição)
    if ((run.helps ?? 0) < 2 && Math.random() < 0.35) {
      run.helps = (run.helps ?? 0) + 1;
      return helpRequest(run, mapApi);
    }
    let options = run.dungeon.events.filter(e => !run.usedEvents.has(e.id));
    if (!options.length) options = run.dungeon.events;
    const event = R.pick(options.flatMap(e => Array(e.weight ?? 1).fill(e)));
    run.usedEvents.add(event.id);
    const image = art(run.dungeon, `ev_${event.image ?? event.id}.jpg`);
    if (event.stranger) return stranger(run, event, image);
    await playEvent(run, event, image, Object.fromEntries(run.members.map(m => [m.id, { ...run.bag[m.id] }])));
  },

  async descanso(run) {
    ensureState(run);
    for (const m of alive(run)) {
      const s = run.state[m.id];
      recover(s, 'hp', 'maxHp', D.REST.hp);
      recover(s, 'mana', 'maxMana', D.REST.mana);
      recover(s, 'energy', 'maxEnergy', D.REST.energy);
    }
    await ask(run, {
      body: `## 🔥 Um lugar para respirar\nUma fonte limpa e restos de uma fogueira. O grupo recuperou o fôlego.${status(run)}`,
      options: [{ id: 'seguir', label: 'Seguir' }],
      image: art(run.dungeon, 'descanso.jpg'),
    });
  },
};

// Alguém no caminho que pode ser um cavaleiro aliado ou um inimigo disfarçado. Dá para desconfiar antes
// (Inteligência), mas o palpite pode errar.
async function stranger(run, event, image) {
  const s = event.stranger;
  const hostile = Math.random() < s.hostile;
  const help = { id: 'ajudar', label: s.help, style: ButtonStyle.Success };
  const leave = { id: 'deixar', label: s.leave, style: ButtonStyle.Secondary };
  const intro = `## 📜 ${event.title}\n${event.text}`;
  let choice = await ask(run, { body: intro + status(run), options: [help, { id: 'desconfiar', label: 'Observar (Inteligência)' }, leave], image });
  if (choice === 'desconfiar') {
    const who = best(run, 'inteligencia');
    const thinks = R.reading(hostile, who.points, run.level) ? '**é um inimigo** disfarçado' : '**é um aliado**';
    const sure = Math.round(R.readChance(who.points, run.level) * 100);
    choice = await ask(run, { body: `${intro}\n\n🔮 ${who.member.name} acha que ${thinks}. **${sure}%** de chance de estar certo.\n-# É só um palpite: quanto mais Inteligência, mais ele acerta.`, options: [help, leave], image });
  }
  if (run.over) return;
  if (choice !== 'ajudar') return void (await run.channel.send(say(s.left)));
  if (!hostile) {
    const outcome = R.pick(s.friend);
    return void (await run.channel.send(card(applyOutcome(run, outcome), { image: art(run.dungeon, 'aliado.png') })));
  }
  const foe = R.pick(s.foe);
  await run.channel.send(say(foe.text));
  await pause();
  const won = await fight(run, 'combate', { fight: foe, intro: `⚔️ ${foe.intro}` });
  if (won && foe.loot) await reveal(run, foe.loot, { title: '🎒 A bolsa do impostor', text: 'O que ele carregava agora é de vocês.', image: 'bau_aberto.jpg' });
}

// O que as masmorras de mapa (mapa.js) usam daqui
const percent = fraction => Math.round(fraction * 100);
const mapApi = {
  ask: (...a) => ask(...a), fight: (...a) => fight(...a), card, pause, status, art, alive, best, hurt, reveal, eachTest,
  heal(run, fraction, members = alive(run)) {
    ensureState(run);
    for (const m of members) recover(run.state[m.id], 'hp', 'maxHp', fraction);
    return '';
  },
  restore(run, fraction) {
    ensureState(run);
    for (const m of alive(run)) for (const [key, max] of [['mana', 'maxMana'], ['energy', 'maxEnergy']]) recover(run.state[m.id], key, max, fraction);
  },
  drain(run, key, fraction) {
    applyOutcome(run, { text: '', drain: { [key]: fraction } });
    return `-# Cada um gastou ${percent(fraction)}% de ${key === 'mana' ? 'mana' : 'energia'}.`;
  },
  spend(run, member, key, fraction) {
    ensureState(run);
    const s = run.state[member.id];
    s[key] = Math.max(0, s[key] - Math.round(s[key === 'mana' ? 'maxMana' : 'maxEnergy'] * fraction));
  },
  // só alguns ganham (cada um sorteia o seu)
  give: (run, members, kind) => members.map(m => {
    const loot = R.rollLoot(run.dungeon, kind);
    for (const [id, qty] of Object.entries(loot)) run.bag[m.id][id] = (run.bag[m.id][id] ?? 0) + qty;
    return `**${m.name}:** ${R.lootText(loot)}`;
  }).join('\n'),
};

// ---------- Lutas ----------

// Põe os exploradores na esquerda e as criaturas na direita
function placeSides(battle) {
  const total = battle.players.length;
  battle.cols = Math.min(14, Math.max(9, 7 + total));
  battle.rows = Math.max(6, Math.round(battle.cols * 0.62));
  for (const team of [0, 1]) {
    const side = battle.players.filter(p => p.team === team);
    side.forEach((p, i) => {
      const row = Math.min(battle.rows - 1, Math.round(((i + 1) * battle.rows) / (side.length + 1)));
      p.pos = { col: team === 0 ? 1 : battle.cols - 2 - (team === 1 && i % 2 && side.length > 3 ? 1 : 0), row };
    });
  }
  const foes = battle.players.filter(p => p.team === 1);
  if (foes.some(p => p.size > 1)) require('../missions/combate').arrumarGrandes(battle, foes);
}

// Uma luta da expedição. Resolve true se o grupo venceu.
async function fight(run, type, { fight: def, enemyId, intro, setup }) {
  if (run.over) return false;
  ensureState(run);
  const foes = R.encounter(run.dungeon, type, { fight: def, enemyId, level: run.level, group: alive(run).length });
  if (getBattle(run.channel.id)) endBattle(getBattle(run.channel.id));
  const battle = createBattle(run.channel.id, alive(run), foes);
  run.battle = battle;
  await Promise.all(battle.players.map(async p => { p.avatar = await loadAvatar(p.avatarUrl, { square: p.npc }); }));
  for (const p of battle.players.filter(q => !q.npc)) {
    const s = run.state[p.id];
    p.hp = Math.max(1, Math.min(p.maxHp, s.hp));
    p.mana = Math.min(p.maxMana, s.mana);
    p.energy = Math.min(p.maxEnergy, s.energy);
    p.hpHistory = [p.hp];
  }
  placeSides(battle);
  placeTraps(battle, run.dungeon.traps?.count ?? D.TRAPS, run.dungeon.traps?.types);
  battle.phase = 'combat';
  battle.dungeon = {
    type, // 'boss' e 'elite' ganham destaque no painel (combat/livro.js)
    runId: run.id, leaderId: alive(run)[0].id, mapArt: art(run.dungeon, 'chao.jpg'),
    totalHp: foes.reduce((sum, f) => sum + f.stats.maxHp, 0), // para repartir o XP da luta entre as criaturas
  };
  setup?.(battle);
  const won = new Promise(resolve => { battle.dungeon.resolve = resolve; });
  run.fightType = type;
  // Luta comum ou de elite: antes do mapa, aparecem as criaturas
  if (type === 'combate' || type === 'elite') {
    const books = Object.fromEntries(foes.filter(f => f.grimoireId).map(f => [f.id.split(':')[1], getGrimoire(f.grimoireId).name]));
    const image = await scene.foesImage(run.dungeon, foes.map(f => f.id.split(':')[1]), books).catch(() => null);
    await run.channel.send(card(`## ${intro}`, { image }));
    await pause();
    intro = 'A batalha começou!';
  }
  battle.message = await run.channel.send(await panelPayload(battle, intro));
  const { afterNewPanel } = require('../combat/panel');
  afterNewPanel(battle)?.catch?.(err => console.error(err));
  return won;
}

// Uma criatura caiu: mostra na hora o XP que ela rendeu (a parte da luta proporcional à vida dela). O XP é entregue
// só quando a masmorra for vencida. Retorna a linha do log.
function killLine(battle, creature) {
  const extra = battle.dungeon.objective ? require(`./${battle.dungeon.engine ?? 'mapa'}`).onFall(battle, creature) : '';
  const run = runs.get(battle.dungeon.runId);
  if (!run || !battle.dungeon.totalHp || creature.revived) return extra;
  const share = D.XP_WEIGHT[run.fightType] * creature.maxHp / battle.dungeon.totalHp;
  const parts = run.members.map(m => {
    const level = getProfile(m.id).level;
    const xp = level >= C.MAX_LEVEL ? 0 : Math.round(share * R.levelShare(level) * xpToNext(level));
    return run.members.length > 1 ? `${m.name} +${xp}` : `+${xp}`;
  });
  return [`✨ **${creature.name}** rendeu **${parts.join(' · ')} XP**. -# entregue quando a masmorra for vencida`, extra].filter(Boolean).join('\n');
}

// Chamado pelo painel quando um lado inteiro caiu. Retorna o texto do painel final; o que vem depois fica em
// battle.dungeon.after, que o painel chama quando a mensagem já foi enviada.
function onBattleEnd(battle, team) {
  const run = runs.get(battle.dungeon.runId);
  if (!run) return '';
  run.battle = null;
  for (const p of battle.players.filter(q => !q.npc)) {
    const s = run.state[p.id];
    s.maxHp = p.maxHp;
    if (p.hp <= 0) { s.fell = true; s.hp = 0; } else s.hp = p.hp;
    s.mana = p.mana;
    s.energy = p.energy;
    if (team === 0) {
      recover(s, 'mana', 'maxMana', D.AFTER_FIGHT.mana);
      recover(s, 'energy', 'maxEnergy', D.AFTER_FIGHT.energy);
    }
  }
  const resolve = battle.dungeon.resolve;
  if (team === 0) {
    run.weight += D.XP_WEIGHT[run.fightType];
    battle.dungeon.after = () => setTimeout(() => resolve(true), D.PAUSE_MS); // dá tempo de ver o fim da luta
    return run.fightType === 'boss' ? '🏆 O chefe caiu!' : '✅ Caminho livre. O grupo recupera um pouco de mana e energia. Quem caiu fica fora do resto da expedição.';
  }
  battle.dungeon.after = async () => {
    await finish(run, 'derrota').catch(err => console.error(err));
    resolve(false);
  };
  return '☠️ O grupo inteiro caiu.';
}

// Chamado pelo painel a cada turno novo: a criatura joga sozinha; o jogador tem um tempo para agir
function onTurn(battle) {
  clearTimeout(battle.idleTimer);
  const me = currentPlayer(battle);
  const run = runs.get(battle.dungeon.runId);
  if (!run) return;
  const event = battle.dungeon.objective ? require(`./${battle.dungeon.engine ?? 'mapa'}`).onTurn(battle) : '';
  if (event) battle.message?.channel.send(say(event)).catch(() => {});
  if (me.npc) {
    return require('./ai').runEnemyTurn(battle, D.NPC_DELAY_MS).catch(err => console.error('Turno da criatura:', err));
  }
  const panel = battle.message;
  battle.idleTimer = setTimeout(() => {
    if (battle.over || battle.pending || battle.message !== panel || getMods(me).skipTurn) return;
    if (++run.idle >= D.MAX_IDLE) return abandon(run, 'Ninguém agiu por muito tempo.');
    const { passTurn } = require('../combat/panel');
    passTurn(battle, `⌛ ${me.name} demorou demais e perdeu o turno.`).catch(err => console.error(err));
  }, D.TURN_MS);
}

// Alguém apertou um botão ou usou uma habilidade: o grupo está acordado
function awake(battle) {
  const run = battle?.dungeon && runs.get(battle.dungeon.runId);
  if (run) run.idle = 0;
}

// ---------- Fim ----------

function abandon(run, reason, outcome = 'abandono') {
  if (run.over) return;
  const battle = run.battle;
  const resolve = battle?.dungeon.resolve;
  if (battle) endBattle(battle);
  return finish(run, outcome, reason).catch(err => console.error(err)).then(() => resolve?.(false));
}

// 'vitoria' | 'derrota' | 'abandono' | 'fuga'. Qualquer um gasta a exploração do dia; só a vitória dá recompensas.
async function finish(run, outcome, reason = '') {
  if (run.over) return;
  run.over = true;
  run.question?.resolve(null);
  runs.delete(run.id);

  let leveled = false;
  const notes = {}; // o XP de cada um, para a imagem
  const lines = run.members.map(m => {
    const profile = getProfile(m.id);
    profile.dungeonDay = R.today();
    if (outcome !== 'vitoria') return null;
    require('../missions/eventos').registrar(m.id, 'masmorra'); // missões diárias/semanais
    if (run.members.length > 1) require('../missions/eventos').registrar(m.id, 'masmorra_grupo');
    const { fell } = run.state[m.id];
    const got = R.giveRewards(profile, { weight: run.weight, bag: run.bag[m.id], fell });
    const items = Object.keys(got.items).length ? `\n🎒 ${R.lootText(got.items)}` : '';
    if (got.to > got.from) leveled = true;
    notes[m.id] = `+${got.xp} XP`;
    const level = got.to > got.from ? ` · 🎉 subiu para o nível **${got.to}**` : '';
    return `**${m.name}**${fell ? ' (caiu: metade das recompensas)' : ''}\n✨ ${notes[m.id]}${level}${items}`;
  }).filter(Boolean);
  save();

  const title = {
    vitoria: `## 🏆 Masmorra vencida!\n${run.dungeon.name} foi conquistada.`,
    derrota: `## ☠️ A expedição fracassou\nO grupo foi resgatado de ${run.dungeon.name} de mãos vazias.`,
    abandono: `## 🏳️ Expedição abandonada\n${reason}`,
    fuga: `## 🚪 O grupo fugiu!\nTodos saíram de ${run.dungeon.name} vivos, mas sem nada nas mãos.`,
  }[outcome];
  const footer = leveled ? '-# Use /distribuir para gastar os pontos novos.' : '-# A exploração de hoje foi usada.';
  const image = await Promise.all(run.members.map(async m => ({ name: m.name, avatar: await loadAvatar(m.avatarUrl), note: notes[m.id], fell: !!run.state?.[m.id]?.fell })))
    .then(people => scene.endImage(run.dungeon, outcome, people)).catch(() => null);
  // com a imagem, o título e o XP já estão nela
  const story = image ? title.split('\n').slice(1).join('\n') : title;
  const gains = image ? lines.map(l => l.replace(/\n✨ \+\d+ XP( · )?/, (_, up) => (up ? '\n' : ''))) : lines;
  await run.channel.send(card([story, gains.join('\n\n'), footer].filter(Boolean).join('\n\n'), { image })).catch(err => console.error(err));
  closeThread(run.channel);
}

// Quem lidera tenta fugir no turno dele. Dando certo, a expedição acaba (sem recompensas e gastando a exploração do dia).
async function tryFlee(battle, me) {
  const run = runs.get(battle.dungeon.runId);
  if (!run) return;
  const alive = battle.players.filter(p => !p.npc && p.hp > 0);
  const points = alive.reduce((sum, p) => sum + (p.attrs?.destreza ?? 0), 0) / alive.length;
  const boss = run.fightType === 'boss';
  if (Math.random() < R.fleeChance(points, run.level, boss)) {
    await battle.message.edit(asEdit(await panelPayload(battle, `🚪 ${me.name} gritou para recuar e o grupo **escapou**!`, { frozen: true })));
    return abandon(run, '', 'fuga');
  }
  return passTurn(battle, `🚪 ${me.name} tentou fugir, mas ${boss ? 'o chefe bloqueou a saída' : 'as criaturas cercaram o grupo'}. O turno foi perdido.`);
}

// Fecha o tópico da expedição (trancado e arquivado) depois de um tempo para o grupo ler o resumo.
// Quando a expedição aconteceu no próprio canal (sem tópico), não há o que fechar.
function closeThread(channel) {
  if (!channel.isThread?.()) return;
  setTimeout(async () => {
    await channel.setLocked(true).catch(() => {}); // sem a permissão de gerenciar tópicos, só arquiva
    await channel.setArchived(true).catch(err => console.error('Não foi possível fechar o tópico:', err.message));
  }, D.CLOSE_MS);
}

// Expedição que está neste canal (tópico)
const runAt = channelId => [...runs.values()].find(r => r.channel.id === channelId);

async function handleDungeonButton(interaction) {
  const [, kind, a, b] = interaction.customId.split(':');
  if (kind === 'lobby') return handleLobby(interaction, a);
  if (kind === 'vote') return handleVote(interaction, a, b);
  if (kind === 'clue') return handleClue(interaction, a);
}

module.exports = {
  openLobby, handleDungeonButton, onBattleEnd, killLine, onTurn, awake, abandon, tryFlee, runAt, runOf, ocupado, dungeonAt,
};
