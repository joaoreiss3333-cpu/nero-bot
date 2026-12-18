// Roda a 2ª fase do exame (o tiro ao alvo) logo depois da vassoura, no mesmo canal: explica, mostra o alvo andando até a
// mira (uma edição da mensagem por quadro, com a imagem de tiroArt.js), recebe o botão DISPARAR e soma os pontos. As regras ficam em tiro.js.
const crypto = require('crypto');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, SeparatorSpacingSize,
} = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const T = require('./tiro');
const { renderFrame } = require('./tiroArt');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento (um por canal)
const byChannel = new Map(); // id do canal -> id do evento
const MEDALS = ['🥇', '🥈', '🥉'];
const INTRO_MS = 45_000; // tempo para ler a explicação antes do 1º alvo

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) ev.cancelled = true;
  return !!ev;
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content);
// `image`: nome do arquivo anexado que aparece no meio do container (alvo.jpg ao vivo, como-tiro.gif na explicação)
function box(parts, { image = null, rows = [] } = {}) {
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  const [head, ...rest] = parts;
  c.addTextDisplayComponents(text(head));
  if (image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${image}`)));
  if (rest.length) c.addTextDisplayComponents(text(rest.join('\n')));
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova
const HOWTO_GIF = path.join(__dirname, '..', '..', 'assets', 'exame', 'como-tiro.gif');

const fireButton = (eventId, shot) => [new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ex2:${eventId}:${shot}`).setLabel('Disparar!').setEmoji('🎯').setStyle(ButtonStyle.Danger),
)];

// ---------- botão dos candidatos ----------
async function handleTargetButton(interaction) {
  const now = Date.now(); // a hora daqui (e não a do Discord) para não depender do relógio do computador
  const [, eventId, shotNo] = interaction.customId.split(':');
  const ev = events.get(eventId);
  const say = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!ev || ev.shotNo !== Number(shotNo) || !ev.open) return say('⏱️ Esse alvo já passou. Espere o próximo.');
  if (!ev.players.has(interaction.user.id)) return say('Você não está na lista dos candidatos deste exame.');
  if (ev.fired.has(interaction.user.id)) return say('Você já atirou nesse alvo. É um disparo só!');
  ev.fired.set(interaction.user.id, T.frameAt(ev.sentAt, now));
  return say('🎯 **Disparo feito!** Aguarde o resultado.');
}

