// Roda a 1ª fase do exame (a vassoura) sozinha, num canal: anuncia cada rajada, recebe os botões, conta os pontos e
// mostra o céu com a altitude de cada candidato. As regras ficam em vassoura.js. Tudo sai em containers.
const crypto = require('crypto');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, SeparatorSpacingSize,
} = require('discord.js');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY } = require('../combat/art');
const { EMBED_COLOR } = require('../combat/config');
const { getCombatStats } = require('../combat/characters');
const { loadAvatar } = require('../combat/image');
const V = require('./vassoura');
const { ic, rank } = require('./exameIcons');
const pi = require('./paredeIcons'); // o ícone de mana

const HOWTO_GIF = path.join(__dirname, '..', '..', 'assets', 'exame', 'como-vassoura.gif');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const events = new Map(); // id do evento -> evento (um por canal)
const byChannel = new Map(); // id do canal -> id do evento
const COLORS = ['#3b8fe0', '#e0453b', '#3fb950', '#e3b341', '#a371f7', '#f778ba', '#39c5cf', '#ff9248'];

const running = channelId => byChannel.has(channelId);
function cancel(channelId) {
  const ev = events.get(byChannel.get(channelId));
  if (ev) ev.cancelled = true;
  return !!ev;
}

// ---------- imagem do céu ----------
const W = 1200, H = 560, TOP = 90, BOTTOM = 420, GROUND = 450;

