// Treinamento de concentração (a Atividade do Discord, em site/atividade). Este arquivo é o JUIZ do jogo: sorteia as bolinhas de cada
// onda, mede o tempo de cada toque e calcula a nota e o XP. O navegador só desenha e manda "toquei a bolinha tal"; ninguém ganha XP
// dizendo o que quiser. São 6 ondas: bolinhas de luz (tocar, o mais rápido possível) e pretas (não tocar: cada uma corta 15% da nota).
const crypto = require('crypto');
const { getProfile, save } = require('../combat/profiles');
const R = require('./regras');

// Cada onda: quantas bolinhas de luz e quantas pretas. Mais difícil a cada onda.
const WAVES = [
  { whites: 2, blacks: 1 }, { whites: 3, blacks: 1 }, { whites: 3, blacks: 2 },
  { whites: 4, blacks: 2 }, { whites: 4, blacks: 3 }, { whites: 5, blacks: 3 },
];
const WAVE_MS = 8_000;          // tempo de cada onda; bolinha de luz que sobrar vale zero
const COUNTDOWN_MS = 3_000;     // contagem antes da primeira onda
const GAP_MS = 1_500;           // pausa entre as ondas
const SPREAD_MS = 1_800;        // as bolinhas surgem uma a uma, nesse intervalo depois do começo da onda
const LATE_MS = 400;            // folga para o toque chegar depois do fim da onda (internet)
const EARLY_MS = 250;           // folga para o toque chegar "antes" de a bolinha aparecer (relógios)
const FAST_S = 1.4, SLOW_S = 4.4, MIN_PTS = 0.3; // toque em até 1,4s vale 1; a partir de 4,4s vale 0,3
const BLACK_CUT = 0.85;         // cada bolinha preta tocada multiplica a nota por isso (−15%)
const GRADES = [[0.9, 'S'], [0.75, 'A'], [0.55, 'B'], [0.35, 'C'], [0, 'D']];
const FIELD = { w: 160, h: 100, top: 28, pad: 12, minDist: 19, radius: 6.5 }; // o campo em unidades; `top` deixa espaço para o placar

const sessions = new Map(); // id -> sessão
const byUser = new Map();   // id do jogador -> id da sessão em andamento
let discordClient = null;
const setClient = client => { discordClient = client; };

const total = key => WAVES.reduce((s, w) => s + w[key], 0);
const gradeOf = score => GRADES.find(([min]) => score >= min)[1];
const rand = (min, max) => min + Math.random() * (max - min);
const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Pontos de um toque pela rapidez (segundos desde o toque anterior, ou desde que a bolinha apareceu)
const pointsFor = seconds => Math.max(MIN_PTS, Math.min(1, 1 - (1 - MIN_PTS) * (seconds - FAST_S) / (SLOW_S - FAST_S)));

// Posições espalhadas (nunca coladas) e o momento em que cada bolinha aparece
function placeOrbs(cfg) {
  const kinds = shuffle([...Array(cfg.whites).fill('luz'), ...Array(cfg.blacks).fill('sombra')]);
  const orbs = [];
  kinds.forEach((kind, i) => {
    let x, y;
    for (let tries = 0; tries < 300; tries++) {
      x = rand(FIELD.pad, FIELD.w - FIELD.pad);
      y = rand(FIELD.top + FIELD.pad / 2, FIELD.h - FIELD.pad);
      if (orbs.every(o => Math.hypot(o.x - x, o.y - y) >= FIELD.minDist)) break;
    }
    orbs.push({ id: i, kind, x: +x.toFixed(1), y: +y.toFixed(1), at: i === 0 ? Math.round(rand(0, 300)) : Math.round(rand(0, SPREAD_MS)), state: null });
  });
  return orbs;
}

function startWave(s, delay) {
  s.wave += 1;
  s.orbs = placeOrbs(WAVES[s.wave - 1]);
  s.waveStart = Date.now() + delay;
  s.lastEvent = s.waveStart;
  clearTimeout(s.timer);
  const wave = s.wave;
  s.timer = setTimeout(() => advance(s, wave), delay + WAVE_MS + LATE_MS);
}

// A onda acabou (tempo ou todas as de luz tocadas): vem a próxima, ou o fim
function advance(s, wave) {
  if (s.done || s.wave !== wave) return;
  if (s.wave >= WAVES.length) return finish(s);
  startWave(s, GAP_MS);
}

// O que o navegador pode saber de uma sessão
function publicState(s) {
  const now = Date.now();
  return {
    sessao: s.id, wave: s.wave, waves: WAVES.length, waveMs: WAVE_MS, startsIn: s.waveStart - now,
    whites: total('whites'), got: s.got, blackHit: s.blackHit, done: s.done,
    orbs: s.orbs.map(o => ({ id: o.id, kind: o.kind, x: o.x, y: o.y, at: o.at, state: o.state })),
    result: s.result ?? null,
  };
}

