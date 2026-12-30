// Teste do /viajar com um Discord de mentira: node ferramentas/teste-viagem.js (não grava as fichas de verdade)
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { allProfiles, getProfile, resetProfile } = require('../src/combat/profiles');
for (const k of Object.keys(allProfiles())) delete allProfiles()[k];
const L = require('../src/viagem/lugares');
const V = require('../src/viagem/viagem');
const tela = require('../src/viagem/tela');
const merits = require('../src/merits/store');
const P = require('./permissoes-viagem');

const U = '100000000000000001';
const cargos = new Set(), avisos = [];
let falhar = false;
const guild = { roles: { cache: new Map(Object.values(L.LUGARES).flatMap(l => [[l.em, {}], [l.caminhoCargo, {}]])) } };
const member = { id: U, user: { bot: false }, guild, roles: { cache: cargos,
  add: async id => { if (falhar) throw new Error('recusado'); cargos.add(id); }, remove: async id => { assert.equal(typeof id, 'string', 'um cargo por vez'); cargos.delete(id); } } };
guild.members = { fetch: async () => member };
guild.client = { guilds: { cache: { find: f => (f(guild) ? guild : undefined) } }, channels: { fetch: async id => ({ send: async m => avisos.push([id, m]) }) } };
const espera = ms => new Promise(r => setTimeout(r, ms));

