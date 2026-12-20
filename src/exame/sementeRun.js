// Roda a 4ª fase do exame (a Semente) logo depois da parede, no mesmo canal: explica, abre cada rodada com o painel de todo mundo,
// recebe a magia que resolve o problema da planta (menu só para quem clicou) e conta o crescimento. As regras ficam em semente.js.
const crypto = require('crypto');
const path = require('path');
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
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
  new ButtonBuilder().setCustomId(`ex4:${eventId}:${round}:menu`).setLabel('Ver o problema').setEmoji(ic('criacao')).setStyle(ButtonStyle.Success),
)];

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// O menu de UM candidato: as magias do grimório que cabem na mana de agora (sem dica de qual serve) e a opção de só canalizar mana
function menuFor(ev, c, pick) {
  const opts = S.optionsFor(c).filter(o => o.affordable).slice(0, 24);
  const options = opts.map(o => ({
    label: clip(o.name, 100), value: o.id, emoji: o.emoji || undefined, default: pick === o.id,
    description: clip(`${S.ATTR_NAME[o.attr] ?? 'Sem atributo'} · ${o.cost} mana`, 100),
  }));
  options.push({ label: 'Só canalizar mana (sem magia)', value: 'canalizar', emoji: ic('mana'), default: pick === 'canalizar', description: 'de graça, mas rende pouco' });
  return { row: new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`ex4:${ev.id}:${ev.round}:pick`).setPlaceholder('Escolha a magia para resolver o problema').addOptions(options)), hidden: S.optionsFor(c).length - opts.length };
}
const closeMenu = async interaction => { await interaction.deferUpdate().catch(() => {}); await interaction.deleteReply().catch(() => {}); };
const vanish = interaction => { setTimeout(() => interaction.deleteReply().catch(() => {}), 2500); };
const menuText = (ev, c, hidden) => `**Rodada ${ev.round}** · ${ic('mana')} Mana: **${c.mana}/${c.player.maxMana}** · Sua planta: **${S.STAGES[S.stageOf(c.growth)].name}**\n${ic('golpe')} **${S.PROBLEMS[c.problem].name}**: ${S.PROBLEMS[c.problem].story}\nEscolha a magia que resolve isso.${hidden > 0 ? `\n-# ${hidden} magia(s) sua(s) custam mais mana do que você tem agora.` : ''}`;

// ---------- botões e menus dos candidatos ----------
async function handleSeedButton(interaction) {
  const [, eventId, round, kind] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = async content => { await interaction.reply({ content, flags: MessageFlags.Ephemeral }); vanish(interaction); };
  if (!ev || ev.round !== Number(round) || !ev.open) return say('Essa rodada já passou. Espere a próxima.');
  const c = ev.players.get(interaction.user.id);
  if (!c) return say('Você não está na lista dos candidatos deste exame.');
  if (c.done) return say('Sua planta já cresceu toda! Descanse, você já fez o seu.');

  if (kind === 'pick') { // escolheu no menu: está pronto e a mensagem se apaga
    const v = interaction.values[0];
    if (v !== 'canalizar' && !S.optionsFor(c).some(o => o.id === v && o.affordable)) return say('Você não tem mana para essa magia.');
    ev.picks.set(c.id, v); ev.ready.add(c.id);
    return closeMenu(interaction);
  }
  const { row, hidden } = menuFor(ev, c, ev.picks.get(c.id));
  return interaction.reply({ content: menuText(ev, c, hidden), components: [row], flags: MessageFlags.Ephemeral });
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
        `Agora é a hora de dar vida! Cada candidato recebe **uma semente** e **${S.ROUNDS} rodadas** para fazê-la crescer. Cada semente cresce sozinha no seu painel.`,
        '- ' + ic('golpe') + ' **Cada planta tem o seu problema em cada rodada** (lagartas, fungo, seca, temporal...). Ele aparece numa etiqueta vermelha no painel e é diferente de pessoa para pessoa. Aperte **' + ic('criacao') + ' Ver o problema** para ler a história dele.',
        '- ' + ic('criacao') + ' **Escolha uma magia do seu grimório para resolver.** O bot não diz qual: leia a história e pense no **tipo** de cada magia (Ataque, Cura, Criação, Reforço, Defesa, Restrição, Maldição). A certa faz a planta crescer o máximo, uma parecida ajuda só um pouco e a errada atrapalha. Acertar **em sequência** dá bônus.',
        '- ' + ic('mana') + ' Cada magia **gasta a mana** dela, e a mana volta só um pouco a cada rodada: não dá para usar as caras toda hora. Sem magia boa, dá para **só canalizar mana** (de graça), mas rende pouco.',
        `Pontos: o tamanho final da planta (até **${S.POINTS_MAX}**). Os estágios são: ${S.STAGES.map(s => s.name).join(', ')}.`,
        '-# A 1ª rodada começa em cerca de 50 segundos: leia com calma.',
      ].join('\n'),
    ], { image: 'como-semente.gif' }), new AttachmentBuilder(HOWTO_GIF, { name: 'como-semente.gif' })));
    await sleep(introMs);

    for (let round = 1; round <= S.ROUNDS; round++) {
      if (await cancelled()) return null;
      if (list().every(c => c.done)) break;
      ev.round = round; ev.picks = new Map(); ev.ready = new Set();
      for (const c of list()) if (!c.done) c.problem = S.pickProblem(c, rng); // cada planta tem o seu problema
      const head = `## ${ic('criacao')} Rodada ${round}/${S.ROUNDS}`;
      const msg = await channel.send(payload(box([
        head, 'Cada planta está com um problema diferente! Aperte o botão para ver o seu.',
        `-# Escolha a magia em **${Math.round(roundMs / 1000)} segundos**. Quem não escolher deixa o problema pegar a planta.`,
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
        lines.push(`**${c.name}** (${S.PROBLEMS[c.problem].name}): ${S.playRound(c, choice).join(' · ')}`);
        c.problem = null;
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
