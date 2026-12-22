// Tudo do Estúdio de Missões fica em data/missoes.json (fora do Git, como as fichas): NPCs, inimigos, missões (rascunho e
// versões publicadas) e as cenas em andamento. Grava num arquivo temporário e renomeia, para uma queda no meio não corromper.
//
// missoes[id]  = { id, nome, categoria, status: RASCUNHO|PUBLICADA|ARQUIVADA, publishedVersion, createdBy, createdAt, updatedAt, draft, draftUpdatedAt, draftBy }
// versoes['id@n'] = { json, createdBy, createdAt }   IMUTÁVEL: a cena grava a versão com que começou e termina nela
// cenas[id]    = { id, missaoId, versao, estado, membros[], status: ATIVA|CONCLUIDA|FALHOU|ABANDONADA, canal, pagos{uid:bool}, criadoEm, fimEm }
// historico['uid|missaoId'] = { concluidas, ultimaEm }   (missão repetível e cooldown)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { lerMissao, lerPersona, lerInimigo } = require('./validador');
const { lerEstado, RANKS, ID_DE_MISSAO, ID_DE_PECA } = require('./tipos');

const FILE = process.env.MISSOES_ARQUIVO || path.join(__dirname, '..', '..', 'data', 'missoes.json'); // a variável existe só para os testes

