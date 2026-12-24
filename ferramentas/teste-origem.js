// Teste de "onde se pega" a missão (NPC num canal, mural do esquadrão). Rodar: node ferramentas/teste-origem.js
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'origem-'));
process.env.MISSOES_ARQUIVO = path.join(tmp, 'missoes.json');
process.env.MERITOS_FILE = path.join(tmp, 'meritos.json');

const { newProfile } = require('../src/combat/progression');
const fichas = {};
const getProfile = id => (fichas[id] ??= { ...newProfile(), name: `J${id.slice(-1)}`, money: 0 });
const alvo = require.resolve('../src/combat/profiles');
require.cache[alvo] = { id: alvo, filename: alvo, loaded: true, exports: { getProfile, allProfiles: () => fichas, save: () => {}, ensureProfile: getProfile } };

const store = require('../src/missions/store');
const meritos = require('../src/merits/store');
const Origem = require('../src/missions/origem');
const procurar = require('../src/missions/procurar');
const hub = require('../src/missions/hub');
const runtime = require('../src/missions/runtime');
const { lerMissao } = require('../src/missions/validador');

const VILA = '111111111111111111';
const CT_TOUROS = '222222222222222222';
const CT_ROSA = '333333333333333333';
const U1 = '900000000000000001'; // touros negros
const U2 = '900000000000000002'; // sem esquadrão
const U3 = '900000000000000003'; // rosa azul
meritos.setSquadRoles('touros_negros', { roleId: 'r_touros' });
meritos.setSquadRoles('rosa_azul', { roleId: 'r_rosa' });
const membro = roles => ({ roles: { cache: { has: id => roles.includes(id) } } });

const cenas = [];
const interacao = (user, canal, roles, extra = {}) => {
  const log = { respostas: [] };
  return Object.assign(log, {
    user: { id: user }, channelId: canal, member: membro(roles), ...extra,
    reply: async p => { log.respostas.push(p); }, update: async p => { log.respostas.push(p); }, deferReply: async () => {}, editReply: async p => { log.respostas.push(p); },
  });
};
const texto = i => JSON.stringify(i.respostas);

