// Teste das missões diárias e semanais (quests.js) com relógio controlado e fichas em memória. Rodar: node ferramentas/teste-quests.js
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.MISSOES_ARQUIVO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'quests-')), 'missoes.json');

const { newProfile } = require('../src/combat/progression');
const fichas = {};
const getProfile = id => (fichas[id] ??= { ...newProfile(), name: `J${id}`, money: 0 });
const alvo = require.resolve('../src/combat/profiles');
require.cache[alvo] = { id: alvo, filename: alvo, loaded: true, exports: { getProfile, allProfiles: () => fichas, save: () => {} } };

const relogio = require('../src/missions/relogio');
const quests = require('../src/missions/quests');
const eventos = require('../src/missions/eventos');
const hub = require('../src/missions/hub');
const { addItem } = require('../src/combat/items');
const { DIARIAS, SEMANAIS, RECOMPENSA, xpDaMissao } = require('../src/missions/quests-config');

let agora = Date.UTC(2026, 11, 21, 15, 0, 0); // segunda, 12h em São Paulo
relogio.definirRelogio(() => agora);

let ok = 0;
const teste = (nome, fn) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n  ${e.stack}`); process.exitCode = 1; } };
const U = '1';

teste('o catálogo é coerente (ids únicos, alvos, métricas)', () => {
  for (const lista of [DIARIAS, SEMANAIS]) {
    assert.equal(new Set(lista.map(m => m.id)).size, lista.length, 'ids repetidos');
    for (const m of lista) { assert.ok(m.alvo >= 1 && m.metricas.length, m.id); if (m.distinct) assert.ok(m.alvo <= m.metricas.length, `${m.id}: alvo maior que as métricas`); }
  }
});

teste('relógio: dia, semana (domingo) e reset', () => {
  assert.equal(relogio.chaveDoDia(), '2026-12-21');
  assert.equal(relogio.chaveDaSemana(), '2026-12-20');
  assert.equal(new Date(relogio.proximaMeiaNoite()).toISOString(), '2026-12-22T03:00:00.000Z');
  assert.equal(new Date(relogio.proximoDomingo()).toISOString(), '2026-12-27T03:00:00.000Z');
  // 23h59 e 00h01 caem em dias diferentes, no fuso do servidor (não do computador)
  assert.equal(relogio.chaveDoDia(Date.UTC(2026, 11, 22, 2, 59)), '2026-12-21');
  assert.equal(relogio.chaveDoDia(Date.UTC(2026, 11, 22, 3, 1)), '2026-12-22');
});

teste('sorteia 3 diferentes, grava e não sorteia de novo', () => {
  const a = quests.atribuicoesDe(U, 'diaria');
  assert.equal(a.length, 3); assert.equal(new Set(a.map(x => x.quest.id)).size, 3);
  assert.deepEqual(quests.atribuicoesDe(U, 'diaria').map(x => x.quest.id), a.map(x => x.quest.id), 'sem reroll');
  assert.equal(quests.atribuicoesDe(U, 'semanal').length, 3);
});

// Dá a um jogador exatamente as missões que queremos (troca o que foi sorteado)
function forcar(userId, tipo, ids) {
  const lista = quests.atribuicoesDe(userId, tipo);
  lista.forEach((a, i) => { a.rec.quest = ids[i]; a.rec.progresso = 0; a.rec.vistas = []; a.rec.concluidaEm = null; a.rec.resgatadaEm = null; });
}

teste('o evento conta uma vez só (chave) e fecha a missão no alvo', () => {
  forcar(U, 'diaria', ['d_coletar', 'd_variado', 'd_comer']);
  for (let i = 0; i < 4; i++) eventos.registrar(U, 'coletar', { chave: `c${i}` });
  eventos.registrar(U, 'coletar', { chave: 'c0' }); // repetido
  const col = quests.atribuicoesDe(U, 'diaria').find(a => a.quest.id === 'd_coletar');
  assert.equal(col.rec.progresso, 4);
  eventos.registrar(U, 'coletar', { chave: 'c4' });
  assert.ok(col.rec.concluidaEm, 'concluiu no alvo (5)');
  eventos.registrar(U, 'coletar', { chave: 'c5' });
  assert.equal(col.rec.progresso, 5, 'não passa do alvo');
});

teste('"distinct" conta atividades diferentes, não repetições', () => {
  const v = quests.atribuicoesDe(U, 'diaria').find(a => a.quest.id === 'd_variado');
  assert.equal(v.rec.progresso, 1, 'coletar já aconteceu várias vezes: conta 1');
  eventos.registrar(U, 'pescar'); eventos.registrar(U, 'pescar');
  assert.equal(v.rec.progresso, 2);
  eventos.registrar(U, 'criar');
  assert.ok(v.rec.concluidaEm);
});

teste('um evento alimenta a diária e a semanal ao mesmo tempo', () => {
  forcar(U, 'semanal', ['w_coletar', 'w_pescar', 'w_cacar']);
  eventos.registrar(U, 'coletar', { chave: 'x1' });
  assert.equal(quests.atribuicoesDe(U, 'semanal').find(a => a.quest.id === 'w_coletar').rec.progresso, 1);
});

teste('resgatar paga todas as concluídas, uma vez só', () => {
  const p = getProfile(U);
  const antes = { xp: p.xp, money: p.money };
  const r = quests.resgatar(U, 'diaria');
  assert.equal(r.pagas.length, 2, 'coletar e variado');
  assert.equal(p.money - antes.money, 2 * RECOMPENSA.diaria.moeda);
  assert.ok(p.xp > antes.xp || p.level > 1);
  const de_novo = quests.resgatar(U, 'diaria');
  assert.equal(de_novo.pagas.length, 0); assert.equal(p.money - antes.money, 2 * RECOMPENSA.diaria.moeda, 'não paga de novo');
});

teste('o ledger conserta o estado: resgate pago mesmo com o estado perdido', () => {
  forcar(U, 'diaria', ['d_comer', 'd_vender', 'd_comprar']);
  eventos.registrar(U, 'comer'); eventos.registrar(U, 'comer');
  const p = getProfile(U);
  quests.resgatar(U, 'diaria');
  const dinheiro = p.money;
  const comer = quests.atribuicoesDe(U, 'diaria').find(a => a.quest.id === 'd_comer');
  comer.rec.resgatadaEm = null; // como se o estado tivesse sido perdido num restart
  const r = quests.resgatar(U, 'diaria');
  assert.equal(r.pagas.length, 0); assert.equal(p.money, dinheiro, 'sem pagar de novo');
  assert.ok(comer.rec.resgatadaEm, 'estado consertado');
});

teste('material: cobra no resgate e bloqueia sem o item', () => {
  forcar(U, 'semanal', ['w_madeira', 'w_pescar', 'w_cacar']);
  eventos.registrar(U, 'mat:madeira', { quantidade: 15 });
  const p = getProfile(U);
  const r1 = quests.resgatar(U, 'semanal');
  assert.equal(r1.bloqueadas.length, 1); assert.equal(r1.pagas.length, 0);
  addItem(p, 'madeira', 20);
  const r2 = quests.resgatar(U, 'semanal');
  assert.equal(r2.pagas.length, 1); assert.equal(p.inventory.madeira, 5, 'cobrou 15');
});

teste('duelo: 1 rodada não conta; o mesmo adversário vale 2 vezes por dia', () => {
  const V = '10'; const P = '11';
  forcar(V, 'diaria', ['d_duelo', 'd_pescar', 'd_criar']);
  forcar(V, 'semanal', ['w_duelo', 'w_pescar', 'w_cacar']);
  const prog = () => quests.atribuicoesDe(V, 'semanal').find(a => a.quest.id === 'w_duelo').rec.progresso;
  quests.aoDuelo({ id: 'a', rodadas: 1, vencedores: [V], perdedores: [P] });
  assert.equal(prog(), 0, 'duelo de 1 rodada');
  quests.aoDuelo({ id: 'b', rodadas: 3, vencedores: [V], perdedores: [P] });
  quests.aoDuelo({ id: 'c', rodadas: 3, vencedores: [V], perdedores: [P] });
  quests.aoDuelo({ id: 'd', rodadas: 3, vencedores: [V], perdedores: [P] });
  assert.equal(prog(), 2, 'a terceira vitória contra o mesmo par não conta');
  quests.aoDuelo({ id: 'e', rodadas: 3, vencedores: [V], perdedores: ['12'] });
  assert.equal(prog(), 3, 'outro adversário conta');
  quests.aoDuelo({ id: 'b', rodadas: 3, vencedores: [V], perdedores: ['12'] });
  assert.equal(prog(), 3, 'a mesma luta nunca conta duas vezes (chave)');
});

teste('o XP cresce com o nível, com mínimo, e as moedas não mudam', () => {
  assert.equal(xpDaMissao('diaria', 1), 40); assert.equal(xpDaMissao('diaria', 10), 40); assert.equal(xpDaMissao('diaria', 30), 120);
  assert.equal(xpDaMissao('semanal', 1), 150); assert.equal(xpDaMissao('semanal', 30), 450);
  const p = getProfile('30'); p.level = 30; p.xp = 0;
  forcar('30', 'diaria', ['d_cacar', 'd_criar', 'd_pescar']);
  eventos.registrar('30', 'cacar'); eventos.registrar('30', 'criar');
  const r = quests.resgatar('30', 'diaria');
  assert.equal(r.xp, 240); assert.equal(p.xp, 240); assert.equal(r.moeda, 2 * RECOMPENSA.diaria.moeda);
});

teste('"Em boa companhia" só conta masmorra em grupo', () => {
  forcar('31', 'semanal', ['w_grupo', 'w_masmorra', 'w_pescar']);
  const prog = id => quests.atribuicoesDe('31', 'semanal').find(a => a.quest.id === id).rec.progresso;
  eventos.registrar('31', 'masmorra'); // sozinho
  assert.equal(prog('w_grupo'), 0); assert.equal(prog('w_masmorra'), 1);
  eventos.registrar('31', 'masmorra'); eventos.registrar('31', 'masmorra_grupo'); // em grupo: a run emite os dois
  assert.equal(prog('w_grupo'), 1); assert.equal(prog('w_masmorra'), 2);
});

teste('"need: party" só entra no sorteio de quem está numa party', () => {
  const { createParty, disband } = require('../src/combat/parties');
  const sem = '20';
  let vistas = new Set();
  for (let i = 0; i < 30; i++) { agora += 7 * 864e5; quests.atribuicoesDe(sem, 'semanal').forEach(a => vistas.add(a.quest.id)); }
  assert.ok(!vistas.has('w_grupo'), 'sem party nunca sorteia w_grupo');
  const { party } = createParty('21');
  vistas = new Set();
  for (let i = 0; i < 40; i++) { agora += 7 * 864e5; quests.atribuicoesDe('21', 'semanal').forEach(a => vistas.add(a.quest.id)); }
  assert.ok(vistas.has('w_grupo'), 'com party pode sortear');
  disband(party);
});

teste('virou o dia: sorteio novo, o que não foi resgatado se perde', () => {
  agora = Date.UTC(2026, 11, 21, 15, 0, 0);
  const W = '30';
  forcar(W, 'diaria', ['d_comer', 'd_vender', 'd_comprar']);
  eventos.registrar(W, 'comer'); eventos.registrar(W, 'comer');
  assert.equal(quests.atribuicoesDe(W, 'diaria').filter(a => a.rec.concluidaEm).length, 1);
  agora = relogio.proximaMeiaNoite() + 60_000; // 00h01 do dia seguinte
  const amanha = quests.atribuicoesDe(W, 'diaria');
  assert.equal(amanha.length, 3); assert.ok(amanha.every(a => !a.rec.concluidaEm), 'tudo zerado');
  const r = quests.resgatar(W, 'diaria');
  assert.equal(r.pagas.length, 0, 'a de ontem não paga mais');
});

teste('o painel do /missoes mostra as missões, a barra e o botão de resgatar', () => {
  agora = Date.UTC(2026, 11, 21, 15, 0, 0);
  const H = '40';
  forcar(H, 'diaria', ['d_coletar', 'd_pescar', 'd_criar']);
  eventos.registrar(H, 'coletar'); eventos.registrar(H, 'coletar');
  const json = JSON.stringify(hub.painel(H, 'diarias'));
  assert.ok(json.includes('Coletor do dia') && json.includes('2/5') && json.includes('Em andamento'));
  assert.ok(json.includes('"disabled":true'), 'nada para resgatar ainda');
  for (let i = 0; i < 3; i++) eventos.registrar(H, 'coletar');
  const depois = JSON.stringify(hub.painel(H, 'diarias'));
  assert.ok(depois.includes('Concluídas') && depois.includes('Resgatar (1)'));
});

console.log(`\n${ok} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.`);