// CTs: só o próprio esquadrão vê e vai; quem sai volta para a capital; a staff leva qualquer um
async function testarCts() {
  const touros = L.LUGARES.ct_touros, rosa = L.LUGARES.ct_rosa, capital = L.LUGARES.capital;
  for (const s of merits.SQUADS) { merits.setSquadRoles(s.id, { roleId: `r_${s.id}` }); guild.roles.cache.set(`r_${s.id}`, {}); }
  const esquadrao = (...ids) => { for (const s of merits.SQUADS) cargos.delete(`r_${s.id}`); ids.forEach(id => cargos.add(`r_${id}`)); };
  const lugar = () => [...cargos].filter(id => !id.startsWith('r_'));
  const destinos = p => tela.telaDestinos(p, member).toJSON().components.filter(c => c.type === 1).map(r => r.components[0].options.map(o => o.value));
  const p = getProfile(U); p.name = 'Teste';
  await V.mover(guild, U, 'capital');

  assert.ok(!destinos(p).flat().some(id => id.startsWith('ct_')), 'sem esquadrão, nenhum CT');
  assert.match((await V.partir(guild, U, 'ct_touros', 'pe')).error, /só para quem é do esquadrão/);
  esquadrao('touros_negros');
  assert.deepEqual(destinos(p).flat().filter(id => id.startsWith('ct_')), ['ct_touros']);
  assert.match((await V.partir(guild, U, 'ct_rosa', 'pe')).error, /só para quem é do esquadrão/);
  assert.ok(!p.viagem);
  assert.ok(destinos(p).every(m => m.length <= 25));

  // o menu do CT de outro esquadrão, vindo de uma tela antiga, não abre
  let resposta; const clique = valor => ({ customId: 'vj:destino:0', values: [valor], user: { id: U }, member, update: async r => { resposta = JSON.stringify(r.components[0].toJSON()); } });
  await tela.handleTravel(clique('ct_rosa')); assert.match(resposta, /Para onde você quer ir/);
  await tela.handleTravel(clique('ct_touros')); assert.match(resposta, /Como você quer viajar/);

  // dois cliques ao mesmo tempo para o CT: só uma viagem
  const rs = await Promise.all([V.partir(guild, U, 'ct_touros', 'pe'), V.partir(guild, U, 'ct_touros', 'pe')]);
  assert.equal(rs.filter(r => r.error).length, 1);
  assert.deepEqual(lugar(), [touros.caminhoCargo]);

  // saiu do esquadrão no caminho
  esquadrao(); avisos.length = 0; await V.sincronizar(guild, U);
  assert.ok(!p.viagem && p.lugar === 'capital'); assert.deepEqual(lugar(), [capital.em]);
  assert.equal(avisos.length, 1); assert.equal(avisos[0][0], capital.entrada);

  // chegou; trocou de esquadrão lá dentro
  esquadrao('touros_negros'); await V.partir(guild, U, 'ct_touros', 'pe'); p.viagem.chega = Date.now() - 1; await V.chegar(guild.client, U);
  assert.equal(p.lugar, 'ct_touros'); assert.deepEqual(lugar(), [touros.em]);
  esquadrao('touros_negros', 'rosa_azul'); await V.sincronizar(guild, U); assert.equal(p.lugar, 'ct_touros', 'ainda tem o cargo do esquadrão');
  esquadrao('rosa_azul'); await V.sincronizar(guild, U);
  assert.equal(p.lugar, 'capital'); assert.deepEqual(lugar(), [capital.em]);

  // no meio de uma batalha no CT, a volta espera
  const batalha = require('../src/combat/battle'), { inAnyBattle } = batalha;
  await V.mover(guild, U, 'ct_rosa'); esquadrao(); batalha.inAnyBattle = () => true; await V.sincronizar(guild, U); assert.equal(p.lugar, 'ct_rosa');
  batalha.inAnyBattle = inAnyBattle; await V.sincronizar(guild, U); assert.equal(p.lugar, 'capital'); esquadrao('rosa_azul');

  // saiu na hora da chegada: não anuncia a chegada no CT
  await V.partir(guild, U, 'ct_rosa', 'pe'); p.viagem.chega = Date.now() - 1; esquadrao(); avisos.length = 0; await V.chegar(guild.client, U);
  assert.equal(p.lugar, 'capital'); assert.ok(avisos.every(([canal]) => canal !== rosa.entrada));

  // a staff leva quem não é do esquadrão, e a pessoa fica; ao entrar e sair do esquadrão, a regra volta a valer
  await V.mover(guild, U, 'ct_rosa'); await V.sincronizar(guild, U);
  assert.equal(p.lugar, 'ct_rosa'); assert.deepEqual(lugar(), [rosa.em]);
  esquadrao('rosa_azul'); await V.sincronizar(guild, U); assert.ok(!p.visitaCt);
  esquadrao(); await V.sincronizar(guild, U); assert.equal(p.lugar, 'capital');
  // esquadrão sem cargo ligado: não expulsa ninguém por engano
  await V.mover(guild, U, 'ct_rosa'); delete p.visitaCt; merits.setSquadRoles('rosa_azul', { roleId: null });
  await V.sincronizar(guild, U); assert.equal(p.lugar, 'ct_rosa'); merits.setSquadRoles('rosa_azul', { roleId: 'r_rosa_azul' });

  // cargo de lugar com permissão de staff nunca é entregue
  await V.mover(guild, U, 'capital'); guild.roles.cache.set(L.LUGARES.praia.em, { permissions: { bitfield: 8n } });
  await assert.rejects(V.mover(guild, U, 'praia'), /permissão de staff/); assert.ok(!cargos.has(L.LUGARES.praia.em));

  // /viajaradm mover: a busca nunca passa de 25 e aceita o nome sem acento
  const cmd = require('../commands/viajaradm');
  const buscar = async t => { let r; await cmd.autocomplete({ options: { getFocused: () => t }, respond: async x => { r = x; } }); return r; };
  assert.equal((await buscar('')).length, 25); assert.deepEqual((await buscar('aguias')).map(o => o.value), ['ct_aguias']);
  assert.ok(!JSON.stringify(cmd.data.toJSON()).includes('ct_touros'));
}

