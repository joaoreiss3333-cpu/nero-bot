// Teste do /viajar com um Discord de mentira: node ferramentas/teste-viagem.js (não grava as fichas de verdade)
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { allProfiles, getProfile, resetProfile } = require('../src/combat/profiles');
for (const k of Object.keys(allProfiles())) delete allProfiles()[k];
const L = require('../src/viagem/lugares');
const V = require('../src/viagem/viagem');
const tela = require('../src/viagem/tela');
const P = require('./permissoes-viagem');

const U = '100000000000000001';
const cargos = new Set(), avisos = [];
let falhar = false;
const guild = { roles: { cache: new Map(Object.values(L.LUGARES).flatMap(l => [[l.em, {}], [l.caminhoCargo, {}]])) } };
const member = { id: U, user: { bot: false }, guild, roles: { cache: cargos,
  add: async id => { if (falhar) throw new Error('recusado'); cargos.add(id); }, remove: async ids => ids.forEach(id => cargos.delete(id)) } };
guild.members = { fetch: async () => member };
guild.client = { guilds: { cache: { find: f => (f(guild) ? guild : undefined) } }, channels: { fetch: async id => ({ send: async m => avisos.push([id, m]) }) } };
const espera = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ids = Object.keys(L.LUGARES);
  assert.equal(ids.length, 21);
  const todos = Object.values(L.LUGARES).flatMap(l => [l.em, l.caminhoCargo, l.caminho]);
  assert.equal(new Set(todos).size, 63, 'cargo ou canal repetido');
  for (const a of ids) for (const b of ids) if (a !== b) {
    const s = L.segundos(a, b);
    assert.ok(s >= L.TEMPO.min && s <= L.TEMPO.max && s === L.segundos(b, a), `${a} → ${b}: ${s}`);
    assert.ok(L.segundos(a, b, 0.65) < s && L.segundos(a, b, 0.3) >= L.TEMPO.minimo);
  }
  assert.equal(L.lugarDoCanal('1582066160952942602').id, 'hage');
  assert.equal(L.lugarDoCanal('1579937344180588736'), null, 'base de esquadrão não é do mapa');

  await V.sincronizarMembro(member);
  assert.equal(cargos.size, 0, 'sem ficha, sem cargo');
  const p = getProfile(U); p.name = 'Teste';
  await V.sincronizarMembro(member);
  assert.deepEqual([...cargos], [L.LUGARES.capital.em]);

  assert.deepEqual(V.modosDe(p).map(m => m.id), ['pe']);
  assert.deepEqual(V.darVassouras([U]), [U]); assert.deepEqual(V.darVassouras([U]), []);
  p.grimoire = 'aco'; p.learned = ['carruagem_de_aco', 'locomotiva_do_vigario'];
  assert.deepEqual(V.modosDe(p).map(m => m.id), ['pe', 'vassoura', 'carruagem_de_aco'], 'magia de outro grimório não vale');
  tela.telaDestinos(p).toJSON(); tela.telaModos(p, L.LUGARES.hage).toJSON();

  assert.match((await V.partir(guild, U, 'heart', 'pe')).error, /Passaporte/);
  assert.match((await V.partir(guild, U, 'diamond', 'pe')).error, /Pele de Mana/);
  assert.match((await V.partir(guild, U, 'spade', 'pe')).error, /Zona de Mana/);
  assert.match((await V.partir(guild, U, 'capital', 'pe')).error, /já está/);
  assert.match((await V.partir(guild, U, 'hage', 'locomotiva_do_vigario')).error, /não tem mais/);
  falhar = true;
  assert.match((await V.partir(guild, U, 'hage', 'pe')).error, /cargos/);
  assert.ok(!p.viagem && V.lugarDe(p).id === 'capital', 'falha na partida deixa onde estava'); falhar = false;

  // dois cliques ao mesmo tempo: só uma viagem
  const [r1, r2] = await Promise.all([V.partir(guild, U, 'hage', 'carruagem_de_aco'), V.partir(guild, U, 'raque', 'pe')]);
  assert.ok(!r1.error && /viajando/.test(r2.error));
  assert.deepEqual([...cargos], [L.LUGARES.hage.caminhoCargo]);
  assert.equal(avisos.at(-1)[0], L.LUGARES.hage.caminho);
  assert.equal(p.viagem.chega - p.viagem.saiu, L.segundos('capital', 'hage', 0.45) * 1000);
  resetProfile(U, 'progresso');
  const q = getProfile(U);
  assert.ok(q.viagem, 'reset de progresso mantém a viagem');

  // reinício com a viagem vencida: chega na hora
  q.viagem.chega = Date.now() - 1; V.iniciar(guild.client); await espera(50);
  assert.ok(!q.viagem && q.lugar === 'hage');
  assert.deepEqual([...cargos], [L.LUGARES.hage.em]);
  assert.equal(avisos.at(-1)[0], L.LUGARES.hage.entrada);

  V.darAcesso(q, 'passaporte_heart');
  assert.ok(!(await V.partir(guild, U, 'heart', 'pe')).error);
  await V.mover(guild, U, 'praia');
  assert.ok(!q.viagem && q.lugar === 'praia'); assert.deepEqual([...cargos], [L.LUGARES.praia.em]);
  resetProfile(U, 'tudo'); await V.sincronizarMembro(member);
  assert.equal(cargos.size, 0, 'sem ficha de novo, sem cargo');

  // cada canal do mapa: só o cargo certo enxerga; rodar de novo não muda nada
  const c = { id: '1', name: 'x', parent_id: L.LUGARES.hage.categoria, permission_overwrites: [] };
  assert.deepEqual(P.quemVe(c), [L.LUGARES.hage.em]);
  assert.equal(P.quemVe({ id: '2', name: 'x', parent_id: '1579934769066811392' }), null, 'base fica como está');
  const novas = P.novasPermissoes(c, 'g', P.quemVe(c));
  assert.deepEqual(P.novasPermissoes({ ...c, permission_overwrites: novas }, 'g', P.quemVe(c)), novas);
  assert.equal(novas.find(o => o.id === 'g').deny, String(1n << 10n));

  const linhas = ['floresta', 'hage', 'raque', 'kiten', 'spade', 'heart', 'diamond'].map(d => `${d} ${L.textoTempo(L.segundos('capital', d))}`);
  console.log('Tudo certo. Da capital, a pé:', linhas.join(' · '));
  console.log('Mais longe do mapa:', L.textoTempo(Math.max(...ids.flatMap(a => ids.filter(b => b !== a).map(b => L.segundos(a, b))))));
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