function drawCloud(x, cx, cy, s, alpha) {
  for (const [dx, dy, r] of [[0, 0, 34], [38, 8, 26], [-36, 10, 24], [12, -18, 26], [66, 16, 18], [-64, 16, 17]]) {
    const g = x.createRadialGradient(cx + dx * s, cy + dy * s, 0, cx + dx * s, cy + dy * s, r * s);
    g.addColorStop(0, `rgba(255,236,220,${alpha})`); g.addColorStop(0.65, `rgba(255,205,190,${alpha * 0.7})`); g.addColorStop(1, 'rgba(255,190,180,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx + dx * s, cy + dy * s, r * s, 0, 7); x.fill();
  }
}

// O fundo é a arena do exame (assets/exame/arena.jpg): o céu em cima e a parede do coliseu atrás dos candidatos
let arenaImage;
const loadArena = () => (arenaImage ??= loadImage(path.join(__dirname, '..', '..', 'assets', 'exame', 'arena.jpg')).catch(() => null));
async function drawBackdrop(x) {
  const img = await loadArena();
  if (img) x.drawImage(img, 0, 0, img.width, img.height, 0, -40, W, 600);
  else { x.fillStyle = '#3a2a6e'; x.fillRect(0, 0, W, H); }
  // faixa escura embaixo para os nomes e a mana ficarem legíveis sobre a areia
  const band = x.createLinearGradient(0, GROUND - 10, 0, H);
  band.addColorStop(0, 'rgba(15,10,25,.25)'); band.addColorStop(0.3, 'rgba(15,10,25,.78)'); band.addColorStop(1, 'rgba(15,10,25,.9)');
  x.fillStyle = band; x.fillRect(0, GROUND - 10, W, H - GROUND + 10);
  x.fillStyle = 'rgba(255,215,140,.5)'; x.fillRect(0, GROUND, W, 2);
}

// Riscos de vento passando pela imagem: para onde o vento sopra e quão forte
function drawWind(x, dir, strength, turns) {
  const sign = dir === 'esquerda' ? 1 : -1; // vento da esquerda sopra para a direita
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineCap = 'round';
  const lines = 6 + strength * 3;
  for (let i = 0; i < lines; i++) {
    const y = TOP + 20 + ((i * 53) % (BOTTOM - TOP - 40)), len = 60 + ((i * 37) % 90) + strength * 15, sx = ((i * 211) % (W - 100)) + 20;
    x.lineWidth = 2 + (i % 3); x.globalAlpha = 0.25 + (i % 4) * 0.12;
    x.beginPath(); x.moveTo(sx, y); x.bezierCurveTo(sx + sign * len * 0.4, y - 8, sx + sign * len * 0.7, y + 8, sx + sign * len, y); x.stroke();
  }
  x.globalAlpha = 1;
  x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(W - 250, 18, 232, 50, 12); x.fill();
  x.fillStyle = '#fff'; x.font = `bold 26px ${BODY}`; x.textAlign = 'center';
  x.fillText(`${dir === 'esquerda' ? '→' : '←'} da ${dir} · ${strength}/5${turns ? ' ↺' : ''}`, W - 134, 52);
}

// A vassoura: cabo de madeira, cinta vermelha e feixe de palha; o candidato (avatar) fica em cima
function drawBroom(x, cx, cy, len, color, avatar, initial, r) {
  x.save(); x.translate(cx, cy); x.rotate(-0.1);
  // sombra de vento atrás
  x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 3;
  for (const dy of [-6, 2, 10]) { x.beginPath(); x.moveTo(-len * 0.5, dy); x.lineTo(-len * 0.5 - 22, dy + 2); x.stroke(); }
  // cabo
  const wood = x.createLinearGradient(0, -5, 0, 7);
  wood.addColorStop(0, '#c98b4b'); wood.addColorStop(0.5, '#8a5527'); wood.addColorStop(1, '#5c3716');
  x.fillStyle = wood; x.beginPath(); x.roundRect(-len * 0.5, -4, len * 0.78, 9, 4); x.fill();
  x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 1.5; x.stroke();
  // feixe de palha (leque)
  const bx = len * 0.26, straw = x.createLinearGradient(bx, 0, bx + len * 0.32, 0);
  straw.addColorStop(0, '#f4d27a'); straw.addColorStop(1, '#b8822e');
  x.fillStyle = straw; x.beginPath();
  x.moveTo(bx, -5); x.quadraticCurveTo(bx + len * 0.18, -22, bx + len * 0.36, -19); x.lineTo(bx + len * 0.4, 0);
  x.lineTo(bx + len * 0.36, 21); x.quadraticCurveTo(bx + len * 0.18, 24, bx, 6); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(90,50,10,.55)'; x.lineWidth = 1;
  for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(bx + 4, i * 1.4); x.lineTo(bx + len * 0.38, i * 5.2); x.stroke(); }
  x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 1.5; x.stroke();
  // cinta
  x.fillStyle = '#b3141c'; x.fillRect(bx - 3, -6, 7, 13); x.strokeStyle = '#4a0a0e'; x.lineWidth = 1; x.strokeRect(bx - 3, -6, 7, 13);
  x.restore();
  // o candidato
  const ay = cy - r - 2;
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(cx, cy + 4, r * 0.9, 5, 0, 0, 7); x.fill();
  x.save(); x.beginPath(); x.arc(cx, ay, r, 0, 7); x.clip();
  if (avatar) x.drawImage(avatar, cx - r, ay - r, r * 2, r * 2);
  else { x.fillStyle = color; x.fillRect(cx - r, ay - r, r * 2, r * 2); x.fillStyle = '#fff'; x.font = `bold ${Math.round(r * 1.2)}px ${BODY}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(initial, cx, ay + 1); x.textBaseline = 'alphabetic'; }
  x.restore();
  x.strokeStyle = color; x.lineWidth = 4; x.beginPath(); x.arc(cx, ay, r, 0, 7); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, ay, r + 2.5, 0, 7); x.stroke();
  return ay - r;
}

// `players`: [{ name, score, altitude, avatar }]; `opts.wind`: { dir, strength, turns } para mostrar o vento da rodada
async function renderSky(players, label, opts = {}) {
  const c = createCanvas(W, H), x = c.getContext('2d');
  await drawBackdrop(x);
  // escala de altitude
  x.font = `16px ${BODY}`; x.textAlign = 'left'; x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 1; x.setLineDash([6, 9]);
  for (const a of [0, 25, 50, 75, 100]) {
    const y = BOTTOM - (a / 100) * (BOTTOM - TOP);
    x.beginPath(); x.moveTo(52, y); x.lineTo(W - 10, y); x.stroke();
    x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText(`${a}`, 14, y + 5);
  }
  x.setLineDash([]);
  if (opts.wind && opts.wind.dir !== 'calmo') drawWind(x, opts.wind.dir, opts.wind.strength, opts.wind.turns);
  const n = players.length, colW = Math.min(150, (W - 110) / n), left = 70 + ((W - 90) - colW * n) / 2;
  const r = Math.max(14, Math.min(34, colW * 0.34)), len = Math.min(colW * 0.95, 130);
  players.forEach((p, i) => {
    const cx = left + colW * (i + 0.5), y = BOTTOM - (p.altitude / 100) * (BOTTOM - TOP);
    const col = COLORS[i % COLORS.length];
    x.strokeStyle = col; x.globalAlpha = 0.4; x.lineWidth = 2; x.setLineDash([3, 6]); x.beginPath(); x.moveTo(cx, y + 6); x.lineTo(cx, GROUND); x.stroke(); x.setLineDash([]); x.globalAlpha = 1;
    const topY = drawBroom(x, cx, y, len, col, p.avatar, p.name[0] ?? '?', r);
    const badge = String(p.score), bw = 14 + badge.length * 11;
    x.fillStyle = 'rgba(10,8,25,.78)'; x.beginPath(); x.roundRect(cx - bw / 2, topY - 30, bw, 24, 12); x.fill();
    x.strokeStyle = col; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#fff'; x.font = `bold 18px Arial, sans-serif`; x.textAlign = "center"; x.fillText(badge, cx, topY - 11);
    x.fillStyle = '#fff'; x.font = `${n > 12 ? 13 : 17}px ${BODY}`;
    const max = n > 12 ? 8 : 13;
    x.fillText(p.name.length > max ? p.name.slice(0, max - 1) + '…' : p.name, cx, GROUND + 34);
    if (p.mana !== undefined) { x.fillStyle = '#9fd0ff'; x.font = `${n > 12 ? 12 : 15}px ${BODY}`; x.fillText(`${p.mana} mana`, cx, GROUND + 58); }
  });
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `40px ${TITLE}`; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8; x.fillText(label, 24, 54); x.shadowBlur = 0;
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'ceu.png' });
}

// ---------- mensagens (sempre containers) ----------
const text = content => new TextDisplayBuilder().setContent(content);
function box(parts, { image = true, rows = [] } = {}) { // `image`: true = o céu (ceu.png), ou o nome de outro arquivo anexado
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  const [head, ...rest] = parts;
  c.addTextDisplayComponents(text(head));
  if (image) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${image === true ? 'ceu.png' : image}`)));
  if (rest.length) c.addTextDisplayComponents(text(rest.join('\n')));
  if (rows.length) { c.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)); c.addActionRowComponents(...rows); }
  return c;
}
const payload = (container, file) => ({ components: [container], flags: MessageFlags.IsComponentsV2, files: file ? [file] : [], allowedMentions: { parse: [] } });
const editPayload = (container, file) => ({ ...payload(container, file), attachments: [] }); // troca a imagem antiga pela nova

