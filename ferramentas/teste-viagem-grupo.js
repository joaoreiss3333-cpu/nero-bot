// Teste das viagens em grupo (limite de cada transporte e convites): node ferramentas/teste-viagem-grupo.js (não grava fichas)
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { allProfiles, getProfile } = require('../src/combat/profiles');
for (const k of Object.keys(allProfiles())) delete allProfiles()[k];
const L = require('../src/viagem/lugares');
const V = require('../src/viagem/viagem');
const tela = require('../src/viagem/tela');
const { convites } = require('../src/viagem/convites');
const { handleComponent } = require('../src/combat/components');

const [A, B, C, D] = ['1', '2', '3', '4'].map(n => `10000000000000000${n}`);
const cargos = {}, avisos = [], falham = new Set();
const guild = { roles: { cache: new Map(Object.values(L.LUGARES).flatMap(l => [[l.em, {}], [l.caminhoCargo, {}]])) } };
const membro = id => ({ id, user: { bot: false }, guild, roles: { cache: cargos[id] ??= new Set(),
  add: async r => { if (falham.has(id)) throw new Error('recusado'); cargos[id].add(r); }, remove: async r => { cargos[id].delete(r); } } });
guild.members = { fetch: async ({ user }) => membro(user) };
guild.client = { guilds: { cache: { find: f => (f(guild) ? guild : undefined) } }, channels: { fetch: async id => ({ send: async m => avisos.push([id, m]) }) } };

// Um clique de verdade, pelo mesmo caminho do bot. `r`: tudo o que foi respondido, em texto
async function clicar(user, customId, values) {
  const r = [];
  const f = nome => async m => { r.push(`${nome} ${JSON.stringify(m?.components?.[0]?.toJSON?.() ?? null)}`); return { id: 'msg' }; };
  await handleComponent({ customId, values, user: { id: user }, guild, isButton: () => !values, ...Object.fromEntries(['reply', 'update', 'deferUpdate', 'editReply', 'followUp'].map(n => [n, f(n)])) });
  return r.join('\n');
}
const limpar = async () => {
  falham.clear(); convites.clear();
  for (const id of [A, B, C, D]) { const p = getProfile(id); p.name = `P${id.at(-1)}`; await V.mover(guild, id, 'capital'); }
};
const viajam = () => [A, B, C, D].filter(id => getProfile(id).viagem);

