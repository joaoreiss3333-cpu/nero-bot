// O Exame de Admissão como Atividade do Discord: as três primeiras fases (vassoura, tiro ao alvo e parede rúnica) acontecem numa
// página (site/atividade/exame.js) em vez de mensagens no canal. As REGRAS são as mesmas de vassoura.js, tiro.js e parede.js; aqui só
// fica o "juiz": o servidor guarda o estado, marca o tempo, recebe as escolhas e conta os pontos. A página só desenha e envia as ações.
// O x1 (4ª fase) continua no canal (dueloRun.js): este arquivo devolve as notas somadas para ele.
// Fluxo: o bot manda no canal uma mensagem com o botão "Abrir o Exame" (launchActivity); a página busca `estado()` toda hora
// (e manda `acao()` quando o candidato escolhe algo). Nada aqui depende da página: quem confere tudo é o servidor.
const {
  ContainerBuilder, TextDisplayBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const { EMBED_COLOR } = require('../combat/config');
const { getCombatStats } = require('../combat/characters');
const V = require('./vassoura');
const T = require('./tiro');
const W = require('./parede');
const { rank } = require('./exameIcons');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const sessions = new Map(); // id do canal -> exame em andamento
const byUser = new Map();   // id do candidato -> exame (vale até a página mostrar o resultado final)

// Tempos (em ms). Nenhum número aqui é definitivo.
const TIME = {
  lobby: 240_000,       // espera pelos candidatos abrirem a Atividade
  allHere: 8_000,       // quando todos chegam, a contagem para começar
  intro: 40_000,        // ler a explicação de cada fase (acaba antes se todos apertarem "Entendi")
  phaseEnd: 9_000,      // a classificação no fim de cada fase
  vround: 20_000, vresult: 7_000,
  lead: 3_000, tround: 15_000, tresult: 5_000, // tiro: contagem antes dos alvos aparecerem, tempo e resultado de cada rodada
  wround: 45_000, wresult: 9_000,
  keep: 10 * 60_000,    // quanto tempo a página ainda mostra o resultado depois do fim
};
const PRESENT_MS = 10_000; // quem não pergunta o estado há mais que isso é considerado fora da Atividade

// Tiro ao alvo na Atividade: várias miras (alvos de papel) voam pela tela em curvas e o candidato tem um tempo para acertar o máximo
// que conseguir (clica/toca no alvo). Quanto mais perto do centro do alvo, mais pontos. A cada rodada há mais alvos, menores e mais rápidos.
// O caminho de cada alvo é uma conta do tempo (igual aqui e na página), então o servidor sabe onde cada um estava quando a pessoa atirou.
const FIELD = { w: 160, h: 100, top: 14 }; // o campo em unidades (a página usa as mesmas)
const TIRO = [
  { n: 4, speed: 1.0, r: 9.5 },
  { n: 5, speed: 1.3, r: 9 },
  { n: 6, speed: 1.65, r: 8.5 },
  { n: 7, speed: 2.0, r: 8 },
  { n: 8, speed: 2.5, r: 7.5 },
];
const TIRO_MS = TIME.tround; // tempo de cada rodada
const COOLDOWN_MS = 330;     // intervalo mínimo entre dois disparos do mesmo candidato (senão era só apertar sem parar)
const RESPAWN_MS = 1_400;    // o alvo acertado some desse jeito e volta depois, para sempre ter o que acertar
const RINGS = [[0.2, 10], [0.5, 7], [0.8, 4], [1, 2]]; // [até que fração do raio, pontos]
const TIRO_REF = 70;         // acertos que somam isso numa rodada dão a nota cheia (T.MAX_POINTS); abaixo disso é proporcional
const rand = (a, b) => a + Math.random() * (b - a);

// Os alvos da rodada: cada um percorre uma curva (duas senoides) dentro do campo
function makeTargets(cfg) {
  return Array.from({ length: cfg.n }, () => {
    const ax = rand(25, 55), ay = rand(8, 18);
    return {
      cx: +rand(cfg.r + ax + 2, FIELD.w - cfg.r - ax - 2).toFixed(2), cy: +rand(FIELD.top + cfg.r + ay, FIELD.h - cfg.r - ay - 2).toFixed(2), ax: +ax.toFixed(2), ay: +ay.toFixed(2),
      wx: +(rand(0.45, 0.95) * cfg.speed).toFixed(3), wy: +(rand(0.6, 1.4) * cfg.speed).toFixed(3), px: +rand(0, 6.28).toFixed(3), py: +rand(0, 6.28).toFixed(3),
    };
  });
}
const targetPos = (tg, t0, t) => { const s = (t - t0) / 1000; return [tg.cx + tg.ax * Math.sin(tg.wx * s + tg.px), tg.cy + tg.ay * Math.sin(tg.wy * s + tg.py)]; };
const ringPoints = ratio => { for (const [lim, pts] of RINGS) if (ratio <= lim) return pts; return 0; };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Texto das linhas da parede sem os emojis personalizados do Discord (`<:nome:id>`) nem o negrito
const plain = s => String(s).replace(/<a?:\w+:\d+>/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

const running = channelId => sessions.has(channelId);
function cancel(channelId) {
  const S = sessions.get(channelId);
  if (S) S.cancelled = true;
  return !!S;
}
const sessionOf = userId => byUser.get(userId) ?? null;
const avatarOf = userId => byUser.get(userId)?.players.get(userId)?.avatarUrl ?? null;

// ---------- auxiliares ----------
const present = S => [...S.players.values()].filter(p => Date.now() - p.seen < PRESENT_MS);
const allPresent = (S, ok) => { const here = present(S); return here.length > 0 && here.every(ok); };
// Espera `ms` (ou até `until()` ficar verdadeiro, ou o exame ser cancelado)
async function wait(S, ms, until) {
  const end = Date.now() + ms;
  while (Date.now() < end && !S.cancelled && !(until && until())) await sleep(150);
}
const refresh = p => { p.score = p.parts.vassoura + p.parts.tiro + p.parts.parede; };
const ranking = S => [...S.players.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

const text = content => new TextDisplayBuilder().setContent(content.length > 3900 ? content.slice(0, 3890) + '…' : content);
const box = (parts, rows = []) => {
  const c = new ContainerBuilder().setAccentColor(EMBED_COLOR);
  parts.forEach(p => c.addTextDisplayComponents(text(p)));
  if (rows.length) c.addActionRowComponents(...rows);
  return c;
};
const payload = container => ({ components: [container], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
const say = (channel, parts, rows) => channel.send(payload(box(parts, rows))).catch(() => {});

// ---------- o que a página recebe ----------
const baseView = (S, userId) => ({
  now: Date.now(), sessao: S.id, fase: S.fase, eu: userId, cancelado: !!S.cancelled, fim: !!S.over,
  jogadores: ranking(S).map(p => ({ id: p.id, name: p.name, score: p.score, presente: Date.now() - p.seen < PRESENT_MS, vassoura: p.parts.vassoura, tiro: p.parts.tiro, parede: p.parts.parede })),
});

function phaseView(S, userId) {
  const ph = S.ph, me = S.players.get(userId);
  if (!ph) return null;
  const out = { kind: ph.kind, stage: ph.stage, until: ph.until ?? null };
  if (ph.stage === 'intro') return { ...out, prontos: [...S.players.values()].filter(p => p.pronto).length, total: S.players.size, euPronto: !!me?.pronto };
  if (ph.stage === 'lobby') return { ...out, comeca: ph.comeca ?? null, total: S.players.size };
  if (ph.stage === 'fimfase' || ph.stage === 'fim') return out;
  const showResult = ph.stage === 'resultado';

  if (ph.kind === 'vassoura') {
    const r = ph.r, mine = ph.picks.get(userId) ?? {};
    return {
      ...out, round: ph.round, rounds: V.ROUNDS, t0: ph.t0, duracao: S.time.vround,
      vento: { ini: r.start, fim: r.wind, vira: r.turns, forca: r.strength, viraEm: Math.round(S.time.vround * 0.45) },
      ar: r.cue ? r.air : 0,
      eu: { lean: mine.lean ?? null, power: mine.power ?? null, confirmou: !!mine.ok, mana: me?.v.mana ?? 0 },
      custos: Object.fromEntries(Object.keys(V.POWERS).map(k => [k, V.POWERS[k].cost])),
      jogadores: [...S.players.values()].map(p => ({ id: p.id, name: p.name, altitude: p.v.altitude, mana: p.v.mana, confirmou: !!ph.picks.get(p.id)?.ok, quedas: p.v.falls })),
      resultado: showResult ? {
        ideal: { lean: V.IDEAL_LEAN[r.wind], power: V.baseIdeal(r) },
        por: Object.fromEntries([...ph.results].map(([id, x]) => [id, { pontos: x.points, notas: x.notes, perfeita: x.perfect, gasto: x.spent, lean: ph.picks.get(id)?.lean ?? null, power: x.power }])),
      } : null,
    };
  }

  if (ph.kind === 'tiro') {
    const mine = ph.state.get(userId);
    return {
      ...out, round: ph.round, rounds: TIRO.length, t0: ph.t0, duracao: TIRO_MS, raio: ph.cfg.r, campo: FIELD, alvos: ph.targets,
      recarga: COOLDOWN_MS, volta: RESPAWN_MS, ref: TIRO_REF, max: T.MAX_POINTS,
      eu: { raw: mine?.raw ?? 0, acertos: mine?.hits ?? 0, tiros: mine?.shots ?? 0, baixos: Object.fromEntries([...(mine?.down ?? [])]) },
      jogadores: [...S.players.values()].map(p => ({ id: p.id, name: p.name, acertos: ph.state.get(p.id)?.hits ?? 0, raw: ph.state.get(p.id)?.raw ?? 0 })),
      resultado: showResult ? { por: Object.fromEntries([...S.players.values()].map(p => {
        const x = ph.state.get(p.id);
        return [p.id, { raw: x?.raw ?? 0, acertos: x?.hits ?? 0, tiros: x?.shots ?? 0, pontos: x?.pontos ?? 0 }];
      })) } : null,
    };
  }

  // parede
  const c = me?.w;
  const mine = ph.picks.get(userId) ?? null;
  const opts = c ? W.optionsFor(c).sort((a, b) => (a.kind === 'hit' ? 0 : 1) - (b.kind === 'hit' ? 0 : 1) || b.cost - a.cost) : [];
  return {
    ...out, round: ph.round, rounds: W.ROUNDS, blocoVida: W.BLOCK_HP, cols: W.COLS, rows: W.ROWS,
    eu: c ? {
      mana: c.mana, maxMana: c.player.maxMana, feito: c.done, pct: W.wallPercent(c.wall), pontos: W.pointsFor(c),
      parede: { blocos: c.wall.blocks.map(b => ({ hp: Math.max(0, Math.round(b.hp)), blindado: !!b.armored })), fraco: c.wall.mark, rachada: !!c.wall.cracked, travada: c.wall.hold > 0 },
      opcoes: opts.map(o => ({ id: o.id, name: o.name, emoji: o.emoji ?? null, tipo: o.kind, custo: o.cost, recarga: o.cooldown, pode: W.usable(o), desc: W.describe(c, o) })),
      respirar: Math.round(c.player.maxMana * W.BREATH),
      escolha: { id: mine, alvo: ph.targets.get(userId) ?? null, confirmou: ph.ready.has(userId) },
      antes: showResult ? ph.antes.get(userId) ?? null : null,
    } : null,
    jogadores: [...S.players.values()].map(p => ({ id: p.id, name: p.name, pct: W.wallPercent(p.w.wall), feito: p.w.done, mana: p.w.mana, confirmou: p.w.done || ph.ready.has(p.id) })),
    linhas: showResult ? ph.lines : null,
  };
}

function estado(userId) {
  const S = sessionOf(userId);
  const me = S?.players.get(userId);
  if (!S || !me) return null;
  me.seen = Date.now();
  const view = { ...baseView(S, userId), ph: phaseView(S, userId) };
  if (S.fase === 'fim') view.ranking = ranking(S).map(p => ({ id: p.id, name: p.name, total: p.score, vassoura: p.parts.vassoura, tiro: p.parts.tiro, parede: p.parts.parede }));
  return view;
}

// ---------- as ações dos candidatos ----------
function acao(userId, body = {}) {
  const S = sessionOf(userId);
  const me = S?.players.get(userId);
  if (!S || !me) return { error: 'Você não está num exame agora.' };
  me.seen = Date.now();
  const ph = S.ph, now = Date.now();
  if (S.over || S.cancelled || !ph) return { error: 'O exame não está aceitando ações agora.' };
  const ok = () => ({ view: estado(userId) });

  if (body.acao === 'pronto') {
    if (ph.stage !== 'intro') return { error: 'Agora não é a explicação.' };
    me.pronto = true;
    return ok();
  }

  if (body.acao === 'vassoura') {
    if (ph.kind !== 'vassoura' || ph.stage !== 'jogo' || Number(body.rodada) !== ph.round || now > ph.until) return { error: 'Essa rajada já passou. Espere a próxima.' };
    const pick = ph.picks.get(userId) ?? {};
    if (pick.ok) return { error: 'Você já confirmou nesta rajada.' };
    if (body.lean !== undefined) { if (!V.LEANS[body.lean]) return { error: 'Inclinação inválida.' }; pick.lean = body.lean; }
    if (body.power !== undefined) { const p = Number(body.power); if (!V.POWERS[p]) return { error: 'Mana inválida.' }; pick.power = p; }
    if (body.confirmar && pick.lean && pick.power) pick.ok = true;
    ph.picks.set(userId, pick);
    return ok();
  }

  if (body.acao === 'tiro') {
    if (ph.kind !== 'tiro' || ph.stage !== 'jogo' || Number(body.rodada) !== ph.round) return { error: 'Essa rodada já passou. Espere a próxima.' };
    if (now < ph.t0 || now > ph.until) return { error: 'Ainda não dá para atirar.' };
    const st = ph.state.get(userId);
    if (now - st.last < COOLDOWN_MS - 60) return ok(); // ainda recarregando: o disparo é ignorado
    st.last = now; st.shots++;
    // O tiro vale o instante em que a pessoa apertou (a página manda a hora do servidor que ela via), com uma folga para a internet
    const at = clamp(Number(body.at) || now, Math.max(ph.t0, now - 700), now);
    const x = Number(body.x), y = Number(body.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return ok();
    let best = null;
    ph.targets.forEach((tg, i) => {
      if ((st.down.get(i) ?? 0) > at) return;
      const [tx, ty] = targetPos(tg, ph.t0, at), d = Math.hypot(tx - x, ty - y);
      if (d <= ph.cfg.r && (!best || d < best.d)) best = { i, d };
    });
    if (best) { st.raw += ringPoints(best.d / ph.cfg.r); st.hits++; st.down.set(best.i, at + RESPAWN_MS); }
    return ok();
  }

  if (body.acao === 'parede') {
    if (ph.kind !== 'parede' || ph.stage !== 'jogo' || Number(body.rodada) !== ph.round || now > ph.until) return { error: 'Essa rodada já passou. Espere a próxima.' };
    const c = me.w;
    if (c.done) return { error: 'Sua parede já caiu! Descanse, você já fez o seu.' };
    if (ph.ready.has(userId)) return { error: 'Você já confirmou nesta rodada.' };
    if (body.escolha !== undefined) {
      if (body.escolha !== 'respirar' && !W.optionsFor(c).some(o => o.id === body.escolha && W.usable(o))) return { error: 'Essa magia não dá para usar agora.' };
      if (ph.picks.get(userId) !== body.escolha) ph.targets.delete(userId);
      ph.picks.set(userId, body.escolha);
    }
    if (body.alvo !== undefined) {
      const i = Number(body.alvo);
      if (!Number.isInteger(i) || i < 0 || i >= W.COLS * W.ROWS || c.wall.blocks[i].hp <= 0) return { error: 'Esse bloco já caiu. Escolha outro.' };
      ph.targets.set(userId, i);
    }
    if (body.confirmar) ph.ready.add(userId);
    return ok();
  }
  return { error: 'Ação desconhecida.' };
}

// ---------- fases ----------
async function intro(S, kind) {
  S.players.forEach(p => { p.pronto = false; });
  S.ph = { kind, stage: 'intro', until: Date.now() + S.time.intro };
  await wait(S, S.time.intro, () => allPresent(S, p => p.pronto));
}

async function endPhase(S, kind, title, note) {
  S.ph = { kind, stage: 'fimfase', until: Date.now() + S.time.phaseEnd };
  const rows = ranking(S).map((p, i) => `${rank(i)} **${p.name}** · ${p.score} pts`);
  await say(S.channel, [title, `${rows.join('\n')}\n-# ${note}`]);
  await wait(S, S.time.phaseEnd);
}

async function runVassoura(S, rng = Math.random) {
  for (const p of S.players.values()) p.v = { mana: getCombatStats(p.id).maxMana, altitude: V.START_ALTITUDE, falls: 0, perfect: 0, points: 0 };
  S.fase = 'vassoura';
  await intro(S, 'vassoura');
  for (let round = 1; round <= V.ROUNDS && !S.cancelled; round++) {
    const r = V.roll(rng), t0 = Date.now();
    const ph = S.ph = { kind: 'vassoura', stage: 'jogo', round, t0, until: t0 + S.time.vround, r, picks: new Map(), results: new Map() };
    await wait(S, S.time.vround, () => allPresent(S, p => ph.picks.get(p.id)?.ok));
    if (S.cancelled) return false;
    for (const p of S.players.values()) {
      const res = V.scoreRound(r, ph.picks.get(p.id), p.v);
      p.v.mana = Math.max(0, p.v.mana - res.spent);
      p.v.altitude = res.altitude;
      p.v.points = Math.max(0, p.v.points + res.points);
      if (res.fell) p.v.falls++;
      if (res.perfect) p.v.perfect++;
      p.parts.vassoura = p.v.points; refresh(p);
      ph.results.set(p.id, res);
    }
    ph.stage = 'resultado'; ph.until = Date.now() + S.time.vresult;
    await wait(S, S.time.vresult);
  }
  if (S.cancelled) return false;
  for (const p of S.players.values()) { p.v.points += V.finishBonus(p.v.altitude); p.parts.vassoura = p.v.points; refresh(p); }
  await endPhase(S, 'vassoura', '# 🏁 Fim da 1ª fase: a Vassoura', 'Bônus de até 20 pontos por terminar no alto. As notas ficam guardadas para as próximas fases.');
  return !S.cancelled;
}

async function runTiro(S) {
  for (const p of S.players.values()) p.t = { points: 0, hits: 0 };
  S.fase = 'tiro';
  await intro(S, 'tiro');
  for (let i = 0; i < TIRO.length && !S.cancelled; i++) {
    const cfg = TIRO[i], t0 = Date.now() + S.time.lead;
    const ph = S.ph = {
      kind: 'tiro', stage: 'jogo', round: i + 1, t0, until: t0 + S.time.tround, cfg, targets: makeTargets(cfg),
      state: new Map([...S.players.keys()].map(id => [id, { raw: 0, hits: 0, shots: 0, last: 0, down: new Map(), pontos: 0 }])),
    };
    await wait(S, ph.until - Date.now());
    if (S.cancelled) return false;
    for (const p of S.players.values()) {
      const st = ph.state.get(p.id);
      st.pontos = Math.round(T.MAX_POINTS * clamp(st.raw / TIRO_REF, 0, 1));
      p.t.points += st.pontos; p.t.hits += st.hits;
      p.parts.tiro = p.t.points; refresh(p);
    }
    ph.stage = 'resultado'; ph.until = Date.now() + S.time.tresult;
    await wait(S, S.time.tresult);
  }
  if (S.cancelled) return false;
  await endPhase(S, 'tiro', '# 🏁 Fim da 2ª fase: o Tiro ao Alvo', '🎯 As notas ficam guardadas para as próximas fases.');
  return !S.cancelled;
}

async function runParede(S, rng = Math.random) {
  const layout = W.newLayout(rng);
  for (const p of S.players.values()) { p.w = W.newCandidate({ id: p.id, name: p.name }); p.w.wall = W.newWall(layout); }
  S.fase = 'parede';
  await intro(S, 'parede');
  for (let round = 1; round <= W.ROUNDS && !S.cancelled; round++) {
    const cs = [...S.players.values()];
    if (cs.every(p => p.w.done)) break;
    const t0 = Date.now();
    const ph = S.ph = { kind: 'parede', stage: 'jogo', round, t0, until: t0 + S.time.wround, picks: new Map(), targets: new Map(), ready: new Set(), antes: new Map(), lines: [] };
    await wait(S, S.time.wround, () => allPresent(S, p => p.w.done || ph.ready.has(p.id)));
    if (S.cancelled) return false;
    const left = W.ROUNDS - round;
    for (const p of cs) {
      if (p.w.done) continue;
      ph.antes.set(p.id, p.w.wall.blocks.map(b => Math.max(0, Math.round(b.hp))));
      const out = W.playRound(p.w, ph.picks.get(p.id), left, { target: ph.targets.get(p.id) });
      ph.lines.push({ id: p.id, nome: p.name, texto: plain(out.join(' · ')), caiu: p.w.done });
    }
    for (const p of cs) { p.parts.parede = W.pointsFor(p.w); refresh(p); }
    ph.stage = 'resultado'; ph.until = Date.now() + S.time.wresult;
    await wait(S, S.time.wresult);
  }
  if (S.cancelled) return false;
  await endPhase(S, 'parede', '# 🧱 Fim da 3ª fase: a Parede Rúnica', 'As notas ficam guardadas para as próximas fases.');
  return !S.cancelled;
}

const RUNNERS = { vassoura: runVassoura, tiro: runTiro, parede: runParede };

// ---------- o botão "Abrir o Exame" no canal ----------
async function handleOpenButton(interaction) {
  const S = sessions.get(interaction.customId.split(':')[2]) ?? byUser.get(interaction.user.id);
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!S || S.over) return reply('Esse exame já acabou.');
  if (!S.players.has(interaction.user.id)) return reply('Você não está na lista dos candidatos deste exame.');
  try {
    await interaction.launchActivity();
  } catch (err) {
    console.error('[exame] launchActivity:', err.message);
    return reply('Não consegui abrir a Atividade. Entre num canal de voz do servidor e aperte o botão de novo.');
  }
}

// ---------- o exame ----------
// `candidates`: [{ id, name, avatarUrl }]. Devolve [{ id, name, score }] (do melhor para o pior) ou null se cancelado.
// `phases`: quais fases rodar (o normal é as três); `time`: tempos diferentes (para testar).
async function runActivityExam(channel, candidates, { phases = ['vassoura', 'tiro', 'parede'], time = {}, rng = Math.random } = {}) {
  const S = {
    id: Math.random().toString(36).slice(2, 8), channelId: channel.id, channel, fase: 'lobby', ph: null, over: false, cancelled: false,
    time: { ...TIME, ...time }, players: new Map(),
  };
  for (const c of candidates) S.players.set(c.id, { id: c.id, name: c.name, avatarUrl: c.avatarUrl ?? null, seen: 0, pronto: false, score: 0, parts: { vassoura: 0, tiro: 0, parede: 0 } });
  sessions.set(channel.id, S);
  for (const c of candidates) byUser.set(c.id, S);
  try {
    await channel.send(payload(box([
      '# 🧹 Exame de Admissão dos Cavaleiros Mágicos',
      [
        `Candidatos: ${candidates.map(c => c.name).join(', ')}`,
        '',
        'O exame acontece numa **Atividade**: aperte o botão abaixo para abrir. Entre num **canal de voz** do servidor se o Discord pedir.',
        'Serão três fases: **🧹 Vassoura**, **🎯 Tiro ao Alvo** e **🧱 Parede Rúnica**. Depois, o **x1** é aqui no canal.',
        `-# Vocês têm cerca de ${Math.round(S.time.lobby / 60000)} minutos para entrar. O exame começa quando todos chegarem.`,
      ].join('\n'),
    ], [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`exa:open:${channel.id}`).setLabel('Abrir o Exame').setEmoji('🧹').setStyle(ButtonStyle.Success))])));

    // espera na sala: começa quando todos chegarem (mais uma contagem) ou quando o tempo acabar
    S.ph = { kind: 'lobby', stage: 'lobby', until: Date.now() + S.time.lobby };
    let allIn = null;
    await wait(S, S.time.lobby, () => {
      const here = present(S).length === S.players.size;
      if (here && !allIn) { allIn = Date.now() + S.time.allHere; S.ph.comeca = allIn; }
      if (!here && allIn) { allIn = null; S.ph.comeca = null; }
      return allIn && Date.now() >= allIn;
    });
    if (!S.cancelled && !present(S).length) {
      await say(channel, ['⌛ Ninguém abriu a Atividade a tempo. O exame foi encerrado.']);
      S.cancelled = true;
    }
    for (const kind of phases) {
      if (S.cancelled) break;
      if (!(await RUNNERS[kind](S, rng))) break;
    }
    if (S.cancelled) {
      await say(channel, ['🛑 O exame foi cancelado pela staff.']);
      return null;
    }
    S.fase = 'fim'; S.ph = { kind: 'fim', stage: 'fim' };
    return ranking(S).map(p => ({ id: p.id, name: p.name, score: p.score }));
  } finally {
    S.over = true;
    sessions.delete(channel.id);
    setTimeout(() => { for (const c of candidates) if (byUser.get(c.id) === S) byUser.delete(c.id); }, S.time.keep).unref?.();
  }
}

module.exports = { runActivityExam, handleOpenButton, running, cancel, sessionOf, estado, acao, avatarOf, TIRO, TIME };