const buttons = (eventId, round) => [
  new ActionRowBuilder().addComponents(...Object.entries(V.LEANS).map(([k, l]) =>
    new ButtonBuilder().setCustomId(`ex:${eventId}:${round}:l:${k}`).setLabel(`Inclinar: ${l.name}`).setEmoji(l.emoji).setStyle(ButtonStyle.Primary))),
  new ActionRowBuilder().addComponents(...Object.entries(V.POWERS).map(([k, p]) =>
    new ButtonBuilder().setCustomId(`ex:${eventId}:${round}:m:${k}`).setLabel(p.short[0].toUpperCase() + p.short.slice(1)).setEmoji(pi.icon('mana')).setStyle(ButtonStyle.Secondary))),
];

// ---------- botões dos candidatos ----------
async function handleExamButton(interaction) {
  const [, eventId, round, kind, value] = interaction.customId.split(':');
  const ev = events.get(eventId);
  // a resposta só aparece para a pessoa e some sozinha (senão ela precisa clicar em "dispensar")
  const say = async content => { await interaction.reply({ content, flags: MessageFlags.Ephemeral }); setTimeout(() => interaction.deleteReply().catch(() => {}), 4000); };
  if (!ev || ev.round !== Number(round) || !ev.open) return say('⏱️ Essa rajada já passou. Espere a próxima.');
  const p = ev.players.get(interaction.user.id);
  if (!p) return say('Você não está na lista dos candidatos deste exame.');
  const pick = ev.picks.get(p.id) ?? {};
  // cada escolha trava na hora: escolheu a inclinação (ou a mana), não dá mais para mexer nela nesta rajada
  if (kind === 'l' && pick.lean) return say('🔒 Você já escolheu a **inclinação** desta rajada e não dá mais para trocar.');
  if (kind !== 'l' && pick.power) return say('🔒 Você já escolheu a **mana** desta rajada e não dá mais para trocar.');
  if (kind === 'l') pick.lean = value; else pick.power = Number(value);
  ev.picks.set(p.id, pick);
  const lean = pick.lean ? `${V.LEANS[pick.lean].emoji} ${V.LEANS[pick.lean].name}` : '— (falta escolher)';
  const power = pick.power ? `${pi.ic('mana')} ${V.POWERS[pick.power].name} (custa ${V.costOf(pick.power)})` : '— (falta escolher)';
  return say(`**Rodada ${ev.round}** · Inclinação: ${lean} · Mana: ${power}\n${pi.ic('mana')} Você tem **${p.mana}** de mana.\n${pick.lean && pick.power ? '🔒 **Tudo travado.** Não dá mais para trocar nada nesta rajada.' : '-# 🔒 Essa escolha já travou. Falta escolher a outra coisa.'}`);
}

