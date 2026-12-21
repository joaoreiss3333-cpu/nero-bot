// Teste da API do Estúdio (src/web/estudio.js) com um servidor de verdade e um Discord de mentira. Rodar: node ferramentas/teste-estudio.js
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.MISSOES_ARQUIVO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-')), 'missoes.json');

const express = require('express');
const estudio = require('../src/web/estudio');

const STAFF = '1', JOGADOR = '2';
const { PermissionFlagsBits } = require('discord.js');
const cliente = { guilds: { cache: new Map([['g', { ownerId: 'x', members: { fetch: async id => ({ permissions: { has: p => id === STAFF && p === PermissionFlagsBits.ManageGuild } }) } }]]) } };

const app = express();
app.use((req, res, next) => { const u = req.headers['x-user']; req.user = u ? { id: u } : null; next(); });
estudio.mount(app, cliente);
const CANAL = '111111111111111111';

let ok = 0;
const teste = async (nome, fn) => { try { await fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n  ${e.stack}`); process.exitCode = 1; } };

const server = app.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}/api/estudio`;
  const chamar = async (metodo, rota, corpo, user = STAFF) => {
    const res = await fetch(base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', ...(user ? { 'x-user': user } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
    return { status: res.status, ...(await res.json()) };
  };

  await teste('sem login = 401; jogador comum = 403 (até em rota que não existe)', async () => {
    assert.equal((await chamar('GET', '/missoes', null, null)).status, 401);
    assert.equal((await chamar('GET', '/missoes', null, JOGADOR)).status, 403);
    assert.equal((await chamar('GET', '/nao-existe', null, JOGADOR)).status, 403);
    assert.equal((await chamar('POST', '/missoes/testar', {}, JOGADOR)).status, 403);
    assert.equal((await chamar('GET', '/nao-existe')).status, 404, 'staff leva 404 só depois da guarda');
  });

  let npc, inimigo;
  await teste('NPC e inimigo: valida, salva e lista', async () => {
    const ruim = await chamar('POST', '/npcs', { dados: { nome: 'Discord X', titulo: 'a' } });
    assert.equal(ruim.status, 422); assert.ok(ruim.erros.length >= 2);
    const bom = await chamar('POST', '/npcs', { dados: { nome: 'Velho Tom', imagemUrl: 'https://exemplo.com/tom.png', titulo: 'Lenhador aposentado', personalidade: 'Rabugento, mas de bom coração com quem ajuda.', jeitoDeFalar: 'Fala devagar e resmunga muito.', oQueSabe: 'Sabe onde fica a floresta e precisa de madeira.', reserva: [{ fala: 'Hum.' }, { fala: 'Preciso de madeira.' }, { fala: 'Vá logo.' }] } });
    assert.equal(bom.status, 200); npc = bom.peca;
    const ini = await chamar('POST', '/inimigos', { dados: { nome: 'Lobo', nivel: 3, papel: 'combate' } });
    assert.equal(ini.status, 200); inimigo = ini.peca;
    assert.equal((await chamar('GET', '/npcs')).npcs.length, 1);
    assert.ok((await chamar('GET', '/opcoes')).itens.length > 5);
  });

  const ID = `m${'a1b2c3'.repeat(4)}`;
  const missao = () => ({
    meta: { nome: 'Teste', descricao: 'Uma missão de teste do Estúdio.', categoria: 'HISTORIA', rank: 'D' },
    inicio: 'a',
    etapas: {
      a: { tipo: 'CONVERSA', local: { modo: 'QUALQUER' }, modo: 'livre', npcs: [{ personaId: npc.id }], falas: 1, proxima: 'b' },
      b: { tipo: 'COMBATE', local: { modo: 'FIXO', channelId: CANAL }, inimigos: [{ id: inimigo.id, copias: 1 }], proxima: 'CONCLUIR' },
    },
    recompensa: { xp: 100, moeda: 50, itens: [] },
  });
  let versao;
  await teste('criar o rascunho, repetir a criação (409) e abrir', async () => {
    const r = await chamar('POST', '/missoes', { rascunho: missao(), idNovo: ID });
    assert.equal(r.status, 200); versao = r.versao;
    assert.equal((await chamar('POST', '/missoes', { rascunho: { ...missao(), inicio: 'b' }, idNovo: ID })).status, 409);
    const a = await chamar('GET', `/missoes/${ID}`);
    assert.equal(a.missao.json.meta.nome, 'Teste');
    assert.equal((await chamar('GET', '/missoes')).missoes[0].status, 'RASCUNHO');
  });

  await teste('autosave condicional: igual, conflito e "manter o meu"', async () => {
    const igual = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: missao(), versao });
    assert.equal(igual.igual, true);
    const m2 = missao(); m2.meta.nome = 'Teste 2';
    const salvo = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m2, versao });
    assert.equal(salvo.status, 200); assert.ok(salvo.versao > versao);
    const m3 = missao(); m3.meta.nome = 'Teste 3';
    const velho = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m3, versao });
    assert.equal(velho.status, 409);
    const forca = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m3, versao, forcar: true });
    assert.equal(forca.status, 200); versao = forca.versao;
  });

  await teste('prévia lista os erros; publicar recusa missão com erro', async () => {
    const ruim = missao(); ruim.etapas.a.npcs = [{ personaId: 'fantasma' }];
    const p = await chamar('POST', '/missoes/previa', { rascunho: ruim });
    assert.ok(p.erros.some(e => e.startsWith('Etapa "a":')));
    const lixo = await chamar('POST', '/missoes/previa', { rascunho: { etapas: { x: 5 }, meta: 3 } });
    assert.equal(lixo.status, 200, 'lixo não derruba o servidor');
    const m = missao(); m.etapas.a.npcs = [{ personaId: 'fantasma' }];
    const salvo = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m, versao });
    versao = salvo.versao;
    const pub = await chamar('POST', `/missoes/${ID}/publicar`, { versao });
    assert.equal(pub.status, 422); assert.ok(pub.erros.length);
  });

  await teste('simulador joga a missão pela API (sem IA)', async () => {
    const m = missao();
    let r = await chamar('POST', '/missoes/testar', { rascunho: m, pedido: { acao: 'iniciar' } });
    assert.equal(r.status, 200); assert.ok(r.acoes.some(a => a.acao === 'abrir'));
    r = await chamar('POST', '/missoes/testar', { rascunho: m, sessao: r.sessao, pedido: { acao: 'abrir', personaId: npc.id } });
    assert.ok(r.eventos.some(e => e.tipo === 'npc' && e.texto.includes('Hum.')), 'reserva 1 na abertura');
    assert.ok(r.acoes.some(a => a.acao === 'vencer'), 'a conversa de 1 troca fechou: agora a luta');
    r = await chamar('POST', '/missoes/testar', { rascunho: m, sessao: r.sessao, pedido: { acao: 'vencer' } });
    assert.ok(r.eventos.some(e => e.tipo === 'fim' && e.ok));
    assert.equal(r.sessao.fim, 'concluida');
    const erro = await chamar('POST', '/missoes/testar', { rascunho: m, sessao: r.sessao, pedido: { acao: 'vencer' } });
    assert.equal(erro.status, 400);
  });

  await teste('publicar, versão imutável, arquivar e peça em uso', async () => {
    const m = missao();
    const salvo = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m, versao });
    versao = salvo.versao;
    const pub = await chamar('POST', `/missoes/${ID}/publicar`, { versao });
    assert.equal(pub.status, 200, JSON.stringify(pub)); assert.equal(pub.versao, 1);
    assert.equal((await chamar('GET', '/missoes')).missoes[0].status, 'PUBLICADA');
    const rem = await chamar('DELETE', `/npcs/${npc.id}`);
    assert.equal(rem.status, 409); assert.ok(rem.error.includes('Teste'));
    const m2 = missao(); m2.meta.nome = 'Teste v2';
    const s2 = await chamar('PUT', `/missoes/${ID}/rascunho`, { rascunho: m2, versao: 0 });
    assert.equal(s2.status, 200);
    const pub2 = await chamar('POST', `/missoes/${ID}/publicar`, { versao: s2.versao });
    assert.equal(pub2.versao, 2);
    const store = require('../src/missions/store');
    assert.equal(store.versao(ID, 1).meta.nome, 'Teste', 'a v1 não muda');
    assert.equal(store.versao(ID, 2).meta.nome, 'Teste v2');
    assert.equal((await chamar('POST', `/missoes/${ID}/arquivar`, { arquivar: true })).status, 200);
    assert.equal(store.publicada(ID), null, 'arquivada não é oferecida');
    assert.equal((await chamar('DELETE', `/npcs/${npc.id}`)).status, 409, 'arquivada continua segurando as peças');
  });

  await teste('"Testar fala" do NPC usa o rascunho sem salvar', async () => {
    const r = await chamar('POST', '/npcs/testar', { dados: { nome: 'Outro', imagemUrl: 'https://exemplo.com/outro.png', titulo: 'Um tipo', personalidade: 'Calmo e pensativo, fala pouco.', jeitoDeFalar: 'Frases curtas e diretas.', oQueSabe: 'Sabe de tudo um pouco.', reserva: [{ fala: 'Certo.' }, { fala: 'Entendo.' }, { fala: 'Siga.' }] }, mensagem: 'Oi' });
    assert.equal(r.status, 200); assert.equal(r.fonte, 'fallback');
    assert.equal((await chamar('GET', '/npcs')).npcs.length, 1, 'não salvou');
  });

  console.log(`\n${ok} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.`);
  server.close();
  process.exit(process.exitCode ?? 0);
});
