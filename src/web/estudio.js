// API do Estúdio de Missões (o editor da staff no site). TODA rota daqui passa pela guarda: sem login = 401, sem ser da staff = 403
// (até em rota que não existe). O servidor é a única autoridade: a tela só desenha, as regras rodam no mesmo código do bot.
const express = require('express');
const { PermissionFlagsBits } = require('discord.js');
const store = require('../missions/store');
const especial = require('../missions/especial');
const { grimoires } = require('../combat/grimoires');
const { spellsFor } = require('../dungeon/spells');
const { ORDEM, lugaresDoNpc } = require('../missions/lugares');
const { lerMissao, PAPEIS } = require('../missions/validador');
const { passo } = require('../missions/simulador');
const ia = require('../missions/ia');
const T = require('../missions/tipos');
const { ITEMS, CATEGORIES } = require('../combat/items');
const { SQUADS, MAX_AMOUNT } = require('../merits/store');

const CACHE_MS = 60_000; // checar o cargo no Discord a cada requisição já derrubou bots por rate limit
const cache = new Map(); // userId -> { at, ok }

// É da staff? (permissão de gerenciar o servidor, em algum servidor onde o bot está)
async function isStaff(client, userId) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.ok;
  let ok = false;
  for (const guild of client.guilds.cache.values()) {
    try {
      const m = await guild.members.fetch(userId);
      if (guild.ownerId === userId || m.permissions.has(PermissionFlagsBits.ManageGuild)) { ok = true; break; }
    } catch { /* não está neste servidor */ }
  }
  cache.set(userId, { at: Date.now(), ok });
  return ok;
}

const limitesDeIa = new Map(); // userId -> [timestamps]
function podeUsarIa(userId) {
  const agora = Date.now();
  const vezes = (limitesDeIa.get(userId) ?? []).filter(t => agora - t < 10 * 60_000);
  if (vezes.length >= 60) return false;
  limitesDeIa.set(userId, [...vezes, agora]);
  return true;
}

const ok = (res, corpo = {}) => res.json({ ok: true, ...corpo });
const erro = (res, status, mensagem, extra = {}) => res.status(status).json({ ok: false, error: mensagem, ...extra });
const responder = (res, r) => (r.status && r.status >= 400 ? erro(res, r.status, r.erro, { erros: r.erros, avisos: r.avisos, versaoDoServidor: r.versaoDoServidor }) : ok(res, r));

// Canais de texto dos servidores do bot (para a staff escolher "onde se pega" sem copiar ID)
function canaisDoServidor(client) {
  const lista = [];
  for (const guild of client?.guilds.cache.values() ?? []) {
    for (const c of guild.channels?.cache?.values() ?? []) {
      if (!c.isTextBased() || c.isThread() || c.isVoiceBased()) continue;
      lista.push({ id: c.id, nome: c.name, categoria: c.parent?.name ?? '', ordem: c.rawPosition ?? 0 });
    }
  }
  return lista.sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.ordem - b.ordem);
}

