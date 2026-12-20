// Roda a 4ª fase do exame (o x1) logo depois da parede, no mesmo canal. Primeiro cada candidato escolhe o adversário com /x1 e o outro aceita
// (botão); quem não escolher até acabar o tempo vai para um x1 aleatório com outro que também ficou sem par. Depois o bot faz os x1 um de cada
// vez, em ordem, no motor de batalha de verdade. As regras de pontos ficam em duelo.js. É a última fase: no fim sai a classificação do exame.
const crypto = require('crypto');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder, TextDisplayBuilder } = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const { createBattle, getBattle, endBattle } = require('../combat/battle');
const { panelPayload, asEdit } = require('../combat/render');
const { afterNewPanel } = require('../combat/panel');
const { loadAvatar } = require('../combat/image');
const D = require('./duelo');
const { ic } = require('./paredeIcons');
const { rank } = require('./exameIcons');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento
const byChannel = new Map(); // id do canal -> id do evento
const SELECT_MS = 180_000; // tempo para escolher o adversário
const DUEL_MS = 20 * 60_000; // um x1 que passa disso termina por quem tem mais vida
const INTRO_MS = 25_000;

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) { ev.cancelled = true; if (ev.battle) { endBattle(ev.battle); ev.battle.exam?.resolve(null); } }
  return !!ev;
}
const eventOf = channelId => events.get(byChannel.get(channelId));

// ---------- mensagens ----------
const text = content => new TextDisplayBuilder().setContent(content.length > 3900 ? content.slice(0, 3890) + '…' : content);
const box = (parts, rows = []) => {
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  parts.forEach(p => c.addTextDisplayComponents(text(p)));
  if (rows.length) c.addActionRowComponents(...rows);
  return c;
};
const payload = (container, mentions = []) => ({ components: [container], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: mentions } });
const mention = id => `<@${id}>`;
const free = ev => [...ev.players.keys()].filter(id => !ev.paired.has(id));