(async () => {
  await limpar();
  for (const [id, m] of Object.entries({ vassoura: L.VASSOURA, ...L.MAGIAS })) assert.ok(Number.isInteger(m.vagas) && m.vagas >= 2 && m.vagas <= 10, `${id}: vagas`);
  assert.equal(L.VASSOURA.vagas, 2);
  V.darVassouras([A]);
  const a = getProfile(A); a.grimoire = 'aco'; a.learned = ['carruagem_de_aco'];

  // telas: a pé vai direto; vassoura e magia abrem a escolha de quem vai
  const modos = JSON.stringify(tela.telaModos(a, L.LUGARES.hage).toJSON());
  assert.match(modos, /vj:ir:hage:pe/); assert.match(modos, /vj:grupo:hage:vassoura/); assert.match(modos, /até 4 pessoas/);
  const t = await clicar(A, 'vj:grupo:hage:vassoura'); assert.match(t, /"max_values":1/); assert.match(t, /Partir sozinho/);
  assert.match(await clicar(A, 'vj:grupo:hage:carruagem_de_aco'), /"max_values":3/);

  // limite, também na regra (não só no menu)
  assert.match(await clicar(A, 'vj:convidar:hage:vassoura', [B, C]), /no máximo 2/);
  assert.match((await V.partir(guild, A, 'hage', 'vassoura', [B, C])).error, /no máximo 2/);
  assert.match((await V.partir(guild, A, 'hage', 'pe', [B])).error, /no máximo 1/);
  assert.deepEqual(viajam(), []);

  // quem não pode ir: longe, sem ficha, bot, o próprio, sem passaporte
  await V.mover(guild, B, 'praia'); assert.match(await clicar(A, 'vj:convidar:hage:vassoura', [B]), /não está em Capital/);
  await limpar(); assert.match(await clicar(A, 'vj:convidar:hage:vassoura', ['999']), /não tem ficha/); assert.ok(!allProfiles()['999'], 'não cria ficha');
  assert.match(await clicar(A, 'vj:convidar:hage:vassoura', [A]), /só as outras/);
  V.darAcesso(a, 'passaporte_heart'); assert.match(await clicar(A, 'vj:convidar:heart:vassoura', [B]), /Passaporte/);

  // vassoura: convida, estranho não mexe, convidado aceita, os dois partem e chegam juntos
  assert.match(await clicar(A, 'vj:convidar:hage:vassoura', [B]), /followUp .*Embarcar/s);
  assert.match(await clicar(C, `vj:convite:aceitar:${A}`), /não é para você/); assert.match(await clicar(B, `vj:convite:partir:${A}`), /Só quem convidou/);
  assert.match(await clicar(B, `vj:convite:aceitar:${A}`), /partiram/);
  assert.deepEqual(viajam(), [A, B]); assert.equal(getProfile(B).viagem.chega, a.viagem.chega);
  for (const id of [A, B]) assert.deepEqual([...cargos[id]], [L.LUGARES.hage.caminhoCargo]);
  assert.match(await clicar(B, `vj:convite:aceitar:${A}`), /não vale mais/);
  let n = avisos.length;
  for (const id of [A, B]) getProfile(id).viagem.chega = Date.now() - 1;
  await Promise.all([V.chegar(guild.client, A), V.chegar(guild.client, B)]);
  assert.deepEqual(viajam(), []); assert.equal(avisos.length, n + 1, 'um aviso só na chegada'); assert.match(JSON.stringify(avisos.at(-1)[1].components[0].toJSON()), /chegaram/);
  for (const id of [A, B]) { assert.equal(getProfile(id).lugar, 'hage'); assert.deepEqual([...cargos[id]], [L.LUGARES.hage.em]); }

  // carruagem com 3: um recusa, um sai do lugar antes da partida; o resto vai
  await limpar(); await clicar(A, 'vj:convidar:hage:carruagem_de_aco', [B, C, D]);
  await clicar(B, `vj:convite:aceitar:${A}`); await clicar(C, `vj:convite:aceitar:${A}`); await V.mover(guild, C, 'praia');
  assert.match(await clicar(D, `vj:convite:recusar:${A}`), /ficou: não está em Capital/); assert.deepEqual(viajam(), [A, B]);

  // a staff tira um no meio do caminho: os outros chegam, e ele fica onde foi posto
  await V.mover(guild, B, 'praia'); a.viagem.chega = Date.now() - 1; await V.chegar(guild.client, A);
  assert.equal(a.lugar, 'hage'); assert.equal(getProfile(B).lugar, 'praia');

  // cargo que falha: passageiro fica sozinho; se for o de quem leva, ninguém parte
  await limpar(); falham.add(B); let r = await V.partir(guild, A, 'hage', 'carruagem_de_aco', [B, C]);
  assert.deepEqual(r.foram, [C]); assert.deepEqual(viajam(), [A, C]);
  await limpar(); falham.add(A); r = await V.partir(guild, A, 'hage', 'carruagem_de_aco', [B, C]); assert.match(r.error, /cargos/); assert.deepEqual(viajam(), []);

  // todos recusam, cancelar, dois cliques juntos, dois convites aceitos
  await limpar(); await clicar(A, 'vj:convidar:hage:vassoura', [B]); assert.match(await clicar(B, `vj:convite:recusar:${A}`), /Ninguém embarcou/); assert.deepEqual(viajam(), []);
  await clicar(A, 'vj:convidar:hage:vassoura', [B]); assert.match(await clicar(A, `vj:convite:cancelar:${A}`), /cancelou/); assert.equal(convites.size, 0);
  V.darVassouras([C]); await clicar(A, 'vj:convidar:hage:carruagem_de_aco', [B, D]); await clicar(C, 'vj:convidar:raque:vassoura', [B]);
  await clicar(B, `vj:convite:aceitar:${A}`); assert.match(await clicar(B, `vj:convite:aceitar:${C}`), /já aceitou outro/);
  n = avisos.length; await Promise.all([clicar(A, `vj:convite:partir:${A}`), clicar(D, `vj:convite:aceitar:${A}`)]);
  assert.equal(avisos.length, n + 1, 'uma partida só'); assert.deepEqual(viajam(), [A, B]);

  console.log('Viagem em grupo: tudo certo');
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