function opcoes(client) {
  return {
    canais: canaisDoServidor(client),
    lugares: ORDEM,
    esquadroes: SQUADS.map(s => ({ id: s.id, nome: s.name })),
    categorias: T.CATEGORIAS, ranks: T.RANKS, ranksComEstrelas: T.RANKS_COM_ESTRELAS, maxEstrelas: MAX_AMOUNT, faixas: T.FAIXA_DO_RANK, papeis: PAPEIS, efeitosDoEspecial: especial.opcoes(), tiposDeEtapa: T.TIPOS_DE_ETAPA, limites: T.LIMITES,
    itens: Object.entries(ITEMS).map(([id, i]) => ({ id, nome: i.name, emoji: i.emoji, categoria: CATEGORIES[i.category]?.name ?? i.category })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    personas: store.personas().map(p => ({ id: p.id, nome: p.nome, titulo: p.titulo })),
    inimigos: store.inimigos().map(i => ({ id: i.id, nome: i.nome, nivel: i.nivel, papel: i.papel })),
    grimorios: Object.values(grimoires).filter(g => spellsFor(g.id, 'combate').length).map(g => ({ id: g.id, nome: g.name })),
    iaLigada: ia.algumaIaLigada(),
  };
}

function mount(app, client) {
  const r = express.Router();
  r.use(express.json({ limit: '2mb' }));

  // Guarda: antes de qualquer rota (inclusive as inexistentes)
  r.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!req.user) return erro(res, 401, 'Faça login com o Discord.');
    if (!(await isStaff(client, req.user.id))) return erro(res, 403, 'O Estúdio é só da staff.');
    next();
  });

  r.get('/opcoes', (req, res) => ok(res, opcoes(client)));

  // ---- Missões ----
  r.get('/missoes', (req, res) => ok(res, { missoes: store.missoes() }));

  r.post('/missoes/previa', (req, res) => {
    try {
      const l = lerMissao(req.body?.rascunho, store.catalogo());
      ok(res, { erros: l.erros, avisos: l.avisos });
    } catch (err) {
      console.error('[estudio] prévia:', err);
      ok(res, { erros: ['Não consegui ler a missão (algum campo está num formato inesperado).'], avisos: [] });
    }
  });

  r.post('/missoes/testar', async (req, res) => {
    const { rascunho, sessao, pedido } = req.body ?? {};
    const l = lerMissao(rascunho, store.catalogo());
    if (!l.ok) return erro(res, 422, 'Conserte os erros da missão antes de testar.', { erros: l.erros });
    const semIa = req.body?.semIa !== false || !ia.algumaIaLigada() || !podeUsarIa(req.user.id);
    try {
      const out = await passo(l.missao, sessao, pedido, { semIa, quem: req.user.id });
      if (out.erro) return erro(res, 400, out.erro);
      ok(res, { ...out, semIa });
    } catch (err) {
      console.error('[estudio] simulador:', err);
      erro(res, 500, 'O simulador falhou.');
    }
  });

  r.post('/missoes', (req, res) => {
    const id = String(req.body?.idNovo ?? '');
    const out = store.salvarRascunho(id, req.body?.rascunho, { autor: req.user.id, criar: true });
    responder(res, out);
  });

  r.get('/missoes/:id', (req, res) => {
    const m = store.abrirParaEditar(req.params.id);
    if (!m) return erro(res, 404, 'Missão não encontrada.');
    ok(res, { missao: m });
  });

  r.put('/missoes/:id/rascunho', (req, res) => {
    responder(res, store.salvarRascunho(req.params.id, req.body?.rascunho, { versao: Number(req.body?.versao) || 0, forcar: req.body?.forcar === true, autor: req.user.id }));
  });

  r.delete('/missoes/:id/rascunho', (req, res) => responder(res, store.descartarRascunho(req.params.id, Number(req.query.versao) || 0)));
  r.post('/missoes/:id/publicar', (req, res) => responder(res, store.publicar(req.params.id, Number(req.body?.versao) || 0, req.user.id)));
  r.post('/missoes/:id/arquivar', (req, res) => responder(res, store.arquivar(req.params.id, req.body?.arquivar !== false)));

  // ---- NPCs e inimigos ----
  for (const [rota, tipo, lista] of [['npcs', 'persona', () => store.personas()], ['inimigos', 'inimigo', () => store.inimigos()]]) {
    r.get(`/${rota}`, (req, res) => {
      const canais = tipo === 'persona' ? canaisDoServidor(client) : [];
      ok(res, { [rota]: lista().map(p => ({ ...p, usos: store.usosDaPeca(tipo, p.id), ...(tipo === 'persona' ? { locais: lugaresDoNpc(p, store.locaisDaPersona(p.id), canais) } : {}) })) });
    });
    r.post(`/${rota}`, (req, res) => {
      const out = store.salvarPeca(tipo, req.body?.dados ?? {}, req.user.id);
      return out.ok ? ok(res, { peca: out.peca }) : erro(res, 422, 'Confira os campos.', { erros: out.erros });
    });
    r.delete(`/${rota}/:id`, (req, res) => {
      const out = store.removerPeca(tipo, req.params.id);
      return out.ok ? ok(res) : erro(res, 409, out.erro);
    });
  }

  // "Testar fala": o NPC responde com os campos do RASCUNHO (sem salvar). 12 testes a cada 10 minutos por pessoa.
  const testesDeFala = new Map();
  r.post('/npcs/testar', async (req, res) => {
    const agora = Date.now();
    const vezes = (testesDeFala.get(req.user.id) ?? []).filter(t => agora - t < 10 * 60_000);
    if (vezes.length >= 12) return erro(res, 429, 'Muitos testes seguidos: espere um pouco.');
    testesDeFala.set(req.user.id, [...vezes, agora]);
    const { lerPersona } = require('../missions/validador');
    const p = req.body?.dados;
    const lido = lerPersona(p);
    if (!lido.ok) return erro(res, 422, 'Conserte os campos antes de testar.', { erros: lido.erros });
    const fala = await ia.falaDaPersona({ ...p, id: 'teste' }, String(req.body?.mensagem ?? 'Olá!').slice(0, 500), { direcao: 'Esta é uma conversa de teste da staff. Responda normalmente.', fallbackIndex: Math.floor(Math.random() * p.reserva.length), semIa: !ia.algumaIaLigada() });
    ok(res, { texto: fala.texto, fonte: fala.fonte });
  });

  // 404 só depois da guarda
  r.all('/*', (req, res) => erro(res, 404, 'Rota inexistente.'));
  app.use('/api/estudio', r);
}

module.exports = { mount, isStaff };
