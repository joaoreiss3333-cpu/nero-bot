// Missões DIÁRIAS e SEMANAIS: o motor. O catálogo está em quests-config.js (só dados).
//
//  - 3 missões sorteadas por tipo × personagem × período, gravadas no primeiro acesso ou evento do período. Sem sortear de novo.
//  - O jogo só EMITE eventos (eventos.js); aqui os contadores escutam. A chave do evento é única: o mesmo evento nunca conta duas vezes.
//  - Resgatar paga todas as concluídas do período de uma vez. Quem não resgatou até o reset perde.
//  - O pagamento tem um "ledger" (`pagos`): a referência é a autoridade, o estado da missão é consertado a partir dela.
const { randomInt } = require('crypto');
const store = require('./store');
const relogio = require('./relogio');
const hub = require('./hub');
const { DIARIAS, SEMANAIS, SORTEIO, RECOMPENSA, xpDaMissao, PVP } = require('./quests-config');
const { getProfile, save: salvarFichas } = require('../combat/profiles');
const { addXp } = require('../combat/progression');
const { getItem, addItem, hasItem } = require('../combat/items');
const { getParty } = require('../combat/parties');
const { fmt } = require('../combat/economy');
const { ActionRowBuilder, ButtonStyle } = require('discord.js');

const TIPOS = {
  diaria: { lista: DIARIAS, chave: relogio.chaveDoDia, reset: relogio.proximaMeiaNoite, nome: 'diárias', aba: 'diarias', titulo: 'Diárias', emoji: '📅', ordem: 10, quando: 'à meia-noite' },
  semanal: { lista: SEMANAIS, chave: relogio.chaveDaSemana, reset: relogio.proximoDomingo, nome: 'semanais', aba: 'semanais', titulo: 'Semanais', emoji: '🗓️', ordem: 20, quando: 'no domingo' },
};

const estado = () => { const x = store.extras(); x.quests ??= { atrib: {}, eventos: {}, pares: {}, pagos: {} }; return x.quests; };
const catalogo = tipo => Object.fromEntries(TIPOS[tipo].lista.map(m => [m.id, m]));

// ---------------- Sorteio ----------------

const elegivel = (m, userId) => !m.need || (m.need === 'party' && Boolean(getParty(userId)));

function embaralhar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// As missões do período atual do jogador (sorteia e grava na primeira vez). Devolve [{ slot, key, quest, rec }]
function atribuicoesDe(userId, tipo, ts = relogio.agora()) {
  const T = TIPOS[tipo];
  const chave = T.chave(ts);
  const q = estado();
  const prefixo = `${userId}|${tipo}|${chave}|`;
  let existentes = Object.keys(q.atrib).filter(k => k.startsWith(prefixo));
  if (!existentes.length) {
    const escolhidas = embaralhar(T.lista.filter(m => elegivel(m, userId))).slice(0, SORTEIO[tipo]);
    escolhidas.forEach((m, slot) => { q.atrib[`${prefixo}${slot}`] = { quest: m.id, progresso: 0, vistas: [], concluidaEm: null, resgatadaEm: null }; });
    store.salvar();
    existentes = Object.keys(q.atrib).filter(k => k.startsWith(prefixo));
  }
  const cat = catalogo(tipo);
  return existentes.sort().map(key => ({ key, slot: Number(key.split('|')[3]), quest: cat[q.atrib[key].quest], rec: q.atrib[key], chave }))
    .filter(a => a.quest); // missão tirada do catálogo some do período (nada a pagar)
}

// ---------------- Eventos (contadores) ----------------