// ---------- o comando /x1 (quem escolhe) e os botões de aceitar/recusar ----------
// Devolve o texto de resposta (só para quem usou o comando)
async function choose(interaction) {
  const ev = eventOf(interaction.channelId);
  if (!ev || ev.stage !== 'select') return 'Agora não é a hora de escolher adversário. O /x1 só funciona na fase do x1 do exame.';
  const me = interaction.user.id, target = interaction.options.getUser('oponente');
  if (!ev.players.has(me)) return 'Você não está na lista dos candidatos deste exame.';
  if (!target || !ev.players.has(target.id)) return 'Esse jogador não é candidato deste exame.';
  if (target.id === me) return 'Você não pode enfrentar a si mesmo.';
  if (ev.paired.has(me)) return `Você já tem x1 marcado contra ${mention(ev.paired.get(me))}.`;
  if (ev.paired.has(target.id)) return `${mention(target.id)} já tem x1 marcado com outra pessoa. Escolha outro adversário.`;
  const old = ev.requests.get(me); // um pedido por vez: o novo troca o antigo
  if (old) await old.message.edit(payload(box([`${mention(me)} desistiu de desafiar ${mention(old.to)}.`]))).catch(() => {});
  const message = await interaction.channel.send(payload(box([
    `## ${ic('golpe')} Pedido de x1`,
    `${mention(me)} quer te enfrentar, ${mention(target.id)}! Você aceita?`,
  ], [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ex5:${ev.id}:acc:${me}`).setLabel('Aceitar').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`ex5:${ev.id}:dec:${me}`).setLabel('Recusar').setStyle(ButtonStyle.Danger),
  )]), [target.id]));
  ev.requests.set(me, { to: target.id, message });
  return `Pedido enviado para ${mention(target.id)}. Se ele aceitar, o x1 está marcado.`;
}

async function handleDuelButton(interaction) {
  const [, eventId, kind, fromId] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  const req = ev?.requests.get(fromId);
  if (!ev || ev.stage !== 'select' || !req || req.message.id !== interaction.message.id) return say('Esse pedido não está mais valendo.');
  if (interaction.user.id !== req.to) return say(`Só ${mention(req.to)} pode responder a este pedido.`);
  ev.requests.delete(fromId);
  if (kind === 'dec') return interaction.update(payload(box([`${mention(req.to)} recusou o x1 de ${mention(fromId)}. ${mention(fromId)} pode escolher outro adversário.`]), [fromId]));
  if (ev.paired.has(fromId) || ev.paired.has(req.to)) return interaction.update(payload(box(['Esse pedido não vale mais: um dos dois já tem x1 marcado.'])));
  ev.paired.set(fromId, req.to); ev.paired.set(req.to, fromId);
  ev.order.push([fromId, req.to]);
  // os outros pedidos que envolviam um dos dois não valem mais
  for (const [from, r] of [...ev.requests]) {
    if ([from, r.to].some(id => ev.paired.has(id))) {
      ev.requests.delete(from);
      await r.message.edit(payload(box([`Pedido de ${mention(from)} para ${mention(r.to)}: não vale mais, alguém já tem x1 marcado.`]))).catch(() => {});
    }
  }
  return interaction.update(payload(box([`## ${ic('golpe')} x1 marcado!`, `${mention(fromId)} × ${mention(req.to)}`])));
}

// ---------- o x1 ----------
// Faz UM x1 no canal e devolve { winner: 0 | 1 | null } (0 = o primeiro, 1 = o segundo, null = empate ou cancelado)
async function fight(ev, channel, a, b, label) {
  const battle = createBattle(channel.id, [a], [b]);
  ev.battle = battle;
  let finish;
  const done = new Promise(r => { finish = r; });
  battle.exam = { resolve: finish };
  await Promise.all(battle.players.map(async p => { p.avatar = await loadAvatar(p.avatarUrl); }));
  battle.message = await channel.send(await panelPayload(battle, `${label}\nCada jogador escolhe o setor inicial. O combate começa quando os dois estiverem prontos.`));
  afterNewPanel(battle)?.catch?.(err => console.error(err));
  let timer;
  const result = await Promise.race([done, new Promise(r => { timer = setTimeout(() => r('timeout'), DUEL_MS); })]);
  clearTimeout(timer);
  ev.battle = null;
  if (result === 'timeout') {
    const [pa, pb] = battle.players;
    const winner = D.winnerByHp(pa, pb);
    if (getBattle(channel.id) === battle) endBattle(battle);
    await channel.send(payload(box([`⌛ O tempo do x1 acabou! ${winner === null ? 'Empate na vida' : `**${battle.players[winner].name}** estava com mais vida`}.`])));
    return { winner };
  }
  return { winner: result }; // 0, 1 ou null (cancelado)
}

// `scored`: [{ id, name, score }] (as notas das fases anteriores); `candidates`: [{ id, name, avatarUrl }]. Devolve a classificação final ou null se cancelado.
async function runDuelPhase(channel, scored, candidates, { rng = Math.random, introMs = INTRO_MS, selectMs = SELECT_MS } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const ev = { id, stage: 'intro', players: new Map(candidates.map(c => [c.id, c])), paired: new Map(), requests: new Map(), order: [], battle: null, cancelled: false };
  const score = new Map(scored.map(c => [c.id, c.score ?? 0]));
  const gained = new Map(candidates.map(c => [c.id, 0]));
  events.set(id, ev); byChannel.set(channel.id, id);
  const cancelled = async () => {
    if (!ev.cancelled) return false;
    await channel.send(payload(box(['O exame foi cancelado pela staff.']))).catch(() => {});
    return true;
  };
  const give = (pid, pts) => gained.set(pid, gained.get(pid) + pts);
  const name = pid => ev.players.get(pid).name;
  try {
    await sleep(8_000);
    await channel.send(payload(box([
      `# ${ic('golpe')} Exame de Admissão · 4ª fase: o x1`,
      [
        'Hora de mostrar o que vocês sabem fazer! Esta fase é um **duelo de verdade, um contra um**.',
        `- **Escolha seu adversário** com o comando **/x1**, marcando quem você quer enfrentar. A pessoa escolhida precisa **aceitar** no botão. Se ela recusar, você escolhe outra.`,
        `- Você tem **${Math.round(selectMs / 60000)} minutos**. Quem **não escolher** (nem for escolhido) cai num x1 **aleatório** contra outra pessoa que também ficou sem par. Se sobrar alguém sozinho, ele passa direto (**folga**).`,
        '- Depois, o bot faz os x1 **um de cada vez, em ordem**: os marcados por vocês primeiro, depois os sorteados.',
        `Pontos: vitória **${D.POINTS.win}**, derrota **${D.POINTS.loss}**, folga **${D.POINTS.bye}**.`,
        '-# Candidatos: ' + [...ev.players.keys()].map(mention).join(', '),
      ].join('\n'),
    ]), [...ev.players.keys()]));
    await sleep(introMs);
    if (await cancelled()) return null;

    // 1) escolha dos adversários
    ev.stage = 'select';
    await channel.send(payload(box([`## ${ic('golpe')} Escolham seus adversários!`, `Use **/x1** e marque quem quer enfrentar. Tempo: **${Math.round(selectMs / 60000)} minutos**.`])));
    const end = Date.now() + selectMs;
    let warned = false;
    while (Date.now() < end && !ev.cancelled && free(ev).length > 1) {
      if (!warned && Date.now() > end - selectMs / 3) {
        warned = true;
        await channel.send(payload(box([`⏳ Falta pouco para acabar o tempo! Ainda sem x1: ${free(ev).map(mention).join(', ')}`]), free(ev)));
      }
      await sleep(2_000);
    }
    ev.stage = 'order';
    for (const r of ev.requests.values()) await r.message.edit(payload(box(['O tempo de escolha acabou: este pedido não vale mais.']))).catch(() => {});
    ev.requests.clear();
    if (await cancelled()) return null;

    // 2) quem ficou sem par vai para x1 aleatório (e, se sobrar um, ele tem folga)
    const left = D.pairUp(free(ev), rng);
    const marked = ev.order.length;
    for (const [a, b] of left.pairs) ev.order.push([a, b]);
    const lines = ev.order.map(([a, b], i) => `**${i + 1}.** ${name(a)} × ${name(b)}${i >= marked ? ' _(sorteado)_' : ''}`);
    if (left.bye) { lines.push(`${ic('mana')} **${name(left.bye)}** ficou sem par e tem **folga** (+${D.POINTS.bye} pts).`); give(left.bye, D.POINTS.bye); }
    await channel.send(payload(box([`# ${ic('golpe')} Ordem dos x1`, lines.join('\n') || 'Ninguém para lutar.', '-# Os x1 acontecem um de cada vez. Quem vai lutar, fique de olho no canal!'])));
    await sleep(10_000);

    // 3) os x1, em ordem
    for (const [i, [a, b]] of ev.order.entries()) {
      if (await cancelled()) return null;
      if (getBattle(channel.id)) endBattle(getBattle(channel.id)); // sobras de outra batalha no canal
      const ca = ev.players.get(a), cb = ev.players.get(b);
      await channel.send(payload(box([`## ${ic('golpe')} x1 ${i + 1}/${ev.order.length}: ${mention(a)} × ${mention(b)}`, 'Preparem-se!']), [a, b]));
      const { winner } = await fight(ev, channel, ca, cb, `⚔️ **x1 ${i + 1}/${ev.order.length}** do Exame de Admissão`);
      if (ev.cancelled) { await cancelled(); return null; }
      if (winner === null) { give(a, D.POINTS.draw); give(b, D.POINTS.draw); await channel.send(payload(box([`Sem vencedor: **${ca.name}** e **${cb.name}** ganham ${D.POINTS.draw} pts cada.`]))); }
      else {
        const [w, l] = winner === 0 ? [a, b] : [b, a];
        give(w, D.POINTS.win); give(l, D.POINTS.loss);
        await channel.send(payload(box([`${ic('golpe')} **${name(w)}** venceu **${name(l)}**: +${D.POINTS.win} pts para ${name(w)}, +${D.POINTS.loss} para ${name(l)}.`])));
      }
      if (i < ev.order.length - 1) await sleep(8_000);
    }

    // 4) a classificação final do exame
    const total = pid => (score.get(pid) ?? 0) + gained.get(pid);
    const final = [...ev.players.keys()].sort((x, y) => total(y) - total(x) || gained.get(y) - gained.get(x));
    const rows = final.map((pid, i) => `${rank(i)} **${name(pid)}** · ${total(pid)} pts (antes ${score.get(pid) ?? 0} + x1 ${gained.get(pid)})`);
    await channel.send(payload(box([`# 🏆 Fim do Exame de Admissão`, rows.join('\n'), '-# Parabéns a todos os candidatos! A staff anuncia quem foi aprovado.'])));
    return final.map(pid => ({ id: pid, name: name(pid), score: total(pid), x1: gained.get(pid) }));
  } finally {
    events.delete(id); byChannel.delete(channel.id);
  }
}

module.exports = { runDuelPhase, handleDuelButton, choose, running, cancel };