const vazio = () => ({ personas: {}, inimigos: {}, missoes: {}, versoes: {}, cenas: {}, historico: {}, extras: {} });
let db = vazio();
try {
  db = { ...vazio(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch (err) {
  if (err.code !== 'ENOENT') console.error('Não foi possível ler as missões:', err.message);
}

function salvar() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

const agora = () => Date.now();
const novoId = () => crypto.randomBytes(4).toString('hex'); // 8 letras/números: cabe no customId dos botões

// ---------------- Catálogo para o validador ----------------

function catalogo() {
  const { getItem } = require('../combat/items');
  return {
    persona: id => Boolean(db.personas[id]),
    item: id => getItem(id) ?? null,
    inimigo: id => Boolean(db.inimigos[id]),
  };
}

// ---------------- NPCs e inimigos ----------------

const lista = obj => Object.values(obj).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
const personas = () => lista(db.personas);
const persona = id => db.personas[id] ?? null;
const inimigos = () => lista(db.inimigos).sort((a, b) => Number(b.nivel) - Number(a.nivel)); // maior nível primeiro; empate em ordem alfabética
const inimigo = id => db.inimigos[id] ?? null;

// Quem usa a peça (rascunho, versão publicada ou arquivada): remover/trocar uma peça usada é recusado
function usosDaPeca(tipo, id) {
  const nomes = new Set();
  const olhar = (missaoId, json) => {
    for (const e of Object.values(json?.etapas ?? {})) {
      const achou = tipo === 'persona'
        ? (e.npcs ?? []).some(n => n.personaId === id) || e.npc?.personaId === id || (json?.meta?.origem?.tipo === 'NPC' && json.meta.origem.npcId === id)
        : (e.inimigos ?? []).some(g => g.id === id);
      if (achou) nomes.add(db.missoes[missaoId]?.nome ?? missaoId);
    }
  };
  for (const m of Object.values(db.missoes)) olhar(m.id, m.draft);
  for (const [k, v] of Object.entries(db.versoes)) olhar(k.split('@')[0], v.json);
  return [...nomes];
}

// Canais onde o NPC aparece (onde oferece a missão e onde ficam as etapas dele), no rascunho e na versão publicada de agora
function locaisDaPersona(id) {
  const canais = new Set();
  for (const m of Object.values(db.missoes)) {
    for (const json of [m.draft, db.versoes[`${m.id}@${m.publishedVersion}`]?.json]) {
      const origem = json?.meta?.origem;
      if (origem?.tipo === 'NPC' && origem.npcId === id && origem.canalId) canais.add(origem.canalId);
      for (const e of Object.values(json?.etapas ?? {})) {
        const aparece = (e.npcs ?? []).some(n => n.personaId === id) || e.npc?.personaId === id;
        if (aparece && e.local?.modo === 'FIXO' && e.local.channelId) canais.add(e.local.channelId);
      }
    }
  }
  return [...canais];
}

function salvarPeca(tipo, bruto, autor) {
  const colecao = tipo === 'persona' ? db.personas : db.inimigos;
  const ler = tipo === 'persona' ? lerPersona : lerInimigo;
  const r = ler(bruto);
  if (!r.ok) return { ok: false, erros: r.erros };
  let id = String(bruto.id ?? '').trim();
  if (!id) {
    id = String(bruto.nome).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28) || 'peca';
    while (colecao[id]) id = `${id.slice(0, 22)}_${novoId().slice(0, 4)}`;
  }
  if (!ID_DE_PECA.test(id)) return { ok: false, erros: ['O id deve ter só letras minúsculas, números e _ (2 a 32).'] };
  const antigo = colecao[id];
  colecao[id] = { ...(antigo ?? {}), ...bruto, id, criadoPor: antigo?.criadoPor ?? autor, criadoEm: antigo?.criadoEm ?? agora(), atualizadoEm: agora() };
  salvar();
  return { ok: true, peca: colecao[id] };
}

function removerPeca(tipo, id) {
  const colecao = tipo === 'persona' ? db.personas : db.inimigos;
  if (!colecao[id]) return { ok: false, erro: 'Não existe.' };
  const usos = usosDaPeca(tipo, id);
  if (usos.length) return { ok: false, erro: `Está em uso em: ${usos.join(', ')}. Tire de lá antes.` };
  delete colecao[id];
  salvar();
  return { ok: true };
}

// ---------------- Missões ----------------

// rank: o da versão publicada (o que os jogadores veem) ou, sem ela, o do rascunho; rankRascunho: só se o rascunho mudou o rank
function resumo(m) {
  const publicado = m.publishedVersion ? db.versoes[`${m.id}@${m.publishedVersion}`]?.json?.meta?.rank ?? null : null;
  const doRascunho = m.draft?.meta?.rank ?? null;
  return {
    id: m.id, nome: m.nome, categoria: m.categoria, status: m.status, publishedVersion: m.publishedVersion ?? null,
    rank: publicado ?? doRascunho, rankRascunho: publicado && doRascunho && doRascunho !== publicado ? doRascunho : null,
    temRascunho: Boolean(m.draft), draftUpdatedAt: m.draftUpdatedAt ?? null, updatedAt: m.updatedAt,
  };
}
// Do maior rank (S) para o menor (D); no mesmo rank, a mexida por último primeiro. Sem rank fica no fim.
const missoes = () => Object.values(db.missoes).map(resumo)
  .sort((a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank) || b.updatedAt - a.updatedAt);
const missao = id => db.missoes[id] ?? null;

// Rascunho aberto no editor: o rascunho salvo, ou a versão publicada como ponto de partida
function abrirParaEditar(id) {
  const m = db.missoes[id];
  if (!m) return null;
  const json = m.draft ?? db.versoes[`${id}@${m.publishedVersion}`]?.json ?? null;
  return { ...resumo(m), json, versaoDoRascunho: m.draftUpdatedAt ?? 0 };
}

// Autosave condicional: só grava se o rascunho do servidor ainda é o que a tela viu (draftUpdatedAt).
// `forcar` grava por cima (botão "Manter o meu"). Mesmo JSON já salvo = igual:true, sem conflito.
function salvarRascunho(id, json, { versao = 0, forcar = false, autor, criar = false } = {}) {
  if (!ID_DE_MISSAO.test(id)) return { status: 400, erro: 'Id de missão inválido.' };
  let m = db.missoes[id];
  if (!m) {
    if (!criar) return { status: 404, erro: 'Missão não encontrada.' };
    m = db.missoes[id] = { id, nome: 'Nova missão', categoria: 'HISTORIA', status: 'RASCUNHO', publishedVersion: null, createdBy: autor, createdAt: agora(), updatedAt: agora(), draft: null, draftUpdatedAt: 0 };
  } else if (criar && m.draft && JSON.stringify(m.draft) !== JSON.stringify(json)) {
    return { status: 409, erro: 'Essa missão já existe.' }; // repetir a criação cai aqui
  }
  if (!forcar && m.draftUpdatedAt && versao !== m.draftUpdatedAt && JSON.stringify(m.draft) !== JSON.stringify(json)) {
    return { status: 409, erro: 'O rascunho mudou em outro lugar.', versaoDoServidor: m.draftUpdatedAt };
  }
  if (JSON.stringify(m.draft) === JSON.stringify(json)) return { status: 200, igual: true, versao: m.draftUpdatedAt };
  m.draft = json;
  m.draftUpdatedAt = Math.max(agora(), (m.draftUpdatedAt ?? 0) + 1);
  m.draftBy = autor;
  m.updatedAt = agora();
  if (json?.meta?.nome) m.nome = String(json.meta.nome).slice(0, 80);
  if (json?.meta?.categoria) m.categoria = json.meta.categoria;
  salvar();
  return { status: 200, versao: m.draftUpdatedAt };
}

function descartarRascunho(id, versao) {
  const m = db.missoes[id];
  if (!m) return { status: 404, erro: 'Missão não encontrada.' };
  if (versao && m.draftUpdatedAt && versao !== m.draftUpdatedAt) return { status: 409, erro: 'O rascunho mudou em outro lugar.' };
  if (m.publishedVersion === null) { delete db.missoes[id]; } else { m.draft = null; m.draftUpdatedAt = 0; m.updatedAt = agora(); }
  salvar();
  return { status: 200 };
}

// Publicar: valida de verdade, cria a versão n+1 (imutável) e limpa o rascunho. Condicional em `versao` do rascunho.
function publicar(id, versao, autor) {
  const m = db.missoes[id];
  if (!m) return { status: 404, erro: 'Missão não encontrada.' };
  if (!m.draft) return { status: 400, erro: 'Não há rascunho para publicar.' };
  if (versao !== m.draftUpdatedAt) return { status: 409, erro: 'O rascunho mudou em outro lugar. Abra o salvo.' };
  const l = lerMissao(m.draft, catalogo());
  if (!l.ok) return { status: 422, erro: 'A missão tem erros.', erros: l.erros, avisos: l.avisos };
  const n = (m.publishedVersion ?? 0) + 1;
  db.versoes[`${id}@${n}`] = { json: structuredClone(l.missao), createdBy: autor, createdAt: agora() };
  m.publishedVersion = n;
  m.status = 'PUBLICADA';
  m.nome = l.missao.meta.nome;
  m.categoria = l.missao.meta.categoria;
  m.draft = null;
  m.draftUpdatedAt = 0;
  m.updatedAt = agora();
  salvar();
  return { status: 200, versao: n, avisos: l.avisos };
}

// Arquivar tira da oferta, mas quem já joga termina; a arquivada continua segurando as peças que usa
function arquivar(id, arquivarAgora = true) {
  const m = db.missoes[id];
  if (!m) return { status: 404, erro: 'Missão não encontrada.' };
  if (arquivarAgora) m.status = 'ARQUIVADA';
  else if (m.publishedVersion === null) return { status: 400, erro: 'Esta missão nunca foi publicada.' };
  else m.status = 'PUBLICADA';
  m.updatedAt = agora();
  salvar();
  return { status: 200 };
}

const versao = (id, n) => db.versoes[`${id}@${n}`]?.json ?? null;
// A missão publicada na versão mais nova (para oferecer). null se não está à venda.
function publicada(id) {
  const m = db.missoes[id];
  if (!m || m.status !== 'PUBLICADA' || m.publishedVersion === null) return null;
  return { id, versao: m.publishedVersion, json: versao(id, m.publishedVersion) };
}
const publicadas = () => Object.keys(db.missoes).map(publicada).filter(Boolean);

// ---------------- Cenas ----------------

// esquadrao: o de quem aceitou (id ou null); é ele que recebe as estrelas da missão
function criarCena({ missaoId, versao: v, estado, membros, canal, esquadrao = null }) {
  let id = novoId();
  while (db.cenas[id]) id = novoId();
  db.cenas[id] = { id, missaoId, versao: v, estado, membros: [...membros], status: 'ATIVA', canal, esquadrao, pagos: {}, criadoEm: agora(), fimEm: null };
  salvar();
  return db.cenas[id];
}

// A cena lida fica sempre pelo estado "limpo" (lerEstado): campo que falta vira vazio, campo desconhecido some
function cena(id) {
  const c = db.cenas[id];
  if (c) c.estado = lerEstado(c.estado);
  return c ?? null;
}
const cenasAtivasDe = userId => Object.values(db.cenas).filter(c => c.status === 'ATIVA' && c.membros.includes(userId)).map(c => cena(c.id));
const cenaAtivaDaMissao = (userId, missaoId) => cenasAtivasDe(userId).find(c => c.missaoId === missaoId) ?? null;
const todasAsCenas = () => Object.values(db.cenas);

function historicoDe(userId, missaoId) {
  return db.historico[`${userId}|${missaoId}`] ?? { concluidas: 0, ultimaEm: 0 };
}
function marcarConcluida(userId, missaoId) {
  const h = historicoDe(userId, missaoId);
  db.historico[`${userId}|${missaoId}`] = { concluidas: h.concluidas + 1, ultimaEm: agora() };
}

function zerarHistorico(userId, missaoId) {
  delete db.historico[`${userId}|${missaoId}`];
  salvar();
}

// Zera o histórico de várias de uma vez: de um jogador e/ou de uma missão (sem filtro, de todos). Devolve quantos apagou.
function zerarHistoricos(userId, missaoId) {
  let n = 0;
  for (const chave of Object.keys(db.historico)) {
    const [u, m] = chave.split('|');
    if ((userId && u !== userId) || (missaoId && m !== missaoId)) continue;
    delete db.historico[chave];
    n++;
  }
  if (n) salvar();
  return n;
}

// Dados soltos de outros modelos (diárias, side quests...) moram em `extras` com a própria chave
const extras = () => db.extras;

// Limpeza: cenas terminadas há mais de 30 dias saem do arquivo (o histórico fica)
function limpar() {
  const corte = agora() - 30 * 864e5;
  let n = 0;
  for (const [id, c] of Object.entries(db.cenas)) {
    if (c.status !== 'ATIVA' && c.fimEm && c.fimEm < corte && Object.values(c.pagos ?? {}).every(Boolean)) { delete db.cenas[id]; n++; }
  }
  if (n) salvar();
  return n;
}

module.exports = {
  salvar, catalogo, personas, persona, inimigos, inimigo, salvarPeca, removerPeca, usosDaPeca, locaisDaPersona,
  missoes, missao, abrirParaEditar, salvarRascunho, descartarRascunho, publicar, arquivar, versao, publicada, publicadas,
  criarCena, cena, cenasAtivasDe, cenaAtivaDaMissao, todasAsCenas, historicoDe, marcarConcluida, zerarHistorico, zerarHistoricos, extras, limpar, novoId,
};