// O jogo chama isto quando algo acontece. Nunca lança para dentro de quem chamou. `chave` torna o evento único.
function registrar(userId, metrica, { chave, quantidade = 1 } = {}) {
  try {
    const q = estado();
    if (chave) {
      if (q.eventos[chave]) return false;
      q.eventos[chave] = relogio.agora();
    }
    let mexeu = false;
    for (const tipo of Object.keys(TIPOS)) {
      for (const a of atribuicoesDe(userId, tipo)) {
        const { quest, rec } = a;
        if (rec.concluidaEm || !quest.metricas.includes(metrica)) continue;
        if (quest.distinct) {
          rec.vistas ??= [];
          if (rec.vistas.includes(metrica)) continue;
          rec.vistas.push(metrica);
          rec.progresso = rec.vistas.length;
        } else rec.progresso = Math.min(quest.alvo, rec.progresso + quantidade);
        if (rec.progresso >= quest.alvo) rec.concluidaEm = relogio.agora();
        mexeu = true;
      }
    }
    if (mexeu || chave) store.salvar();
    return mexeu;
  } catch (err) {
    console.error('[missões/quests] registrar:', err);
    return false;
  }
}

// Duelo: 1 rodada não conta, e o mesmo adversário vale no máximo 2 vezes por dia. `vencedores` e `perdedores`: ids.
function aoDuelo({ id, rodadas, vencedores, perdedores }) {
  try {
    if (rodadas < PVP.rodadasMinimas) return;
    const q = estado();
    const dia = relogio.chaveDoDia();
    for (const v of vencedores) {
      const adversarios = perdedores.filter(p => p !== v);
      const par = adversarios.map(p => `${dia}|${v}|${[p].sort().join('+')}`);
      if (par.length && par.every(k => (q.pares[k] ?? 0) >= PVP.mesmoParPorDia)) continue;
      par.forEach(k => { q.pares[k] = (q.pares[k] ?? 0) + 1; });
      registrar(v, 'pvp', { chave: `pvp:${id}:${v}` });
    }
    store.salvar();
  } catch (err) { console.error('[missões/quests] duelo:', err); }
}

// Limpeza: eventos e pares antigos saem do arquivo (os resgates ficam no `pagos`, que é pequeno)
function limpar() {
  const q = estado();
  const corte = relogio.agora() - 14 * 864e5;
  for (const [k, t] of Object.entries(q.eventos)) if (t < corte) delete q.eventos[k];
  const hoje = relogio.chaveDoDia();
  for (const k of Object.keys(q.pares)) if (k.split('|')[0] < hoje) delete q.pares[k];
  // períodos antigos (mais de 60 dias) saem; os pagamentos antigos também
  const velho = relogio.chaveDoDia(relogio.agora() - 60 * 864e5);
  for (const k of Object.keys(q.atrib)) if (k.split('|')[2] < velho) delete q.atrib[k];
  for (const k of Object.keys(q.pagos)) if (q.pagos[k] < relogio.agora() - 60 * 864e5) delete q.pagos[k];
  store.salvar();
}

// ---------------- Resgatar ----------------

function resgatar(userId, tipo) {
  const q = estado();
  const T = TIPOS[tipo];
  const profile = getProfile(userId);
  const pagas = [];
  const bloqueadas = [];
  let xp = 0;
  let moeda = 0;
  for (const a of atribuicoesDe(userId, tipo)) {
    if (!a.rec.concluidaEm || a.rec.resgatadaEm) continue;
    const ref = `quest:${userId}:${tipo}:${a.chave}:${a.slot}`;
    if (q.pagos[ref]) { a.rec.resgatadaEm ??= relogio.agora(); continue; } // já pago: só conserta o estado
    const mat = a.quest.material;
    if (mat && !hasItem(profile, mat.item, mat.qty)) { bloqueadas.push(a); continue; }
    if (mat) addItem(profile, mat.item, -mat.qty);
    q.pagos[ref] = relogio.agora();
    a.rec.resgatadaEm = relogio.agora();
    xp += xpDaMissao(tipo, profile.level);
    moeda += RECOMPENSA[tipo].moeda;
    pagas.push(a);
  }
  let subiu = null;
  if (pagas.length) {
    if (xp) { const up = addXp(profile, xp); if (up.to > up.from) subiu = up.to; }
    profile.money = (profile.money ?? 0) + moeda;
    salvarFichas();
  }
  store.salvar();
  return { pagas, bloqueadas, xp, moeda, subiu, nome: T.nome };
}

