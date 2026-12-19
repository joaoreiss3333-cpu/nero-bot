// Roda a 3ª fase do exame (a Parede Rúnica) logo depois do tiro, no mesmo canal: explica, abre cada rodada com a parede de
// todo mundo em emoji, recebe a escolha da magia (menu só para quem clicou) e conta os pontos. As regras ficam em parede.js.
const crypto = require('crypto');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
} = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const W = require('./parede');
const { ic, icon } = require('./paredeIcons');
const { renderBoard } = require('./paredeArt');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento (um por canal)
const byChannel = new Map(); // id do canal -> id do evento
const MEDALS = ['🥇', '🥈', '🥉'];
const HOWTO_GIF = path.join(__dirname, '..', '..', 'assets', 'exame', 'como-parede.gif');
const INTRO_MS = 50_000; // tempo para ler a explicação antes da 1ª rodada
const ROUND_MS = 45_000; // tempo para escolher a magia (acaba antes se todos escolherem)

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) ev.cancelled = true;
  return !!ev;
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content.length > 3900 ? content.slice(0, 3890) + '…' : content);
function box(parts, { rows = [], image = false } = {}) { // `image`: true = a imagem das paredes (parede.png), ou o nome de outro arquivo anexado (como-parede.gif); aparece depois do 1º texto
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  parts.forEach((p, i) => {
    c.addTextDisplayComponents(text(p));
    if (i === 0 && image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${image === true ? 'parede.png' : image}`)));
  });
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova

const menuRow = (eventId, round) => [new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ex3:${eventId}:${round}:menu`).setLabel('Escolher magia').setEmoji(icon('bloco')).setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setCustomId(`ex3:${eventId}:${round}:rest`).setLabel('Respirar').setEmoji(icon('mana')).setStyle(ButtonStyle.Secondary),
)];

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const KIND_ICON = { hit: 'golpe', summon: 'criacao', mana: 'cura', boost: 'reforco', prep: 'reforco' };

// O menu de magias de UM candidato: só as que servem na parede e que ele pode usar agora
function menuFor(ev, c, pick) {
  const opts = W.optionsFor(c).filter(W.usable)
    .sort((a, b) => (a.kind === 'hit' ? 0 : 1) - (b.kind === 'hit' ? 0 : 1) || b.cost - a.cost).slice(0, 24);
  const hidden = W.optionsFor(c).length - opts.length;
  const options = opts.map(o => ({
    label: clip(o.name, 100), value: o.id, emoji: icon(KIND_ICON[o.kind]), default: pick === o.id,
    description: clip(`${o.cost} mana · ${W.describe(c, o)}`, 100),
  }));
  options.push({ label: 'Respirar', value: 'respirar', emoji: icon('mana'), default: pick === 'respirar', description: `devolve ${Math.round(W.BREATH * 100)}% da mana máxima` });
  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`ex3:${ev.id}:${ev.round}:pick`).setPlaceholder('Escolha a magia desta rodada').addOptions(options));
  return { row, hidden, count: opts.length };
}
const BLOCK_ICON = { mark: 'fraco', armor: 'armadura', whole: 'bloco', hurt: 'ferido', gone: 'caido' };
const isHit = (c, pick) => !!pick && pick !== 'respirar' && W.optionsFor(c).find(o => o.id === pick)?.kind === 'hit';
// O alvo de agora: o bloco que a pessoa escolheu ou, se ela não escolheu, o ponto fraco (se ele ainda estiver em pé)
const targetOf = (ev, c) => ev.targets.get(c.id) ?? (c.wall.blocks[c.wall.mark].hp > 0 ? c.wall.mark : null);
// As linhas do menu da pessoa: o seletor de magia e, se a magia escolhida é um golpe, a grade 5×3 para escolher o bloco
function rowsFor(ev, c, pick) {
  const rows = [menuFor(ev, c, pick).row];
  if (isHit(c, pick)) {
    const now = targetOf(ev, c);
    for (let r = 0; r < W.ROWS; r++) {
      const row = new ActionRowBuilder();
      for (let k = 0; k < W.COLS; k++) {
        const i = r * W.COLS + k, state = W.blockState(c.wall, i);
        row.addComponents(new ButtonBuilder().setCustomId(`ex3:${ev.id}:${ev.round}:blk:${i}`).setEmoji(icon(BLOCK_ICON[state]))
          .setStyle(i === now ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(state === 'gone'));
      }
      rows.push(row);
    }
  }
  return rows;
}
// `final`: a escolha já foi confirmada (sem o convite para clicar num bloco)
const targetNote = (ev, c, pick, final = false) => {
  if (!isHit(c, pick)) return '';
  const t = targetOf(ev, c);
  if (t === null) return `\n${ic('golpe')} Alvo: o ponto fraco já caiu; sem escolher, o golpe vai no bloco mais perto dele.`;
  return `\n${ic('golpe')} Alvo: **linha ${Math.floor(t / W.COLS) + 1}, coluna ${(t % W.COLS) + 1}**${t === c.wall.mark ? ` (o ponto fraco ${ic('fraco')})` : ''}.${final ? '' : ' **Clique no bloco que quer atacar** (na estrela, para mirar nela).'}`;
};
// O menu só aparece para a pessoa e fica na tela com o aviso de "dispensar": na escolha final ele some na hora (sem mensagem de volta).
const closeMenu = async interaction => { await interaction.deferUpdate().catch(() => {}); await interaction.deleteReply().catch(() => {}); };
// Avisos curtos (erros) também somem sozinhos, mas dão um tempinho para ler
const vanish = interaction => { setTimeout(() => interaction.deleteReply().catch(() => {}), 2500); };
const pickName = (c, pick) => {
  if (!pick) return '— (ainda não escolheu: se não escolher, você respira)';
  if (pick === 'respirar') return `${ic('mana')} Respirar`;
  return W.optionsFor(c).find(o => o.id === pick)?.name ?? '—';
};

// ---------- botões e menus dos candidatos ----------
async function handleWallButton(interaction) {
  const [, eventId, round, kind] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = async content => { await interaction.reply({ content, flags: MessageFlags.Ephemeral }); vanish(interaction); };
  if (!ev || ev.round !== Number(round) || !ev.open) return say('Essa rodada já passou. Espere a próxima.');
  const c = ev.players.get(interaction.user.id);
  if (!c) return say('Você não está na lista dos candidatos deste exame.');
  if (c.done) return say(`${ic('caido')} Sua parede já caiu! Descanse, você já fez o seu.`);

  if (kind === 'rest') { // o botão é da mensagem pública: só confirma o clique, sem abrir mensagem nenhuma
    ev.picks.set(c.id, 'respirar'); ev.ready.add(c.id);
    return interaction.deferUpdate().catch(() => {});
  }
  if (kind === 'pick') { // escolheu no menu
    const value = interaction.values[0];
    if (value !== 'respirar' && !W.optionsFor(c).some(o => o.id === value && W.usable(o))) {
      await interaction.update({ content: 'Essa magia não dá para usar agora.', components: [] }); vanish(interaction); return;
    }
    ev.picks.set(c.id, value); ev.ready.delete(c.id);
    if (isHit(c, value)) { // golpe: falta escolher o bloco (só então a escolha vale como pronta), o menu continua aberto com a grade
      return interaction.update({ content: `**Rodada ${ev.round}** · Escolhida: **${pickName(c, value)}**\n${ic('mana')} Mana: **${c.mana}**${targetNote(ev, c, value)}`, components: rowsFor(ev, c, value) });
    }
    ev.ready.add(c.id); // as outras magias não precisam de alvo: a escolha já está pronta
    return closeMenu(interaction);
  }
  if (kind === 'blk') { // escolheu o bloco: é a última escolha, a mensagem se apaga
    const i = Number(interaction.customId.split(':')[4]);
    const pick = ev.picks.get(c.id);
    if (!Number.isInteger(i) || i < 0 || i >= W.COLS * W.ROWS || c.wall.blocks[i].hp <= 0) return say('Esse bloco já caiu. Escolha outro.');
    if (!isHit(c, pick)) return interaction.update({ content: 'Escolha primeiro uma magia de golpe.', components: [menuFor(ev, c, pick).row] });
    ev.targets.set(c.id, i); ev.ready.add(c.id); // agora sim: a magia e o bloco estão escolhidos
    return closeMenu(interaction);
  }
  const { hidden, count } = menuFor(ev, c, ev.picks.get(c.id));
  const extra = hidden > 0 ? `\n-# ${hidden} magia(s) sua(s) que servem aqui estão em recarga ou sem mana.` : '';
  const none = count === 0 ? '\nVocê não tem magia que sirva na parede agora: só dá para respirar.' : '';
  return interaction.reply({ content: `**Rodada ${ev.round}** · ${ic('mana')} Mana: **${c.mana}**${none}${extra}`, components: rowsFor(ev, c, ev.picks.get(c.id)), flags: MessageFlags.Ephemeral });
}

// ---------- o exame ----------
// `candidates`: [{ id, name, score }] (score = o que já juntaram nas fases anteriores). Devolve [{ id, name, score, parede }]
// (do melhor total para o pior) ou null se cancelado.
async function runWallPhase(channel, candidates, { rng = Math.random, introMs = INTRO_MS, roundMs = ROUND_MS } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const layout = W.newLayout(rng);
  const ev = { id, round: 0, open: false, picks: new Map(), targets: new Map(), ready: new Set(), players: new Map() };
  const before = new Map(candidates.map(c => [c.id, c.score ?? 0]));
  for (const cand of candidates) {
    const c = W.newCandidate({ id: cand.id, name: cand.name });
    c.wall = W.newWall(layout);
    ev.players.set(cand.id, c);
  }
  events.set(id, ev); byChannel.set(channel.id, id);
  const list = () => [...ev.players.values()];
  const total = c => before.get(c.id) + W.pointsFor(c);
  const picture = label => renderBoard(list(), label);
  const manaLine = () => list().map(c => `${c.done ? ic('caido') : ic('mana')} **${c.name}** ${c.done ? 'parede destruída' : c.mana}`).join(' · ');
  const cancelled = async () => {
    if (!ev.cancelled) return false;
    await channel.send(payload(box(['O exame foi cancelado pela staff.']))).catch(() => {});
    return true;
  };
  try {
    await sleep(8_000); // dá tempo de olhar o resultado da fase anterior
    await channel.send(payload(box([
      `# ${ic('bloco')} Exame de Admissão · 3ª fase: a Parede Rúnica`,
      [
        `Agora é a hora de mostrar o seu grimório! Cada candidato tem a própria parede de **${W.COLS * W.ROWS} blocos** e **${W.ROUNDS} rodadas** para derrubar o máximo dela. Em cada rodada você escolhe **uma magia sua**: aperte **${ic('bloco')} Escolher magia** e use o menu (só aparecem as magias que servem aqui; esquiva, defesa e reação ficam de fora).`,
        '**O que cada magia faz na parede:**',
        '- ' + ic('bloco') + ' **Cada bloco tem vida (30).** O dano da magia tira vida do bloco: ele racha e, sem vida, cai. Se sobrar dano, ele passa para o bloco do lado.',
        '- ' + ic('golpe') + ' **Dano** vem do seu atributo, como numa batalha. Depois de escolher um golpe, você **escolhe o bloco que vai atacar** (se não escolher, ele vai na estrela). Magia de **área** derruba também os blocos até 2 casas em volta, e magia que **fura bloqueio** atravessa a armadura.',
        '- ' + ic('fraco') + ' O bloco que brilha é o **ponto fraco**: quebrou, a parede **racha** e leva mais dano. Vale mirar nele.',
        '- ' + ic('armadura') + ' Blocos com **armadura rúnica** levam só metade do dano, a não ser que a magia fure o bloqueio.',
        '- ' + ic('criacao') + ' **Invocações** batem sozinhas todo turno. ' + ic('maldicao') + ' Magias de **Maldição** continuam rachando depois do golpe. ' + ic('restricao') + ' Magias de **Restrição** travam a regeneração da parede.',
        '- ' + ic('reforco') + ' Magias de **Reforço** deixam o próximo golpe mais forte. ' + ic('cura') + ' Magias de **Cura** devolvem mana.',
        '- A parede **se regenera** um pouco a cada rodada, e **cada magia gasta mana** (e algumas têm recarga). Sem magia boa ou sem mana, dá para **' + ic('mana') + ' Respirar** e recuperar um pouco.',
        `Pontos: quanto mais da parede cair, mais pontos (até **${W.POINTS.wall}**), mais **${W.POINTS.weak}** pelo ponto fraco e **${W.POINTS.perRoundLeft}** por cada rodada que sobrar se você derrubar tudo.`,
        '-# Na imagem: estrela = ponto fraco, azul = armadura, bloco rachado = ferido, poeira = caiu. A 1ª rodada começa em cerca de 50 segundos: leia com calma.',
      ].join('\n'),
    ], { image: 'como-parede.gif' }), new AttachmentBuilder(HOWTO_GIF, { name: 'como-parede.gif' })));
    await sleep(introMs);

    for (let round = 1; round <= W.ROUNDS; round++) {
      if (await cancelled()) return null;
      if (list().every(c => c.done)) break;
      ev.round = round; ev.picks = new Map(); ev.targets = new Map(); ev.ready = new Set();
      const head = `## ${ic('bloco')} Rodada ${round}/${W.ROUNDS}`;
      const msg = await channel.send(payload(box([
        head, manaLine(),
        `-# Escolha sua magia em **${Math.round(roundMs / 1000)} segundos**. Quem não escolher respira.`,
      ], { rows: menuRow(id, round), image: true }), await picture(`Rodada ${round}/${W.ROUNDS}`)));
      ev.open = true;
      const end = Date.now() + roundMs;
      while (Date.now() < end && !ev.cancelled && !list().every(c => c.done || ev.ready.has(c.id))) await sleep(1_000); // acaba antes se todos já confirmaram (magia + bloco)
      ev.open = false;
      if (ev.cancelled) { await msg.edit(payload(box([head, 'Cancelado.']))).catch(() => {}); if (await cancelled()) return null; }

      const left = W.ROUNDS - round;
      const lines = [];
      for (const c of list()) {
        if (c.done) continue;
        const out = W.playRound(c, ev.picks.get(c.id), left, { target: ev.targets.get(c.id) });
        lines.push(`**${c.name}**: ${out.join(' · ')}${c.done ? ` ${ic('caido')} **parede destruída!**` : ''}`);
      }
      let body = lines.join('\n') || 'Todas as paredes já caíram.'; // o texto total da mensagem tem limite: a parede de todos aparece no começo da próxima rodada
      if (body.length > 3300) body = body.slice(0, 3290) + '…';
      await msg.edit(editPayload(box([`${head} · resultado`, body], { image: true }), await picture(`Rodada ${round}: resultado`))).catch(() => {});
      if (round < W.ROUNDS) await sleep(6_000);
    }

    const final = list().sort((a, b) => total(b) - total(a) || W.pointsFor(b) - W.pointsFor(a));
    const rows = final.map((c, i) => `${MEDALS[i] ?? `**${i + 1}º**`} **${c.name}** · ${total(c)} pts (antes ${before.get(c.id)} + parede ${W.pointsFor(c)})${c.done ? ` · ${ic('caido')} derrubou tudo` : ` · ${W.wallPercent(c.wall)}%`}`);
    await channel.send(payload(box([`# ${ic('bloco')} Fim da 3ª fase: a Parede Rúnica`, `${rows.join('\n')}\n-# As notas ficam guardadas para as próximas fases.`])));
    return final.map(c => ({ id: c.id, name: c.name, score: total(c), parede: W.pointsFor(c) }));
  } finally {
    events.delete(id); byChannel.delete(channel.id);
  }
}

module.exports = { runWallPhase, handleWallButton, running, cancel };