let ok = 0;
const teste = async (nome, fn) => { try { await fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n  ${e.stack}`); process.exitCode = 1; } };

const missao = (nome, origem, extra = {}) => ({
  meta: { nome, descricao: 'Uma missão para testar o lugar onde se pega.', categoria: 'HISTORIA', rank: 'D', ...(origem ? { origem } : {}), ...extra },
  inicio: 'a', etapas: { a: { tipo: 'NARRACAO', titulo: 'Começo', texto: 'Tudo começa aqui.', proxima: 'CONCLUIR' } },
  recompensa: { xp: 30, moeda: 20 },
});
function publica(id, json) {
  const r = store.salvarRascunho(id, json, { autor: 'staff', criar: true });
  assert.equal(r.status, 200, JSON.stringify(r));
  const p = store.publicar(id, r.versao, 'staff');
  assert.equal(p.status, 200, JSON.stringify(p));
}

(async () => {
  const padre = store.salvarPeca('persona', { nome: 'Padre Lúcio', imagemUrl: 'https://exemplo.com/lucio.png', titulo: 'Padre do vilarejo Hage', personalidade: 'Calmo e preocupado com a plantação da vila.', jeitoDeFalar: 'Fala mansa e pausada.', oQueSabe: 'Sabe que bandidos estragam a plantação.', reserva: [{ fala: 'Que a luz te guie.' }, { fala: 'Precisamos de ajuda.' }, { fala: 'Obrigado, filho.' }] }, 'staff');
  assert.ok(padre.ok, padre.erros?.join());

  await teste('o validador confere o NPC, o canal e o esquadrão', () => {
    const cat = store.catalogo();
    const erros = o => lerMissao(missao('Teste de origem', o), cat).erros.join(' | ');
    assert.equal(erros({ tipo: 'NPC', canalId: VILA, npcId: padre.peca.id }), '');
    assert.equal(erros({ tipo: 'MURAL' }), '');
    assert.equal(erros({ tipo: 'MURAL', esquadrao: 'touros_negros' }), '');
    assert.equal(erros({ tipo: 'LIVRE' }), '');
    assert.match(erros({ tipo: 'NPC', canalId: '', npcId: padre.peca.id }), /canal/);
    assert.match(erros({ tipo: 'NPC', canalId: VILA, npcId: 'fantasma' }), /NPC/);
    assert.match(erros({ tipo: 'MURAL', esquadrao: 'nao_existe' }), /esquadrão/);
    assert.match(erros({ tipo: 'OUTRA' }), /origem/);
  });

  publica('livre', missao('Missão livre', null));
  publica('do_padre', missao('Bandidos na plantação', { tipo: 'NPC', canalId: VILA, npcId: padre.peca.id }, { oferta: 'Bandidos pisam a minha plantação, ajude-me!' }));
  publica('mural_geral', missao('Patrulha do CT', { tipo: 'MURAL' }));
  publica('mural_touros', missao('Caça dos Touros', { tipo: 'MURAL', esquadrao: 'touros_negros' }));

  await teste('o painel /missoes só lista as livres', () => {
    const json = JSON.stringify(hub.painel(U1, 'historia'));
    assert.ok(json.includes('Missão livre'));
    assert.ok(!json.includes('Bandidos') && !json.includes('Patrulha') && !json.includes('Caça dos Touros'));
  });

  await teste('/procurar no vilarejo mostra a missão do padre para qualquer um (com ou sem esquadrão)', async () => {
    for (const [u, roles] of [[U1, ['r_touros']], [U2, []]]) {
      const i = interacao(u, VILA, roles);
      await procurar.abrir(i);
      const t = texto(i);
      assert.ok(t.includes('Padre Lúcio') && t.includes('Bandidos na plantação'), 'padre');
      assert.ok(!t.includes('Patrulha'), 'sem mural no vilarejo');
    }
  });

  await teste('a oferta do NPC aparece no detalhe; o botão Aceitar leva o id da missão', async () => {
    const i = interacao(U2, VILA, [], { values: ['do_padre'] });
    await procurar.acao(i, 'ver');
    const t = texto(i);
    assert.ok(t.includes('Bandidos pisam a minha plantação') && t.includes('ms:ace:do_padre'));
  });

  await teste('canal sem nada: avisa que não há missões', async () => {
    const i = interacao(U1, '999999999999999999', ['r_touros']);
    await procurar.abrir(i);
    assert.ok(texto(i).includes('Não há missões'));
  });

  await teste('aceitar a missão do padre só vale no canal dele', async () => {
    const errado = interacao(U2, '999999999999999999', []);
    await runtime.aceitar(errado, 'do_padre');
    assert.ok(texto(errado).includes('se pega com o NPC'), texto(errado));
    assert.equal(store.cenasAtivasDe(U2).length, 0);
  });

  const extras = store.extras();
  extras.murais = { touros_negros: CT_TOUROS, rosa_azul: CT_ROSA };

  await teste('mural: só o integrante do esquadrão vê as missões do CT dele', async () => {
    const touros = interacao(U1, CT_TOUROS, ['r_touros']);
    await procurar.abrir(touros);
    const t = texto(touros);
    assert.ok(t.includes('Patrulha do CT') && t.includes('Caça dos Touros'), t);
    const rosa = interacao(U3, CT_ROSA, ['r_rosa']);
    await procurar.abrir(rosa);
    assert.ok(texto(rosa).includes('Patrulha do CT') && !texto(rosa).includes('Caça dos Touros'), 'a dos Touros não aparece no mural da Rosa');
    const intruso = interacao(U2, CT_TOUROS, []);
    await procurar.abrir(intruso);
    assert.ok(!texto(intruso).includes('Patrulha') && texto(intruso).includes('só os integrantes'), texto(intruso));
  });

  await teste('mural: não dá para aceitar de fora do esquadrão nem no mural errado', async () => {
    const intruso = interacao(U2, CT_TOUROS, []);
    await runtime.aceitar(intruso, 'mural_geral');
    assert.ok(texto(intruso).includes('integrantes de um esquadrão'));
    const rosaNoMuralDosTouros = interacao(U3, CT_TOUROS, ['r_rosa']);
    await runtime.aceitar(rosaNoMuralDosTouros, 'mural_geral');
    assert.ok(texto(rosaNoMuralDosTouros).includes('mural do CT do seu esquadrão'), texto(rosaNoMuralDosTouros));
    const rosaNaDosTouros = interacao(U3, CT_ROSA, ['r_rosa']);
    await runtime.aceitar(rosaNaDosTouros, 'mural_touros');
    assert.ok(texto(rosaNaDosTouros).includes('outro esquadrão'));
  });

  await teste('mural: o integrante aceita e a missão é só dele (não esgota para os outros)', async () => {
    runtime.iniciar({ channels: { fetch: async () => ({ send: async () => ({ id: 'm' }) }) } });
    const a = interacao(U1, CT_TOUROS, ['r_touros'], { guild: { members: { fetch: async () => null } } });
    await runtime.aceitar(a, 'mural_geral');
    assert.ok(texto(a).includes('Missão aceita'), texto(a));
    await new Promise(r => setTimeout(r, 2500)); // a missão de teste é uma narração só: conclui logo depois de aceitar
    assert.ok(store.historicoDe(U1, 'mural_geral').concluidas, 'quem fez, concluiu');
    assert.ok(runtime.bloqueio(U1, 'mural_geral'), 'quem concluiu não repete (a missão não é repetível)');
    assert.equal(runtime.bloqueio(U3, 'mural_geral'), null, 'outro integrante ainda pode pegar: não esgota para ele');
  });

  await teste('o rank de Cavaleiro Mágico limita as missões do mural', async () => {
    const meritos = require('../src/merits/store'), ranks = require('../src/merits/ranks');
    const pode = r => !Origem.bloqueioDePatente('patente', r);
    assert.deepEqual(['D', 'C', 'B', 'A', 'S'].map(pode), [true, true, false, false, false], 'Júnior: D e C');
    assert.match(Origem.bloqueioDePatente('patente', 'A'), /precisa ser Sênior \(você é Júnior 5ª Classe\)/);
    meritos.recordPersonal({ user: 'patente', amount: 40, reason: 'teste' }, 'staff');
    assert.deepEqual(['C', 'B', 'A'].map(pode), [true, true, false], 'Intermediário: até B');
    meritos.recordPersonal({ user: 'patente', amount: 460, reason: 'teste' }, 'staff');
    assert.equal(ranks.rankOf('patente').name, 'Sênior 1ª Classe', '500 estrelas sem nomeação não viram Grão');
    assert.ok(pode('A') && !pode('S'));
    meritos.setTitle('patente', 'grao');
    assert.ok(pode('S') && ranks.rankOf('patente') === ranks.GRAO);
    meritos.setTitle('patente', 'rei_mago'); meritos.setTitle('outro', 'rei_mago');
    assert.equal(ranks.rankOf('patente'), ranks.GRAO, 'só um Rei Mago: o antigo volta a ser Grão');
    assert.equal(ranks.rankOf('outro'), ranks.REI_MAGO);
  });

  console.log(`\n${ok} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.`);
  process.exit(process.exitCode ?? 0);
})();
