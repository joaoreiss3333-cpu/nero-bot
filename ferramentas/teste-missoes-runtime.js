// Teste do runtime das missões com um Discord de mentira e fichas em memória (não toca em data/). Rodar: node ferramentas/teste-missoes-runtime.js
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.MISSOES_ARQUIVO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'missoes-')), 'missoes.json');

// Fichas falsas: substitui o módulo ANTES de qualquer outro carregá-lo (assim nada escreve em data/players.json)
const { newProfile } = require('../src/combat/progression');
const fichas = {};
const getProfile = id => (fichas[id] ??= { ...newProfile(), name: `Jogador ${id.slice(-1)}`, money: 0 });
const fake = { getProfile, allProfiles: () => fichas, save: () => {}, ensureProfile: getProfile };
const alvo = require.resolve('../src/combat/profiles');
require.cache[alvo] = { id: alvo, filename: alvo, loaded: true, exports: fake };

const store = require('../src/missions/store');
const runtime = require('../src/missions/runtime');
const { addItem } = require('../src/combat/items');

const CANAL = '111111111111111111';
const CANAL2 = '222222222222222222';
const U1 = '900000000000000001';
const U2 = '900000000000000002';

// ---- Discord de mentira ----
const enviadas = [];
const cliente = { channels: { fetch: async id => ({ send: async p => { enviadas.push({ canal: id, p }); return { id: 'm' }; } }) } };
const textos = () => enviadas.map(e => JSON.stringify(e.p)).join('\n');
function interacao(user, { canal = CANAL, customId, values } = {}) {
  const log = { respostas: [] };
  return Object.assign(log, {
    user: { id: user }, channelId: canal, customId, values, client: cliente,
    deferUpdate: async () => {}, deferReply: async () => {}, editReply: async p => { log.respostas.push(p); }, update: async p => { log.respostas.push(p); },
    reply: async p => { log.respostas.push(p); }, followUp: async p => { log.respostas.push(p); },
  });
}
const aguarda = async () => { for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 1300)); }; // as mensagens têm pausa de ~1 s