// ---------- o exame ----------
// `candidates`: [{ id, name, score }] (score = o que já juntaram nas fases anteriores). Devolve a lista final
// [{ id, name, score, tiro }] (do melhor total para o pior) ou null se cancelado.
async function runTargetPhase(channel, candidates, { rng = Math.random, introMs = INTRO_MS } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const ev = { id, shotNo: 0, open: false, sentAt: [], fired: new Map(), players: new Map() };
  for (const c of candidates) ev.players.set(c.id, { id: c.id, name: c.name, before: c.score ?? 0, tiro: 0, bullseyes: 0 });
  events.set(id, ev); byChannel.set(channel.id, id);
  const list = () => [...ev.players.values()];
  const total = p => p.before + p.tiro;
  const cancelled = async () => {
    if (!ev.cancelled) return false;
    await channel.send(payload(box(['🛑 O exame foi cancelado pela staff.']))).catch(() => {});
    return true;
  };
  try {
    await sleep(8_000); // dá tempo de olhar o resultado da fase anterior
    await channel.send(payload(box([
      '# 🎯 Exame de Admissão · 2ª fase: o Tiro ao Alvo',
      [
        'Agora é a pontaria! Vão aparecer **5 alvos**, um de cada vez. A **mira dourada fica parada no meio** e o **alvo anda pelo trilho**, pulando de casa em casa e passando por ela. Quando ele sai por um lado, volta pelo outro.',
        `Cada candidato tem **um disparo por alvo**: aperte o botão **🎯 Disparar!** **no instante em que o alvo encaixar na mira** (ela fica verde e aparece "NA MIRA!"). Vale o que estiver na tela quando você apertar. Quanto mais perto do centro, mais pontos (até **${T.MAX_POINTS}** por disparo). Quem não apertar fica com 0 naquele alvo.`,
        '⚡ **A cada alvo, ele fica mais rápido** e a pontaria exigida fica mais apertada: no último, só acerta quem apertar na hora certa. Dica: o alvo passa sempre no mesmo ritmo, então dá para pegar o compasso e apertar um pouco antes de ele chegar.',
        '-# A imagem muda a cada segundo mais ou menos. Os pontos entram na soma com os da vassoura. O primeiro alvo aparece em cerca de 45 segundos: leia com calma.',
      ].join('\n'),
    ], { image: 'como-tiro.gif' }), new AttachmentBuilder(HOWTO_GIF, { name: 'como-tiro.gif' })));
    await sleep(introMs);

    for (let index = 0; index < T.SHOTS.length; index++) {
      if (await cancelled()) return null;
      const shot = T.rollShot(index, rng);
      ev.shotNo = index + 1; ev.fired = new Map(); ev.sentAt = [];
      const head = `## 🎯 Disparo ${index + 1}/${T.SHOTS.length}`;
      const live = ['-# Aperte **Disparar!** quando o alvo encaixar na mira. Só vale um disparo.'];
      const msg = await channel.send(payload(box([head, ...live], { image: 'alvo.jpg', rows: fireButton(id, ev.shotNo) }), await renderFrame(shot, 0, index)));
      ev.sentAt[0] = Date.now(); ev.open = true;
      const t0 = ev.sentAt[0];
      for (let k = 1; k < shot.frames; k++) {
        await sleep(Math.max(0, t0 + k * shot.ms - Date.now()));
        if (ev.cancelled) break;
        await msg.edit(editPayload(box([head, ...live], { image: 'alvo.jpg', rows: fireButton(id, ev.shotNo) }), await renderFrame(shot, k, index))).catch(() => {});
        ev.sentAt[k] = Date.now();
      }
      await sleep(Math.max(0, ev.sentAt[ev.sentAt.length - 1] + shot.ms - Date.now())); // o último quadro também dura o seu tempo
      ev.open = false;
      if (ev.cancelled) { await msg.edit({ components: [box([head, '🛑 Cancelado.'])] }).catch(() => {}); if (await cancelled()) return null; }

      const lines = [];
      for (const p of list()) {
        const k = ev.fired.get(p.id);
        if (k === undefined) { lines.push(`💨 **${p.name}** +0 · não atirou`); continue; }
        const pts = T.pointsFor(shot, k), d = T.distance(shot, k);
        p.tiro += pts;
        if (d === 0) p.bullseyes++;
        lines.push(`${d === 0 ? '🎯' : pts > 0 ? '💥' : '❌'} **${p.name}** +${pts}${d === 0 ? ' · na mosca!' : pts > 0 ? '' : ' · errou feio'}`);
      }
      let body = lines.join('\n');
      if (body.length > 3000) body = body.slice(0, 2990) + '…';
      await msg.edit(editPayload(box([`${head} · resultado`, body]))).catch(() => {});
      if (index < T.SHOTS.length - 1) {
        await channel.send(payload(box([`-# ⚡ Próximo alvo em instantes... ele vem mais rápido!`]))).catch(() => {});
        await sleep(7_000);
      }
    }

    const final = list().sort((a, b) => total(b) - total(a) || b.tiro - a.tiro);
    const rows = final.map((p, i) => `${MEDALS[i] ?? `**${i + 1}º**`} **${p.name}** · ${total(p)} pts (vassoura ${p.before} + mira ${p.tiro})${p.bullseyes ? ` · 🎯${p.bullseyes}` : ''}`);
    await channel.send(payload(box(['# 🏁 Fim da 2ª fase: o Tiro ao Alvo', `${rows.join('\n')}\n-# 🎯 = tiros na mosca. As notas ficam guardadas para as próximas fases.`])));
    return final.map(p => ({ id: p.id, name: p.name, score: total(p), tiro: p.tiro }));
  } finally {
    events.delete(id); byChannel.delete(channel.id);
  }
}

module.exports = { runTargetPhase, handleTargetButton, running, cancel };
