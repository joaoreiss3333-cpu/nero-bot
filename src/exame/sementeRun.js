// Roda a 4ª fase do exame (a Semente) logo depois da parede, no mesmo canal: explica, abre cada rodada com o painel de todo mundo,
// recebe para onde mandar a mana e quanta (menu só para quem clicou) e conta o crescimento. As regras ficam em semente.js.
const crypto = require('crypto');
const path = require('path');
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const S = require('./semente');
const { ic, icon } = require('./paredeIcons');
const { rank } = require('./exameIcons');
const { renderBoard } = require('./sementeArt');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento (um por canal)
const byChannel = new Map(); // id do canal -> id do evento
const HOWTO_GIF = path.join(__dirname, '..', '..', 'assets', 'exame', 'como-semente.gif');
const INTRO_MS = 50_000;
const ROUND_MS = 40_000;

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) ev.cancelled = true;
  return !!ev;
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content.length > 3900 ? content.slice(0, 3890) + '…' : content);
function box(parts, { rows = [], image = false } = {}) { // `image`: true = o painel das sementes (semente.png), ou o nome de outro arquivo anexado (como-semente.gif); aparece depois do 1º texto
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  parts.forEach((p, i) => {
    c.addTextDisplayComponents(text(p));
    if (i === 0 && image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${image === true ? 'semente.png' : image}`)));
  });
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova

const menuRow = (eventId, round) => [new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ex4:${eventId}:${round}:menu`).setLabel('Cuidar da planta').setEmoji(ic('criacao')).setStyle(ButtonStyle.Success),
)];

// O menu de UM candidato: para onde mandar a mana (3 botões) e quanta (5 botões, com o custo). Quando os dois estão escolhidos, está pronto.
function rowsFor(ev, c, pick) {
  const parts = new ActionRowBuilder().addComponents(...S.PART_IDS.map(k =>
    new ButtonBuilder().setCustomId(`ex4:${ev.id}:${ev.round}:p:${k}`).setLabel(S.PARTS[k].name).setStyle(pick?.part === k ? ButtonStyle.Success : ButtonStyle.Primary)));
  const doses = new ActionRowBuilder().addComponents(...Object.entries(S.POWERS).map(([k, w]) =>
    new ButtonBuilder().setCustomId(`ex4:${ev.id}:${ev.round}:d:${k}`).setLabel(`${w.short[0].toUpperCase()}${w.short.slice(1)} (${w.cost})`).setEmoji(icon('mana'))
      .setStyle(pick?.power === Number(k) ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(w.cost > c.mana)));
  return [parts, doses];
}
const closeMenu = async interaction => { await interaction.deferUpdate().catch(() => {}); await interaction.deleteReply().catch(() => {}); };
const vanish = interaction => { setTimeout(() => interaction.deleteReply().catch(() => {}), 2500); };
const menuText = (ev, c, pick) => {
  const r = c.round;
  const lines = [
    `**Rodada ${ev.round}** · ${ic('mana')} Mana: **${c.mana}/${c.player.maxMana}** · Sua planta: **${S.STAGES[S.stageOf(c.growth)].name}**`,
    `${r.cue}.`,
    `${r.lightText}, e ${r.soilText}.`,
    pick?.part ? `Para onde: **${S.PARTS[pick.part].name}**` : 'Para onde mandar a mana? (falta escolher)',
    pick?.power ? `Quanta: **${S.POWERS[pick.power].name}** (custa ${S.costOf(pick.power)})` : 'Quanta mana? (falta escolher)',
  ];
  return lines.join('\n');
};

// ---------- botões dos candidatos ----------
async function handleSeedButton(interaction) {
  const [, eventId, round, kind, value] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = async content => { await interaction.reply({ content, flags: MessageFlags.Ephemeral }); vanish(interaction); };
  if (!ev || ev.round !== Number(round) || !ev.open) return say('Essa rodada já passou. Espere a próxima.');
  const c = ev.players.get(interaction.user.id);
  if (!c) return say('Você não está na lista dos candidatos deste exame.');
  if (c.done) return say('Sua planta já cresceu toda! Descanse, você já fez o seu.');

  const pick = ev.picks.get(c.id) ?? {};
  if (kind === 'p' || kind === 'd') {
    if (kind === 'p') pick.part = value;
    else { if (S.POWERS[value].cost > c.mana) return say('Você não tem mana para essa dose.'); pick.power = Number(value); }
    ev.picks.set(c.id, pick);
    if (pick.part && pick.power) { ev.ready.add(c.id); return closeMenu(interaction); } // as duas escolhas feitas: a mensagem se apaga
    return interaction.update({ content: menuText(ev, c, pick), components: rowsFor(ev, c, pick) });
  }
  ev.ready.delete(c.id); // abriu o menu
  return interaction.reply({ content: menuText(ev, c, pick), components: rowsFor(ev, c, pick), flags: MessageFlags.Ephemeral });
}

// ---------- o exame ----------
// `candidates`: [{ id, name, score }] (score = o que já juntaram nas fases anteriores). Devolve [{ id, name, score, semente }]
// (do melhor total para o pior) ou null se cancelado.
async function runSeedPhase(channel, candidates, { rng = Math.random, introMs = INTRO_MS, roundMs = ROUND_MS } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const ev = { id, round: 0, open: false, picks: new Map(), ready: new Set(), players: new Map() };
  const before = new Map(candidates.map(c => [c.id, c.score ?? 0]));
  for (const cand of candidates) ev.players.set(cand.id, S.newCandidate({ id: cand.id, name: cand.name }));
  events.set(id, ev); byChannel.set(channel.id, id);
  const list = () => [...ev.players.values()];
  const total = c => before.get(c.id) + S.pointsFor(c);
  const picture = label => renderBoard(list(), label);
  const cancelled = async () => {
    if (!ev.cancelled) return false;
    await channel.send(payload(box(['O exame foi cancelado pela staff.']))).catch(() => {});
    return true;
  };
  try {
    await sleep(8_000);
    await channel.send(payload(box([
      `# ${ic('criacao')} Exame de Admissão · 4ª fase: a Semente`,
      [
        `Agora é a hora de dar vida! Cada candidato recebe **uma semente**, num canteiro só dele, e **${S.ROUNDS} rodadas** para fazê-la crescer só com a sua **mana**.`,
        '- ' + ic('criacao') + ' Em cada rodada, aperte **Cuidar da planta** e faça **duas escolhas ao mesmo tempo**: **para onde** mandar a mana (**raízes, caule ou folhas**) e **quanta** (5 níveis). A etiqueta do painel mostra o sintoma da parte fraca: mande a mana justo nela.',
        '- ' + ic('mana') + ' **O bot não diz a quantidade certa nem a parte.** A planta mostra um **sintoma** (descubra qual parte é) e a mana certa depende do **tamanho da planta**, da **luz** e da **terra** do seu canteiro, que você só sente pela descrição. Luz e terra mudam a cada rodada e são diferentes de canteiro para canteiro.',
        '- Mana de menos cresce pouco, e mana demais **queima a semente**. Cada nível é caro e a mana **não volta**: dá para acertar quase todas as rodadas, mas não todas.',
        `Pontos: o tamanho final da planta (até **${S.POINTS_MAX}**). Os estágios são: ${S.STAGES.map(s => s.name).join(', ')}.`,
        '-# A 1ª rodada começa em cerca de 50 segundos: leia com calma.',
      ].join('\n'),
    ], { image: 'como-semente.gif' }), new AttachmentBuilder(HOWTO_GIF, { name: 'como-semente.gif' })));
    await sleep(introMs);

    for (let round = 1; round <= S.ROUNDS; round++) {
      if (await cancelled()) return null;
      if (list().every(c => c.done)) break;
      ev.round = round; ev.picks = new Map(); ev.ready = new Set();
      for (const c of list()) if (!c.done) c.round = S.roll(rng); // cada canteiro tem a sua luz, a sua terra e a sua parte fraca
      const head = `## ${ic('criacao')} Rodada ${round}/${S.ROUNDS}`;
      const msg = await channel.send(payload(box([
        head, 'Cada canteiro tem a sua luz, a sua terra e uma parte fraca. Aperte o botão para ver o seu.',
        `-# Escolha a parte e a mana em **${Math.round(roundMs / 1000)} segundos**. Quem não escolher deixa a planta murchar.`,
      ], { rows: menuRow(id, round), image: true }), await picture(`Rodada ${round}/${S.ROUNDS}`)));
      ev.open = true;
      const end = Date.now() + roundMs;
      while (Date.now() < end && !ev.cancelled && !list().every(c => c.done || ev.ready.has(c.id))) await sleep(1_000);
      ev.open = false;
      if (ev.cancelled) { await msg.edit(payload(box([head, 'Cancelado.']))).catch(() => {}); if (await cancelled()) return null; }

      const lines = [];
      for (const c of list()) {
        if (c.done) continue;
        const choice = ev.ready.has(c.id) ? ev.picks.get(c.id) : null;
        lines.push(`**${c.name}**: ${S.playRound(c, choice).join(' · ')}`);
        c.round = null;
      }
      let body = lines.join('\n') || 'Todas as plantas já cresceram.';
      if (body.length > 3300) body = body.slice(0, 3290) + '…';
      await msg.edit(editPayload(box([`${head} · resultado`, body], { image: true }), await picture(`Rodada ${round}: resultado`))).catch(() => {});
      if (round < S.ROUNDS) await sleep(6_000);
    }

    const final = list().sort((a, b) => total(b) - total(a) || b.growth - a.growth);
    const rows = final.map((c, i) => `${rank(i)} **${c.name}** · ${total(c)} pts (antes ${before.get(c.id)} + semente ${S.pointsFor(c)}) · ${S.STAGES[S.stageOf(c.growth)].name} (${c.growth}%)`);
    await channel.send(payload(box([`# ${ic('criacao')} Fim da 4ª fase: a Semente`, `${rows.join('\n')}\n-# As notas ficam guardadas para as próximas fases.`], { image: true }), await picture('Resultado final')));
    return final.map(c => ({ id: c.id, name: c.name, score: total(c), semente: S.pointsFor(c) }));
  } finally {
    events.delete(id); byChannel.delete(channel.id);
  }
}

module.exports = { runSeedPhase, handleSeedButton, running, cancel };