let ok = 0;
const teste = async (nome, fn) => { try { await fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n  ${e.stack}`); process.exitCode = 1; } };

(async () => {
  runtime.iniciar(cliente);

  // Peças e missão
  const velho = store.salvarPeca('persona', { nome: 'Velho Tom', imagemUrl: 'https://exemplo.com/tom.png', titulo: 'Lenhador aposentado', personalidade: 'Rabugento, mas de bom coração com quem ajuda.', jeitoDeFalar: 'Fala devagar e resmunga muito.', oQueSabe: 'Sabe onde fica a floresta e precisa de madeira.', reserva: [{ fala: 'Hum. Você de novo.' }, { fala: 'Preciso de madeira, rapaz.', acao: 'Esfrega as mãos.' }, { fala: 'Vá logo.' }] }, 'staff');
  assert.ok(velho.ok, velho.erros?.join());
  const lobo = store.salvarPeca('inimigo', { nome: 'Lobo Cinzento', nivel: 3, papel: 'combate', golpe: 'Mordida' }, 'staff');
  assert.ok(lobo.ok, lobo.erros?.join());
  const json = {
    meta: { nome: 'A Madeira do Velho', descricao: 'O velho Tom precisa de madeira para o inverno.', categoria: 'HISTORIA', rank: 'D' },
    inicio: 'abertura',
    etapas: {
      abertura: { tipo: 'NARRACAO', titulo: 'Inverno', texto: 'O frio chegou à vila.', proxima: 'conversa' },
      conversa: { tipo: 'CONVERSA', local: { modo: 'FIXO', channelId: CANAL }, modo: 'livre', npcs: [{ personaId: velho.peca.id }], falas: 2, proxima: 'viagem' },
      viagem: { tipo: 'IR_ATE', destinos: [{ local: { modo: 'FIXO', channelId: CANAL2 }, texto: 'Você chegou à floresta.' }], ordem: 'livre', proxima: 'entrega' },
      entrega: { tipo: 'ENTREGA', local: { modo: 'FIXO', channelId: CANAL }, itens: [{ itemId: 'madeira', qtd: 2 }], proxima: 'luta' },
      luta: { tipo: 'COMBATE', local: { modo: 'FIXO', channelId: CANAL }, inimigos: [{ id: lobo.peca.id, copias: 2 }], proxima: 'escolha' },
      escolha: { tipo: 'DECISAO', local: { modo: 'QUALQUER' }, texto: 'E agora?', prazoMin: 3, opcoes: [{ rotulo: 'Ajudar', destino: 'CONCLUIR', consequencia: { xpPct: 50 } }, { rotulo: 'Ir embora', destino: 'CONCLUIR' }] },
    },
    recompensa: { xp: 100, moeda: 50, itens: [{ itemId: 'pocao_cura', qtd: 1 }] },
  };
  const { ITEMS } = require('../src/combat/items');
  json.recompensa.itens = [{ itemId: Object.keys(ITEMS).find(i => ITEMS[i].category === 'consumivel') ?? 'madeira', qtd: 1 }];
  const ID = 'madeira_do_velho';
  const r = store.salvarRascunho(ID, json, { autor: 'staff', criar: true });
  assert.equal(r.status, 200);
  const pub = store.publicar(ID, r.versao, 'staff');
  assert.equal(pub.status, 200, JSON.stringify(pub));
  const itemPremio = json.recompensa.itens[0].itemId;

  await teste('aceitar posta a narração e o primeiro passo com botões', async () => {
    const i = interacao(U1);
    await runtime.aceitar(i, ID);
    await aguarda();
    const t = textos();
    assert.ok(t.includes('O frio chegou'), 'narração');
    assert.ok(t.includes('ms:fal:'), 'botão de falar');
    assert.equal(store.cenasAtivasDe(U1).length, 1);
    assert.ok(runtime.bloqueio(U1, ID), 'já está nela');
  });

  const cena = () => store.cenasAtivasDe(U1)[0];

  await teste('falar com o NPC (sem IA: usa a reserva) e andar a conversa', async () => {
    const fala1 = interacao(U1, { customId: `ms:fal:${cena().id}:${'velho_tom'}` });
    await runtime.handleMissionButton(fala1);
    assert.equal(cena().estado.activeNpc, 'cm_velho_tom');
    assert.ok(textos().includes('Hum. Você de novo.'), 'reserva 1');
    const fala2 = interacao(U1);
    fala2.options = {};
    await runtime.falar(fala2, 'Olá, posso ajudar?');
    await aguarda();
    assert.ok(textos().includes('Preciso de madeira'), 'reserva 2');
    assert.equal(cena().estado.etapa, 'viagem');
    assert.ok(textos().includes('Vá até'), 'passo da viagem');
  });

  await teste('/falar sem conversa aberta é recusado', async () => {
    const i = interacao(U2);
    await runtime.falar(i, 'oi?');
    assert.ok(JSON.stringify(i.respostas[0]).includes('Não há conversa aberta'));
  });

  await teste('escrever no canal certo conta como chegada', async () => {
    await runtime.aoMensagem({ guildId: 'g', author: { id: U1, bot: false }, channelId: CANAL, system: false });
    assert.equal(cena().estado.etapa, 'viagem', 'canal errado não chega');
    await runtime.aoMensagem({ guildId: 'g', author: { id: U1, bot: false }, channelId: CANAL2, system: false });
    await aguarda();
    assert.equal(cena().estado.etapa, 'entrega');
    assert.ok(textos().includes('Você chegou à floresta'));
  });

  await teste('entrega sem o item é recusada; com o item, anda e tira da mochila', async () => {
    const sem = interacao(U1, { customId: `ms:ent:${cena().id}` });
    await runtime.handleMissionButton(sem);
    assert.ok(JSON.stringify(sem.respostas).includes('Faltam na sua mochila'));
    assert.equal(cena().estado.etapa, 'entrega');
    addItem(getProfile(U1), 'madeira', 3);
    const com = interacao(U1, { customId: `ms:ent:${cena().id}` });
    await runtime.handleMissionButton(com);
    await aguarda();
    assert.equal(getProfile(U1).inventory.madeira, 1, 'tirou 2 de 3');
    assert.equal(cena().estado.etapa, 'luta');
    assert.ok(textos().includes('ms:luta:'));
  });

  await teste('a luta monta criaturas pela régua e a vitória anda a missão', async () => {
    const combate = require('../src/missions/combate');
    const etapa = store.versao(ID, 1).etapas.luta;
    const um = combate.criaturasDaEtapa(etapa, 1);
    assert.equal(um.length, 2); assert.equal(um[0].name, 'Lobo Cinzento 1');
    assert.ok(um[0].stats.maxHp >= 8); assert.ok(um[0].custom[um[0].abilities[0]].damage[1] >= 2);
    const quatro = combate.criaturasDaEtapa(etapa, 4);
    assert.ok(quatro[0].stats.maxHp > um[0].stats.maxHp, 'em grupo ficam mais fortes');
    await runtime.aoFimDoCombate(cena().id, null, CANAL); // fugiu: continua na luta
    assert.equal(cena().estado.etapa, 'luta');
    await runtime.aoFimDoCombate(cena().id, 0, CANAL);
    await aguarda();
    assert.equal(cena().estado.etapa, 'escolha');
  });

  await teste('votar conclui e paga UMA vez', async () => {
    const xpAntes = getProfile(U1).xp;
    const v = interacao(U1, { customId: `ms:vot:${cena().id}:0` });
    await runtime.handleMissionButton(v);
    await aguarda();
    assert.equal(store.cenasAtivasDe(U1).length, 0);
    const p = getProfile(U1);
    assert.equal(p.money, 50);
    assert.ok(p.xp > xpAntes || p.level > 1, 'recebeu XP (com +50% da escolha)');
    assert.ok(p.inventory[itemPremio] >= 1, 'recebeu o item');
    assert.ok(textos().includes('Missão concluída'));
    const moedaAntes = p.money;
    await runtime.pagarPendentes(); // simula o boot depois de um reinício
    assert.equal(p.money, moedaAntes, 'não paga de novo');
    assert.ok(runtime.bloqueio(U1, ID).includes('já completou'), 'não é repetível');
  });

  await teste('party: o líder aceita e o grupo todo entra, votação por maioria', async () => {
    const { createParty, addMember, disband } = require('../src/combat/parties');
    const { party } = createParty(U1);
    addMember(party, U2);
    store.zerarHistorico(U1, ID);
    const ace2 = interacao(U2);
    await runtime.aceitar(ace2, ID);
    assert.ok(JSON.stringify(ace2.respostas).includes('Só o líder'), 'membro não aceita');
    await runtime.aceitar(interacao(U1), ID);
    await aguarda();
    const c = store.cenasAtivasDe(U1)[0];
    assert.deepEqual(c.membros.sort(), [U1, U2].sort());
    assert.equal(store.cenasAtivasDe(U2)[0].id, c.id, 'mesma cena');
    // sai da conversa até a decisão direto pelo estado, para testar só o voto
    const R = require('../src/missions/regras');
    const m = store.versao(ID, 1);
    c.estado = R.entrar(m, c.estado, 'escolha', Date.now()).estado;
    store.salvar();
    await runtime.handleMissionButton(interacao(U1, { customId: `ms:vot:${c.id}:0` }));
    assert.equal(store.cena(c.id).status, 'ATIVA', 'falta um voto');
    await runtime.handleMissionButton(interacao(U2, { customId: `ms:vot:${c.id}:0` }));
    await aguarda();
    assert.equal(store.cena(c.id).status, 'CONCLUIDA');
    assert.equal(getProfile(U2).money, 50, 'o outro membro também recebeu');
    disband(party);
  });

  await teste('abandonar encerra a cena de quem está sozinho', async () => {
    store.zerarHistorico(U1, ID);
    await runtime.aceitar(interacao(U1), ID);
    const c = store.cenasAtivasDe(U1)[0];
    const i = interacao(U1);
    await runtime.abandonar(i, c.id);
    assert.equal(store.cena(c.id).status, 'ABANDONADA');
  });

  await teste('o hub lista, mostra detalhes e bloqueia o que não pode', async () => {
    const hub = require('../src/missions/hub');
    const p = hub.painel(U2, 'historia');
    assert.ok(JSON.stringify(p).includes('A Madeira do Velho'));
    const d = hub.painel(U2, 'historia', ID);
    assert.ok(JSON.stringify(d).includes('Aceitar missão'));
    assert.ok(JSON.stringify(hub.painel(U1, 'andamento')).includes('Você não está em nenhuma missão'));
  });

  await teste('peça em uso não pode ser removida; rascunho em conflito é recusado', async () => {
    assert.ok(!store.removerPeca('persona', velho.peca.id).ok);
    const aberto = store.abrirParaEditar(ID);
    const a = store.salvarRascunho(ID, { ...aberto.json, meta: { ...aberto.json.meta, nome: 'Outro nome' } }, { versao: 0, autor: 'a' });
    assert.equal(a.status, 200);
    const b = store.salvarRascunho(ID, { ...aberto.json, meta: { ...aberto.json.meta, nome: 'Nome B' } }, { versao: 0, autor: 'b' });
    assert.equal(b.status, 409, 'versão velha da tela');
    const c = store.salvarRascunho(ID, { ...aberto.json, meta: { ...aberto.json.meta, nome: 'Nome B' } }, { versao: 0, autor: 'b', forcar: true });
    assert.equal(c.status, 200, '"manter o meu"');
  });

  console.log(`\n${ok} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.`);
  process.exit(process.exitCode ?? 0);
})();