// ---------------- Abas do /missoes ----------------

const barra = (atual, alvo, n = 8) => { const c = Math.round((Math.min(atual, alvo) / alvo) * n); return `${'▰'.repeat(c)}${'▱'.repeat(n - c)}`; };
const recibos = new Map(); // userId -> texto do último resgate (aparece uma vez no painel)

function renderAba(tipo) {
  const T = TIPOS[tipo];
  return userId => {
    const lista = atribuicoesDe(userId, tipo);
    const R = RECOMPENSA[tipo];
    const abertas = lista.filter(a => !a.rec.concluidaEm);
    const feitas = lista.filter(a => a.rec.concluidaEm);
    const prontas = feitas.filter(a => !a.rec.resgatadaEm);
    const linha = a => `${a.quest.emoji} **${a.quest.nome}**\n-# ${a.quest.objetivo} · ${barra(a.rec.progresso, a.quest.alvo)} ${a.rec.progresso}/${a.quest.alvo}`;
    const recibo = recibos.get(userId);
    recibos.delete(userId);
    const reset = Math.floor(T.reset() / 1000);
    return {
      titulo: `Missões · ${T.titulo}`,
      blocos: [
        recibo ?? `Cada missão vale **${xpDaMissao(tipo, getProfile(userId).level)} XP** no seu nível e **${fmt(R.moeda)}**. Resgate quando terminar: o que não for resgatado até o reset se perde.`,
        abertas.length ? `### 🎯 Em andamento · ${abertas.length}\n${abertas.map(linha).join('\n')}` : '',
        feitas.length ? `### ✅ Concluídas · ${feitas.length}${prontas.length ? ` (${prontas.length} para resgatar)` : ''}\n${feitas.map(a => `~~${a.quest.emoji} ${a.quest.nome}~~${a.rec.resgatadaEm ? ' · resgatada' : ''}`).join('\n')}` : '',
        lista.length ? `-# Novas missões ${T.quando}: <t:${reset}:R>` : 'Nenhuma missão disponível agora.',
      ],
      linhas: [new ActionRowBuilder().addComponents(hub.botao(`ms:t:${T.aba}:r`, prontas.length ? `🎁 Resgatar (${prontas.length})` : '🎁 Resgatar', ButtonStyle.Success, !prontas.length))],
    };
  };
}

async function acao(tipo, interaction, comando, { mostrar }) {
  if (comando !== 'r') return;
  const r = resgatar(interaction.user.id, tipo);
  const partes = [];
  if (r.pagas.length) partes.push(`🎁 **Resgatado!** ${r.pagas.length} missão(ões): ✨ **${r.xp} XP** e **${fmt(r.moeda)}**.${r.subiu ? `\n⬆️ Você subiu para o **nível ${r.subiu}**!` : ''}`);
  if (r.bloqueadas.length) partes.push(`⚠️ Faltou material para resgatar: ${r.bloqueadas.map(a => `${getItem(a.quest.material.item)?.emoji ?? ''} ${a.quest.material.qty}x ${getItem(a.quest.material.item)?.name ?? a.quest.material.item} (${a.quest.nome})`).join(', ')}. Consiga e resgate de novo.`);
  if (!partes.length) partes.push('Nada para resgatar agora.');
  recibos.set(interaction.user.id, partes.join('\n'));
  return mostrar(TIPOS[tipo].aba);
}

for (const [tipo, T] of Object.entries(TIPOS)) {
  hub.registrarAba(T.aba, { emoji: T.emoji, nome: T.titulo, ordem: T.ordem, render: renderAba(tipo), acao: (i, c, ctx) => acao(tipo, i, c, ctx) });
}

module.exports = { registrar, aoDuelo, resgatar, atribuicoesDe, limpar, TIPOS, barra };

// Os contadores escutam o que o jogo emite
require('./eventos').escutar((userId, metrica, opcoes) => registrar(userId, metrica, opcoes));
