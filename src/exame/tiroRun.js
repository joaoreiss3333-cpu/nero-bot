// Roda a 2ª fase do exame (o tiro ao alvo) logo depois da vassoura, no mesmo canal: explica, mostra o alvo cruzando a
// mira (uma edição da mensagem por quadro), recebe o botão DISPARAR e soma os pontos. As regras ficam em tiro.js.
const crypto = require('crypto');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, SeparatorSpacingSize,
} = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, drawCover } = require('../combat/art');
const { EMBED_COLOR } = require('../combat/config');
const T = require('./tiro');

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

// ---------- imagem do alvo ----------
const W = 800, H = 340, LEFT = 70, RIGHT = W - 70, MID = H / 2 + 14;
const xOf = pos => LEFT + (pos / 100) * (RIGHT - LEFT);

let arenaImage;
const loadArena = () => (arenaImage ??= loadImage(path.join(__dirname, '..', '..', 'assets', 'exame', 'arena.jpg')).catch(() => null));

function drawTarget(x, cx, cy, r, alpha) {
  x.globalAlpha = alpha;
  const rings = ['#f5f0e6', '#c0392b', '#f5f0e6', '#c0392b', '#f2c94c'];
  rings.forEach((col, i) => {
    x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r * (1 - i * 0.2), 0, 7); x.fill();
    x.strokeStyle = 'rgba(30,15,10,.75)'; x.lineWidth = 2; x.stroke();
  });
  x.globalAlpha = 1;
}

function drawCrosshair(x, cx, cy) {
  x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 3;
  x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 6;
  x.beginPath(); x.arc(cx, cy, 48, 0, 7); x.stroke();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.beginPath(); x.moveTo(cx + dx * 34, cy + dy * 34); x.lineTo(cx + dx * 72, cy + dy * 72); x.stroke(); }
  x.shadowBlur = 0;
  x.fillStyle = '#ff3b3b'; x.beginPath(); x.arc(cx, cy, 4, 0, 7); x.fill();
}

// Um quadro: o alvo na posição do quadro `k` (e um rastro do quadro anterior, para dar a ideia de velocidade)
async function renderFrame(shot, k, index) {
  const c = createCanvas(W, H), x = c.getContext('2d');
  const img = await loadArena();
  if (img) drawCover(x, img, 0, 0, W, H); else { x.fillStyle = '#3a2a6e'; x.fillRect(0, 0, W, H); }
  x.fillStyle = 'rgba(12,8,24,.45)'; x.fillRect(0, 0, W, H);
  // o trilho por onde o alvo passa
  x.fillStyle = 'rgba(10,8,25,.55)'; x.beginPath(); x.roundRect(30, MID - 62, W - 60, 124, 18); x.fill();
  x.strokeStyle = 'rgba(255,215,140,.35)'; x.lineWidth = 2; x.stroke();
  const pos = T.position(shot, k);
  if (k > 0) {
    const prev = T.position(shot, k - 1);
    if (Math.abs(pos - prev) < 60) { drawTarget(x, xOf(prev), MID, 30, 0.18); }
  }
  drawTarget(x, xOf(pos), MID, 36, 1);
  drawCrosshair(x, xOf(50), MID);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `38px ${TITLE}`; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8;
  x.fillText(`Disparo ${index + 1}/${T.SHOTS.length}`, 28, 50); x.shadowBlur = 0;
  x.font = `bold 20px ${BODY}`; x.textAlign = 'right'; x.fillStyle = 'rgba(255,255,255,.85)';
  x.fillText('Aperte quando o alvo estiver na mira', W - 28, H - 20);
  return new AttachmentBuilder(c.toBuffer('image/jpeg', 82), { name: 'alvo.jpg' });
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content);
function box(parts, { image = false, rows = [] } = {}) {
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  const [head, ...rest] = parts;
  c.addTextDisplayComponents(text(head));
  if (image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://alvo.jpg')));
  if (rest.length) c.addTextDisplayComponents(text(rest.join('\n')));
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova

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
        'Agora é a pontaria! Vão aparecer **5 alvos**, um de cada vez. A **mira fica parada no meio** da imagem e o **alvo cruza a tela** passando por ela.',
        `Cada candidato tem **um disparo por alvo**: aperte o botão **🎯 Disparar!** **no instante em que o alvo estiver bem em cima da mira**. Vale o que estiver na tela quando você apertar. Quanto mais perto do centro, mais pontos (até **${T.MAX_POINTS}** por disparo). Quem não apertar fica com 0 naquele alvo.`,
        '⚡ **A cada alvo, ele fica mais rápido** e a pontaria exigida fica mais apertada: no último, só acerta quem apertar na hora certa. Dica: o alvo passa sempre no mesmo ritmo, então dá para pegar o compasso e apertar um pouco antes de ele chegar.',
        '-# A imagem muda a cada segundo mais ou menos. Os pontos entram na soma com os da vassoura. O primeiro alvo aparece em cerca de 45 segundos: leia com calma.',
      ].join('\n'),
    ])));
    await sleep(introMs);

    for (let index = 0; index < T.SHOTS.length; index++) {
      if (await cancelled()) return null;
      const shot = T.rollShot(index, rng);
      ev.shotNo = index + 1; ev.fired = new Map(); ev.sentAt = [];
      const head = `## 🎯 Disparo ${index + 1}/${T.SHOTS.length}`;
      const live = [head, '-# Aperte **Disparar!** quando o alvo estiver na mira. Só vale um disparo.'];
      const msg = await channel.send(payload(box(live, { image: true, rows: fireButton(id, ev.shotNo) }), await renderFrame(shot, 0, index)));
      ev.sentAt[0] = Date.now(); ev.open = true;
      const t0 = ev.sentAt[0];
      for (let k = 1; k < shot.frames; k++) {
        await sleep(Math.max(0, t0 + k * shot.ms - Date.now()));
        if (ev.cancelled) break;
        await msg.edit(editPayload(box(live, { image: true, rows: fireButton(id, ev.shotNo) }), await renderFrame(shot, k, index))).catch(() => {});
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