// Permissões dos CTs: só o "Em" e a staff; salas mais fechadas ficam como estão; a cópia antiga não é trocada
function testarPermissoesDosCts() {
  const G = 'g', ct = L.LUGARES.ct_touros, VER = 1n << 10n, FALAR = 1n << 11n;
  const o = (id, allow, deny = 0n, type = 0) => ({ id, type, allow: String(allow), deny: String(deny) });
  const categoria = { id: ct.categoria, name: 'c', permission_overwrites: [o(G, 0n, VER), o('esq', VER | FALAR), o('cap', VER), o('vice', VER), o('bot', VER)] };
  const canal = (...os) => ({ id: '9', name: 'x', parent_id: ct.categoria, permission_overwrites: os });
  const igual = canal(...categoria.permission_overwrites), soCapitao = canal(o(G, 0n, VER), o('cap', VER));
  const fechado = (c, cat = categoria) => P.ehFechado(c, cat, G, ct, 'esq');
  assert.ok(!fechado(igual)); assert.ok(!fechado(categoria)); assert.ok(fechado(soCapitao)); assert.ok(fechado(canal(o(G, 0n, VER))), 'só staff');
  assert.ok(!fechado(canal(o(G, 0n, VER), o('esq', VER))), 'o esquadrão entra: não é fechado');

  const ver = novas => novas.filter(x => BigInt(x.allow) & VER).map(x => x.id).sort();
  const novas = P.novasPermissoes(igual, G, P.quemVe(igual), new Set(['bot']));
  assert.deepEqual(ver(novas), ['1580694027236282429', ct.em, 'bot'].sort());
  assert.equal(novas.find(x => x.id === 'esq').allow, String(FALAR), 'o resto do que o esquadrão tinha continua');
  // rodando de novo: nada muda, e a sala do capitão continua fechada
  const catNova = { ...categoria, permission_overwrites: P.novasPermissoes(categoria, G, P.quemVe(categoria), new Set(['bot'])) };
  assert.ok(!fechado({ ...igual, permission_overwrites: novas }, catNova)); assert.ok(fechado(soCapitao, catNova));
  assert.ok(!fechado(canal(o(G, 0n, VER), o('esq', VER)), catNova), 'sala nova aberta ao esquadrão ainda é acertada');

  const caminho = { id: ct.caminho, name: 'x', parent_id: 'outra' };
  assert.deepEqual(P.quemVe(caminho), [ct.caminhoCargo]); assert.equal(P.ctDoCanal(caminho), ct); assert.equal(P.ctDoCanal({ id: '1', parent_id: null }), null);

  const copia = P.juntarCopia([{ id: 'a', name: 'a', permission_overwrites: ['antiga'] }], [{ c: { id: 'a', name: 'a', permission_overwrites: ['nova'] } }, { c: { id: 'b', name: 'b' } }]);
  assert.deepEqual(copia, [{ id: 'a', name: 'a', permission_overwrites: ['antiga'] }, { id: 'b', name: 'b', permission_overwrites: [] }]);

  const roles = [{ id: 'r_touros_negros', name: 'x' }, { id: '7', name: '𝔗ouros ℕegros' }];
  assert.equal(P.cargosDosEsquadroes(roles).touros_negros, 'r_touros_negros');
  merits.setSquadRoles('touros_negros', { roleId: null }); assert.equal(P.cargosDosEsquadroes(roles).touros_negros, '7');
}

(async () => {
  const ids = Object.keys(L.LUGARES);
  assert.equal(ids.length, 30);
  const todos = Object.values(L.LUGARES).flatMap(l => [l.em, l.caminhoCargo, l.caminho]);
  assert.equal(new Set(todos).size, 90, 'cargo ou canal repetido');
  const cts = Object.values(L.LUGARES).filter(l => l.esquadrao);
  assert.deepEqual(cts.map(l => l.esquadrao).sort(), merits.SQUADS.map(s => s.id).sort(), 'um CT por esquadrão');
  for (const l of cts) assert.equal(L.lugarDoCanal(l.entrada), l, `${l.id}: a entrada é um canal dele`);
  for (const a of ids) for (const b of ids) if (a !== b) {
    const s = L.segundos(a, b);
    assert.ok(s >= L.TEMPO.min && s <= L.TEMPO.max && s === L.segundos(b, a), `${a} → ${b}: ${s}`);
    assert.ok(L.segundos(a, b, 0.65) < s && L.segundos(a, b, 0.3) >= L.TEMPO.minimo);
  }
  assert.equal(L.lugarDoCanal('1582066160952942602').id, 'hage');
  assert.equal(L.lugarDoCanal('1579937344180588736').id, 'ct_touros', 'a base do esquadrão é o CT dele');
  assert.equal(L.lugarDoCanal('1'), null, 'canal fora do mapa');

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
  assert.equal(P.quemVe({ id: '2', name: 'x', parent_id: '1' }), null, 'canal fora do mapa fica como está');
  const novas = P.novasPermissoes(c, 'g', P.quemVe(c));
  assert.deepEqual(P.novasPermissoes({ ...c, permission_overwrites: novas }, 'g', P.quemVe(c)), novas);
  assert.equal(novas.find(o => o.id === 'g').deny, String(1n << 10n));

  await testarCts();
  testarPermissoesDosCts();

  const linhas = ['floresta', 'hage', 'raque', 'kiten', 'spade', 'heart', 'diamond'].map(d => `${d} ${L.textoTempo(L.segundos('capital', d))}`);
  console.log('Tudo certo. Da capital, a pé:', linhas.join(' · '));
  console.log('Mais longe do mapa:', L.textoTempo(Math.max(...ids.flatMap(a => ids.filter(b => b !== a).map(b => L.segundos(a, b))))));
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