// ---------- o exame ----------
// `candidates`: [{ id, name, avatarUrl }]. Devolve a lista final [{ id, name, score }] (do melhor para o pior) ou null se cancelado.
async function runBroomPhase(channel, candidates, { rng = Math.random } = {}) {
  const id = crypto.randomBytes(4).toString('hex');
  const ev = { id, round: 0, open: false, picks: new Map(), players: new Map() };
  for (const c of candidates) {
    const stats = getCombatStats(c.id);
    ev.players.set(c.id, {
      id: c.id, name: c.name, avatar: c.avatarUrl ? await loadAvatar(c.avatarUrl) : null, mana: stats.maxMana,
      altitude: V.START_ALTITUDE, score: 0, falls: 0, perfect: 0,
    });
  }
  events.set(id, ev); byChannel.set(channel.id, id);
  const list = () => [...ev.players.values()];
  const sorted = () => list().sort((a, b) => b.score - a.score || b.altitude - a.altitude);
  try {
    await channel.send(payload(box([
      `# ${ic('vassoura')} Exame de Admissão · 1ª fase: a Vassoura`,
      [
        `Candidatos: ${list().map(p => p.name).join(', ')}`,
        '',
        `Serão **${V.ROUNDS} rajadas**. Em cada uma, escolha **duas coisas** nos botões, em até **${V.ROUND_MS / 1000}s**. **Cada escolha trava na hora: depois de clicar, não dá mais para trocar.**`,
        ic('inclinacao') + ' **Inclinação:** incline a vassoura **contra** o vento. Fique atento: às vezes o vento **vira no meio da rajada**, e vale o lado final.',
        pi.ic('mana') + ' **Mana:** quanto mais forte o vento, mais mana a vassoura pede, mas o **ar** também pesa (ou alivia), e o bot avisa quando isso acontece.',
        'Mana a menos faz a vassoura afundar, a mais faz ela tremer. A mana do exame é a sua **mana máxima**, e ela **não dá para gastar toda rodada**: é preciso economizar.',
        'Todo mundo **começa no chão**: acertando, a vassoura decola e sobe. Quem já está no ar e chega a 0 de altitude cai de volta ao chão (é amparado, mas perde pontos). A nota é a soma dos pontos das rodadas.',
        '-# A primeira rajada vem em cerca de 50 segundos. Leia com calma.',
      ].join('\n'),
    ], { image: 'como-vassoura.gif' }), new AttachmentBuilder(HOWTO_GIF, { name: 'como-vassoura.gif' })));
    await sleep(50_000); // tempo para ler a explicação antes da 1ª rajada

    for (let round = 1; round <= V.ROUNDS; round++) {
      if (ev.cancelled) { await channel.send(payload(box(['🛑 O exame foi cancelado pela staff.'], { image: false }))); return null; }
      const r = V.roll(rng);
      ev.round = round; ev.picks = new Map(); ev.open = true;
      const windText = r.start === 'calmo'
        ? `O vento está **parado**, só sobe ${V.STRENGTHS[r.strength]}.`
        : r.turns
          ? `Vem **${V.STRENGTHS[r.strength]}** pela **${r.start}**... mas ele **vira para a ${r.wind}**!`
          : `Vem **${V.STRENGTHS[r.strength]}** pela **${r.start}**!`;
      const airText = r.cue ? `\n${r.air > 0 ? '🌫️ O ar está **pesado**.' : '🍃 O ar está **leve**.'}` : '';
      const msg = await channel.send(payload(
        box([`## 🌬️ Rajada ${round}/${V.ROUNDS}`, `${windText}${airText}\n-# Escolha a inclinação e a mana. Você tem ${V.ROUND_MS / 1000}s.`], { rows: buttons(id, round) }),
        await renderSky(sorted(), `Rajada ${round}/${V.ROUNDS}`, { wind: { dir: r.start, strength: r.strength, turns: r.turns } }),
      ));
      await sleep(V.ROUND_MS);
      ev.open = false;
      if (ev.cancelled) { await msg.edit({ components: [box([`## 🌬️ Rajada ${round}/${V.ROUNDS}`, '🛑 Cancelada.'], { image: false })] }).catch(() => {}); await channel.send(payload(box(['🛑 O exame foi cancelado pela staff.'], { image: false }))); return null; }

      const lines = [];
      for (const p of list()) {
        const res = V.scoreRound(r, ev.picks.get(p.id), p);
        p.mana = Math.max(0, p.mana - res.spent);
        p.altitude = res.altitude;
        p.score = Math.max(0, p.score + res.points);
        if (res.fell) p.falls++;
        if (res.perfect) p.perfect++;
        const mark = res.perfect ? '✨' : res.leanOk ? '👍' : '💨';
        lines.push(`${mark} **${p.name}** ${res.points >= 0 ? '+' : ''}${res.points} · ${pi.ic('mana')}${p.mana}${res.notes.length ? ` · ${res.notes.join(', ')}` : ''}`);
      }
      let body = `Para uma vassoura comum, a mana certa era **${V.POWERS[V.baseIdeal(r)].short}** e a inclinação, **${V.LEANS[V.IDEAL_LEAN[r.wind]].name}**.\n${lines.join('\n')}`;
      if (body.length > 3000) body = body.slice(0, 2990) + '…';
      await msg.edit(editPayload(box([`## 🌬️ Rajada ${round}/${V.ROUNDS} · resultado`, body]), await renderSky(sorted(), `Rajada ${round}/${V.ROUNDS}`)));
      await sleep(5_000);
    }

    for (const p of list()) p.score += V.finishBonus(p.altitude);
    const final = sorted();
    const rows = final.map((p, i) => `${rank(i)} **${p.name}** · ${p.score} pts${p.perfect ? ` · ✨${p.perfect} perfeita(s)` : ''}${p.falls ? ` · 🪂${p.falls} queda(s)` : ''}`);
    await channel.send(payload(
      box(['# 🏁 Fim da 1ª fase: a Vassoura', `${rows.join('\n')}\n-# Bônus de até 20 pontos por terminar no alto. As notas ficam guardadas para as próximas fases.`]),
      await renderSky(final, 'Resultado final'),
    ));
    return final.map(({ id: uid, name, score }) => ({ id: uid, name, score }));
  } finally {
    events.delete(id); byChannel.delete(channel.id);
  }
}

// `art`: as peças do desenho, que o GIF explicativo (ferramentas/gerar-gifs-exame.js) reaproveita
module.exports = { runBroomPhase, handleExamButton, running, cancel, renderSky, art: { drawBackdrop, drawWind, drawBroom, W, H, TOP, BOTTOM, GROUND } };
