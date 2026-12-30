// Teste dos separadores de cargo e do registro com um Discord de mentira: node ferramentas/teste-separadores.js
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { Events, PermissionFlagsBits: P } = require('discord.js');
const { allProfiles, getProfile } = require('../src/combat/profiles');
for (const k of Object.keys(allProfiles())) delete allProfiles()[k];
const { criar, BOT } = require('./discord-falso');
const { LUGARES } = require('../src/viagem/lugares');
const { separadoresCertos } = require('../src/separadores');
const R = require('../src/registro');

const U = '100000000000000001', NOVATO = '100000000000000002';
const linha = n => ({ id: `80${n}`, name: n % 2 ? '🍀═══•⊰♣⊱•═══🍀' : '═══•⊰ ✦ ⊱•═══' });
const cargos = () => [
  { id: '100', name: 'Dono', permissions: P.Administrator }, linha(0), { id: '101', name: 'Nero', permissions: P.ManageRoles },
  { id: '102', name: 'Moderador' }, linha(1), { id: '200', name: 'Server Booster', managed: true }, linha(2), { id: '210', name: 'Capitão' }, linha(3), { id: '220', name: 'Touros Negros' }, linha(4),
  { id: '230', name: '-ˏˋ ❌ ⁺₊°「Sem Registro」' }, { id: '231', name: '-ˏˋ ✅ ⁺₊°「Registrado」' }, linha(5), { id: '240', name: 'Leaks' }, { id: '241', name: 'Jornal' }, linha(6),
  ...Object.values(LUGARES).flatMap(l => [{ id: l.em, name: `Em ${l.nome}` }, { id: l.caminhoCargo, name: `Caminho ${l.nome}` }]), linha(7),
];
const NOMES = { 210: 'Capitão', 220: 'esquadrão', 230: 'Sem Registro', 231: 'Registrado', 240: 'Leaks', 241: 'Jornal', 200: 'Booster', 102: 'Moderador', [LUGARES.floresta.em]: 'Em Floresta', [LUGARES.capital.em]: 'Em Capital' };
const servidor = membros => criar({ cargos: cargos(), membros, bot: { cargos: ['101'] } });
// O que aparece no perfil da pessoa, de cima para baixo
const ordem = cargos().map(c => c.id);
const perfil = (d, id) => d.cargosDe(id).sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b)).map(r => (r.startsWith('80') ? 'linha' : NOMES[r] ?? r)).join(', ');
const espera = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // a regra pura, em todas as combinações de grupos: nunca duas linhas seguidas, começa e termina com linha
  const L = [linha(0), { id: 'a', name: 'a' }, linha(1), { id: 'b', name: 'b' }, linha(2), linha(3), { id: 'c', name: 'c' }, { id: 'c2', name: 'c2' }, linha(4), { id: 'd', name: 'd' }, linha(5)];
  const meus = ['a', 'b', 'c', 'c2', 'd'];
  for (let n = 0; n < 32; n++) {
    const tem = new Set(meus.filter((_, i) => n & (1 << i))), certos = separadoresCertos(L, id => tem.has(id));
    const vista = L.filter(c => tem.has(c.id) || certos.has(c)).map(c => (certos.has(c) ? '-' : 'x')).join('');
    assert.match(vista, /^(-x+)*-$|^$/, `${[...tem]}: ${vista}`);
    if (!n) assert.equal(vista, '');
  }
  assert.equal(separadoresCertos([{ id: 'a', name: 'a' }, linha(1), { id: 'b', name: 'b' }], () => true).size, 1, 'sem linha acima ou abaixo, usa só a que existe');

  // o exemplo do pedido: capitão que escolheu Leaks e está na Floresta
  const p = getProfile(U); p.name = 'Teste'; p.lugar = 'floresta';
  const d = servidor({ [U]: ['210', '220', '240', '230', '801', '807'], [NOVATO]: [] });
  const membro = id => d.guild.members.cache.get(id);
  const acertar = async id => R.syncMember(membro(id), await R.layout(d.guild));
  assert.equal(await acertar(U), true);
  const EXEMPLO = 'linha, Capitão, linha, esquadrão, linha, Registrado, linha, Leaks, linha, Em Floresta, linha';
  assert.equal(perfil(d, U), EXEMPLO);
  d.pedidos.length = 0; assert.equal(await acertar(U), false); assert.ok(d.pedidos.every(x => x[0] === 'GET'), 'já certo: não troca nada');
  assert.ok(!d.pedidos.some(x => x[0] === 'PATCH' && x[1].includes('/roles')), 'nenhum cargo renomeado');

  // quem não tem ficha
  await acertar(NOVATO); assert.equal(perfil(d, NOVATO), 'linha, Sem Registro, linha');

  // bots ficam de fora; separador e cargo acima do bot são ignorados
  assert.equal(await R.syncMember(membro(BOT), await R.layout(d.guild)), false);
  d.mudarCargos(NOVATO, ['100', '230']); await acertar(NOVATO); assert.equal(perfil(d, NOVATO), '100, linha, Sem Registro, linha'); // a linha de cima do Dono (800) não é dada
  assert.ok(!d.cargosDe(NOVATO).includes('800'));
  d.mudarCargos(NOVATO, ['230', '800', '804', '805']); await acertar(NOVATO); assert.ok(d.cargosDe(NOVATO).includes('800'), 'nem tirada');

  // os cargos mudaram à mão, ou por botão: o bot confere sozinho e para (sem ficar trocando para sempre)
  R.installRegistro(d.client);
  d.mudarCargos(U, d.cargosDe(U).filter(r => r !== '240')); await espera(2300);
  assert.equal(perfil(d, U), 'linha, Capitão, linha, esquadrão, linha, Registrado, linha, Em Floresta, linha');
  d.mudarCargos(U, d.cargosDe(U).filter(r => !['210', '220'].includes(r)).concat('200', '241')); await espera(2300);
  assert.equal(perfil(d, U), 'linha, Booster, linha, Registrado, linha, Jornal, linha, Em Floresta, linha');
  await espera(2300); d.pedidos.length = 0; await espera(2300); assert.equal(d.pedidos.length, 0, 'parou');

  // conferências ao mesmo tempo e uma viagem no meio: nenhum cargo some
  d.atraso = 3; const V = require('../src/viagem/viagem');
  await Promise.all([acertar(U), R.refreshMember(d.guild, U), V.mover(d.guild, U, 'capital'), R.refreshMember(d.guild, U)]); d.atraso = 0;
  assert.equal(perfil(d, U), 'linha, Booster, linha, Registrado, linha, Jornal, linha, Em Capital, linha');

  // entrou no servidor
  d.mudarCargos(NOVATO, []); d.client.emit(Events.GuildMemberAdd, membro(NOVATO)); await espera(50);
  assert.equal(perfil(d, NOVATO), 'linha, Sem Registro, linha');

  // separador com permissão de staff nunca é dado; sem separador nenhum, o registro continua funcionando
  const mau = criar({ cargos: cargos().map(c => (c.id === '804' ? { ...c, permissions: P.BanMembers } : c)), membros: { [NOVATO]: [] }, bot: { cargos: ['101'] } });
  await R.syncMember(mau.guild.members.cache.get(NOVATO), await R.layout(mau.guild)); assert.deepEqual(mau.cargosDe(NOVATO).sort(), ['230', '805']);
  const liso = criar({ cargos: cargos().filter(c => !c.id.startsWith('80')), membros: { [NOVATO]: [], [U]: [] }, bot: { cargos: ['101'] } });
  for (const id of [NOVATO, U]) await R.syncMember(liso.guild.members.cache.get(id), await R.layout(liso.guild));
  assert.deepEqual(liso.cargosDe(NOVATO), ['230']); assert.deepEqual(liso.cargosDe(U).sort(), ['231', LUGARES.capital.em].sort());
  console.log('separadores: tudo certo'); process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