function finish(s) {
  clearTimeout(s.timer);
  s.done = true;
  byUser.delete(s.userId);
  const whites = total('whites');
  const score = Math.max(0, Math.min(1, (s.points / whites) * BLACK_CUT ** s.blackHit));
  const profile = getProfile(s.userId);
  const xp = R.xpFor(profile.level, 'concentracao', score);
  const xpText = R.giveXp(profile, xp);
  save();
  s.result = {
    score, grade: gradeOf(score), got: s.got, whites, blacks: s.blackHit, xp, xpText,
    avgSeconds: s.taps ? s.tapSeconds / s.taps : 0, left: R.remaining(profile, 'concentracao'), name: s.name,
  };
  postResult(s).catch(err => console.error('[treino] resultado no canal:', err.message));
  setTimeout(() => sessions.delete(s.id), 5 * 60_000); // o navegador ainda precisa ler o resultado
}

// O cartão do resultado também vai para o canal onde o jogador treinou
async function postResult(s) {
  if (!discordClient || !s.channelId) return;
  const channel = await discordClient.channels.fetch(s.channelId).catch(() => null);
  if (!channel?.send) return;
  const {
    ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, AttachmentBuilder, MessageFlags,
  } = require('discord.js');
  const r = s.result;
  const image = await require('./concentracaoArt').renderResult(r);
  const c = new ContainerBuilder().setAccentColor(0xf2c94c)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## 🧘 Treinamento de Concentração · conceito **${r.grade}**\n<@${s.userId}> terminou o treino.`))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://resultado.jpg')))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(r.xpText));
  await channel.send({ components: [c], flags: MessageFlags.IsComponentsV2, files: [new AttachmentBuilder(image, { name: 'resultado.jpg' })], allowedMentions: { parse: [] } });
}

// ---- Chamadas da Atividade (src/web/atividade.js) ----

// O que a tela de abertura precisa: a sessão em andamento (se o jogador reabriu a Atividade) ou o resumo do dia
function status(userId) {
  const profile = getProfile(userId);
  const s = sessions.get(byUser.get(userId));
  if (s) { tick(s); return { ...publicState(s), emAndamento: true }; }
  return {
    emAndamento: false, nome: profile.name ?? null, restantes: R.remaining(profile, 'concentracao'),
    xpMax: R.xpFor(profile.level, 'concentracao'), nivel: profile.level, waves: WAVES.length, whites: total('whites'), waveMs: WAVE_MS,
  };
}

// Começa o treino (gasta o treino do dia)
function iniciar(userId, channelId) {
  const profile = getProfile(userId);
  if (byUser.has(userId)) return { state: status(userId) };
  if (!profile.name) return { error: 'Crie a sua ficha com /ficha antes de treinar.' };
  if (!R.remaining(profile, 'concentracao')) return { error: 'Você já fez o treino de concentração de hoje. Volte amanhã!' };
  R.consume(profile, 'concentracao');
  save();
  const s = {
    id: crypto.randomBytes(6).toString('hex'), userId, name: profile.name, channelId: /^\d{15,25}$/.test(String(channelId)) ? String(channelId) : null,
    wave: 0, orbs: [], waveStart: 0, lastEvent: 0, timer: null, points: 0, got: 0, blackHit: 0, taps: 0, tapSeconds: 0, done: false, result: null,
  };
  sessions.set(s.id, s); byUser.set(userId, s.id);
  startWave(s, COUNTDOWN_MS);
  return { state: publicState(s) };
}

// Se o tempo da onda já passou e o aviso do relógio ainda não rodou, anda a sessão agora
function tick(s) {
  if (!s.done && Date.now() > s.waveStart + WAVE_MS + LATE_MS) advance(s, s.wave);
}

function current(userId, sessionId) {
  const s = sessions.get(sessionId);
  return s && s.userId === userId ? s : null;
}

function estado(userId, sessionId) {
  const s = current(userId, sessionId);
  if (!s) return null;
  tick(s);
  return publicState(s);
}

// Um toque na bolinha `orbId` da onda `wave`. O tempo conta aqui no servidor.
function clique(userId, sessionId, wave, orbId) {
  const now = Date.now();
  const s = current(userId, sessionId);
  if (!s) return null;
  tick(s);
  if (s.done || Number(wave) !== s.wave) return publicState(s);
  const orb = s.orbs.find(o => o.id === Number(orbId));
  const visibleAt = s.waveStart + (orb?.at ?? 0);
  if (!orb || orb.state || now < visibleAt - EARLY_MS || now > s.waveStart + WAVE_MS + LATE_MS) return publicState(s);

  if (orb.kind === 'luz') {
    const seconds = Math.max(0, now - Math.max(s.lastEvent, visibleAt)) / 1000;
    orb.state = 'got';
    s.got += 1; s.points += pointsFor(seconds); s.taps += 1; s.tapSeconds += seconds; s.lastEvent = now;
    if (s.orbs.every(o => o.kind !== 'luz' || o.state)) advance(s, s.wave);
  } else {
    orb.state = 'boom';
    s.blackHit += 1;
  }
  return publicState(s);
}

module.exports = { WAVES, FIELD, pointsFor, placeOrbs, setClient, status, iniciar, estado, clique };
