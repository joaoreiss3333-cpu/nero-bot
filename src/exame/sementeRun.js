// Roda a 4ª fase do exame (a Semente) logo depois da parede, no mesmo canal: explica, abre cada rodada com o painel de todo mundo,
// recebe a magia e a dose de mana (menu só para quem clicou) e conta o crescimento. As regras ficam em semente.js.
const crypto = require('crypto');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const S = require('./semente');
const { ic } = require('./paredeIcons');
const { rank } = require('./exameIcons');
const { renderBoard } = require('./sementeArt');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento (um por canal)
const byChannel = new Map(); // id do canal -> id do evento
const INTRO_MS = 45_000;
const ROUND_MS = 40_000;

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) ev.cancelled = true;
  return !!ev;
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content.length > 3900 ? content.slice(0, 3890) + '…' : content);
function box(parts, { rows = [], image = false } = {}) { // `image`: o painel das sementes aparece depois do 1º texto
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  parts.forEach((p, i) => {
    c.addTextDisplayComponents(text(p));
    if (i === 0 && image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://semente.png')));
  });
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova

const menuRow = (eventId, round) => [new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ex4:${eventId}:${round}:menu`).setLabel('Fazer crescer').setEmoji(ic('criacao')).setStyle(ButtonStyle.Success),
)];

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const AFFINITY_NOTE = a => (a >= 1.3 ? 'rende muito' : a >= 1 ? 'rende bem' : 'rende pouco');

// O menu de UM candidato: a magia (select) e a dose de mana (3 botões). Quando os dois estão escolhidos, a escolha está pronta.
function rowsFor(ev, c, pick) {
  const opts = S.optionsFor(c).slice(0, 24);
  const options = opts.map(o => ({ label: clip(o.name, 100), value: o.id, emoji: o.emoji || undefined, default: pick?.magic === o.id, description: clip(AFFINITY_NOTE(o.affinity), 100) }));
  options.push({ label: 'Só mana, sem magia', value: 'canalizar', emoji: ic('mana'), default: pick?.magic === 'canalizar', description: 'rende pouco' });
  const select = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`ex4:${ev.id}:${ev.round}:pick`).setPlaceholder('1. Escolha a magia').addOptions(options));
  const doses = new ActionRowBuilder().addComponents(...[1, 2, 3].map(d => {
    const cost = S.doseCost(c, d);
    return new ButtonBuilder().setCustomId(`ex4:${ev.id}:${ev.round}:dose:${d}`).setLabel(`${S.DOSES[d].name[0].toUpperCase()}${S.DOSES[d].name.slice(1)} (${cost})`)
      .setEmoji(ic('mana')).setStyle(pick?.dose === d ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(cost > c.mana);
  }));
  return [select, doses];
}
const closeMenu = async interaction => { await interaction.deferUpdate().catch(() => {}); await interaction.deleteReply().catch(() => {}); };
const vanish = interaction => { setTimeout(() => interaction.deleteReply().catch(() => {}), 2500); };
const menuText = (ev, c, pick) => `**Rodada ${ev.round}** · ${ic('mana')} Mana: **${c.mana}/${c.player.maxMana}** · Sua semente: **${S.STAGES[S.stageOf(c.growth)].name}**\n${
  S.THIRST[ev.thirst.dose][0].toUpperCase()}${S.THIRST[ev.thirst.dose].slice(1)}.\n${pick?.magic ? '' : '1. Escolha a magia no menu.'}${pick?.dose ? '' : ' 2. Escolha a dose de mana nos botões.'}`;

// ---------- botões e menus dos candidatos ----------
async function handleSeedButton(interaction) {
  const [, eventId, round, kind, arg] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = async content => { await interaction.reply({ content, flags: MessageFlags.Ephemeral }); vanish(interaction); };
  if (!ev || ev.round !== Number(round) || !ev.open) return say('Essa rodada já passou. Espere a próxima.');
  const c = ev.players.get(interaction.user.id);
  if (!c) return say('Você não está na lista dos candidatos deste exame.');
  if (c.done) return say('Sua planta já cresceu toda! Descanse, você já fez o seu.');

  const pick = ev.picks.get(c.id) ?? {};
  if (kind === 'pick' || kind === 'dose') {
    if (kind === 'pick') {
      const v = interaction.values[0];
      if (v !== 'canalizar' && !S.optionsFor(c).some(o => o.id === v)) return say('Essa magia não dá para usar agora.');
      pick.magic = v;
    } else {
      const d = Number(arg);
      if (!S.DOSES[d] || S.doseCost(c, d) > c.mana) return say('Você não tem mana para essa dose.');
      pick.dose = d;
    }
    ev.picks.set(c.id, pick);
    if (pick.magic && pick.dose) { ev.ready.add(c.id); return closeMenu(interaction); } // os dois escolhidos: a mensagem se apaga
    return interaction.update({ content: menuText(ev, c, pick), components: rowsFor(ev, c, pick) });
  }
  ev.ready.delete(c.id);
  return interaction.reply({ content: menuText(ev, c, pick), components: rowsFor(ev, c, pick), flags: MessageFlags.Ephemeral });
}

// ---------- o exame ----------
// `candidates`: [{ id, name, score }] (score = o que já juntaram nas fases anteriores). Devolve [{ id, name, score, semente }]
// (do melhor total para o pior) ou null se cancelado.
async function runSeedPhase(channel, candidates, { rng = Math.random, introMs = INTRO_MS, roundMs = ROUND_MS } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const ev = { id, round: 0, open: false, picks: new Map(), ready: new Set(), players: new Map(), thirst: null };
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
        `Agora é a hora de dar vida! Cada candidato recebe **uma semente** e **${S.ROUNDS} rodadas** para fazê-la crescer com magia. Cada semente cresce sozinha no seu painel, sem atrapalhar a dos outros.`,
        `Em cada rodada, aperte **${ic('criacao')} Fazer crescer** e faça **duas escolhas**: a **magia** que vai usar e a **dose de mana** (pouca, média ou muita).`,
        '- ' + ic('mana') + ' **A terra pede uma dose** a cada rodada (o bot avisa, igual para todos). **Dose certa** faz a semente crescer o máximo; dose errada cresce pouco, e **mana demais queima a semente**.',
        '- ' + ic('criacao') + ' Magias de **Criação**, **Cura** e **Reforço** (de vida e de força) rendem mais; magias de ataque rendem pouco. Quanto mais forte o atributo da magia, mais a planta cresce. Sem magia, dá para só despejar mana, mas rende menos.',
        '- A mana da dose sai da sua mana máxima e **volta só um pouco a cada rodada**: não dá para despejar muita em toda rodada.',
        `Pontos: o tamanho final da planta (até **${S.POINTS_MAX}**). Os estágios são: ${S.STAGES.map(s => s.name).join(', ')}.`,
        '-# A 1ª rodada começa em cerca de 45 segundos: leia com calma.',
      ].join('\n'),
    ])));
    await sleep(introMs);

    for (let round = 1; round <= S.ROUNDS; round++) {
      if (await cancelled()) return null;
      if (list().every(c => c.done)) break;
      ev.round = round; ev.picks = new Map(); ev.ready = new Set(); ev.thirst = S.roll(rng);
      const head = `## ${ic('criacao')} Rodada ${round}/${S.ROUNDS}`;
      const hint = S.THIRST[ev.thirst.dose][0].toUpperCase() + S.THIRST[ev.thirst.dose].slice(1);
      const msg = await channel.send(payload(box([
        head, `${hint}.`,
        `-# Escolha a magia e a dose em **${Math.round(roundMs / 1000)} segundos**. Quem não escolher fica sem crescer.`,
      ], { rows: menuRow(id, round), image: true }), await picture(`Rodada ${round}/${S.ROUNDS}`)));
      ev.open = true;
      const end = Date.now() + roundMs;
      while (Date.now() < end && !ev.cancelled && !list().every(c => c.done || ev.ready.has(c.id))) await sleep(1_000);
      ev.open = false;
      if (ev.cancelled) { await msg.edit(payload(box([head, 'Cancelado.']))).catch(() => {}); if (await cancelled()) return null; }

      const lines = [];
      for (const c of list()) {
        if (c.done) continue;
        const pick = ev.ready.has(c.id) ? ev.picks.get(c.id) : null;
        lines.push(`**${c.name}**: ${S.playRound(c, ev.thirst, pick).join(' · ')}`);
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
