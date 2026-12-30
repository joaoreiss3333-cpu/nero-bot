// Teste do canal de notificações (/painelavisos) com um Discord de mentira: node ferramentas/teste-avisos.js
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { PermissionFlagsBits: P } = require('discord.js');
const { criar, G, BOT } = require('./discord-falso');
const { chave, achar, emojiDe } = require('../src/nomes');
const A = require('../src/avisos');
const comando = require('../commands/painelavisos');

const U = '100000000000000001', STAFF = '100000000000000002';
const nomes = { jornal: '📰', trocas: '🔁', avisos: '📢', leaks: '👀', eventos: '🎉', atualizacoes: '⚙', sorteios: '🎁' };
const cargosDeAviso = () => A.AVISOS.map(a => ({ id: `50000000000000000${A.AVISOS.indexOf(a)}`, name: `-ˏˋ ${nomes[a.id]} ⁺₊°「${a.nome}」` }));
const canais = () => [
  { id: '1', name: '╭── 𝕽ecepção ──╮', type: 4 }, { id: '2', name: 'Outra', type: 4 },
  { id: '10', name: '│・👋〃：𝔅oas-𝔙indas', parent_id: '1' }, { id: '11', name: '│・🚪〃：𝔖aídas', parent_id: '1' }, { id: '12', name: 'fim', parent_id: '1' }, { id: '13', name: 'boas-vindas', parent_id: '2' },
];
const servidor = (mudar = x => x) => criar(mudar({
  cargos: [{ id: '300', name: 'Admin', permissions: P.ManageGuild }, { id: '301', name: 'Nero Bot', permissions: P.Administrator }, ...cargosDeAviso()],
  canais: canais(), membros: { [U]: [], [STAFF]: ['300'] }, bot: { cargos: ['301'] },
}));
const texto = i => i.respostas.map(r => r[2]).join('\n');

(async () => {
  // nomes: emoji, enfeite, acento e letra diferente não contam
  for (const n of ['│・🔔〃：𝔑otificações', 'NOTIFICAÇÕES', 'ɴᴏᴛɪꜰɪᴄᴀçõᴇꜱ', '🅝otificacoes', 'ℕ𝕠𝕥𝕚𝕗𝕚𝕔𝕒𝕔𝕠𝕖𝕤']) assert.equal(chave(n), 'notificacoes', n);
  assert.match(achar(new Map([[1, { name: 'Equipe de Eventos' }]]), 'Eventos').problema, /Não achei.*parecido: "Equipe de Eventos"/);
  assert.equal(emojiDe('-ˏˋ ⚙ ⁺₊°「X」'), '⚙️'); assert.equal(emojiDe('🇧🇷 Brasil'), '🇧🇷'); assert.equal(emojiDe('「sem」'), null);
  assert.equal(comando.data.toJSON().default_member_permissions, String(P.ManageGuild));

  const d = servidor();
  let i = d.interacao(U); await comando.execute(i); assert.match(texto(i), /Só a staff/); assert.equal(d.pedidos.length, 0);

  i = d.interacao(STAFF); await comando.execute(i);
  assert.match(texto(i), /Criei/); assert.ok(!texto(i).includes('arrumar'), texto(i));
  const canal = d.canais().find(c => c.name === A.CANAL);
  assert.equal(canal.parent_id, '1');
  assert.deepEqual(d.canais().filter(c => c.parent_id === '1').map(c => c.id), ['10', canal.id, '11', '12'], 'logo abaixo do Boas-Vindas');
  const real = () => d.guild.channels.cache.get(canal.id), pode = (id, p) => real().permissionsFor(id).has(p);
  assert.ok(pode(U, P.ViewChannel) && !pode(U, P.SendMessages) && !pode(U, P.CreatePublicThreads)); assert.ok(!pode('300', P.SendMessages), 'só o bot escreve');
  const doBot = canal.permission_overwrites.find(o => o.id === BOT); assert.equal(doBot.type, 1); assert.ok(BigInt(doBot.allow) & P.SendMessages);

  const msgs = d.mensagens.get(canal.id); assert.equal(msgs.length, 1);
  const c = msgs[0].components[0]; const botoes = c.components.filter(x => x.type === 1).flatMap(r => r.components);
  assert.ok(JSON.stringify(c).includes('# 🔔 O que você quer receber?')); assert.ok(JSON.stringify(c).includes('**Sorteios**: quando abre um sorteio'));
  assert.deepEqual(botoes.map(b => [b.custom_id, b.label, b.emoji.name.replace('\uFE0F', '')]), A.AVISOS.map(a => [`av:${a.id}`, a.nome, nomes[a.id]]));

  // de novo: atualiza o mesmo canal e o mesmo painel
  d.canal(canal.id).permission_overwrites.push({ id: '300', type: 0, allow: String(P.SendMessages), deny: '0' });
  i = d.interacao(STAFF); await comando.execute(i);
  assert.match(texto(i), /Atualizei.*atualizei/); assert.equal(d.mensagens.get(canal.id).length, 1); assert.equal(d.canais().length, 7);
  assert.ok(!pode('300', P.SendMessages));

  // botões: liga, desliga, vários ao mesmo tempo. O código dos botões não guarda nada na memória: vale depois de reiniciar
  const { handleComponent } = require('../src/combat/components');
  const clicar = async id => { const x = d.interacao(U, { customId: `av:${id}` }); await handleComponent(x); return x; };
  const tem = () => d.cargosDe(U).map(r => A.AVISOS[r.at(-1)].id).sort();
  i = await clicar('leaks'); assert.deepEqual(tem(), ['leaks']); assert.match(texto(i), /Agora você recebe \*\*Leaks/); assert.match(texto(i), /👀 \*\*Leaks/); assert.equal(i.respostas[0][1].flags, 64, 'só quem clicou vê');
  i = await clicar('jornal'); assert.deepEqual(tem(), ['jornal', 'leaks']); assert.match(texto(i), /Jornal.*Leaks/);
  i = await clicar('leaks'); assert.deepEqual(tem(), ['jornal']); assert.match(texto(i), /não recebe mais \*\*Leaks/); assert.ok(!texto(i).includes('👀'));
  d.atraso = 5; await Promise.all([clicar('trocas'), clicar('eventos'), clicar('trocas')]); d.atraso = 0;
  assert.deepEqual(tem(), ['eventos', 'jornal'], 'cliques juntos: um de cada vez, sem perder cargo');
  await clicar('eventos'); i = await clicar('jornal'); assert.match(texto(i), /sem nenhum aviso/);
  d.falhar = m => m === 'PUT'; i = await clicar('leaks'); assert.match(texto(i), /não deixou/); d.falhar = null; assert.deepEqual(tem(), []);

  // cargo que falta, repetido, de staff ou acima do bot: não entra no painel, e a staff fica sabendo
  const ruim = servidor(s => {
    const [jornal, trocas, avisos, leaks, ...resto] = cargosDeAviso();
    return { ...s, canais: canais().filter(x => x.id !== '10'), cargos: [avisos, ...s.cargos.slice(0, 2), { ...trocas }, { ...trocas, id: '599', name: 'trocas' }, { ...leaks, permissions: P.ManageMessages }, ...resto] };
  });
  i = ruim.interacao(STAFF); await comando.execute(i);
  for (const t of [/Não achei o cargo \*\*Jornal/, /Há 2 parecidos com o cargo \*\*Trocas/, /Avisos.*acima do cargo do bot/, /Leaks.*permissão de staff/, /Não achei o canal \*\*Boas-Vindas/]) assert.match(texto(i), t);
  const lista = [...ruim.mensagens.values()][0][0].components[0].components.filter(x => x.type === 1).flatMap(r => r.components).map(b => b.custom_id);
  assert.deepEqual(lista, ['av:eventos', 'av:atualizacoes', 'av:sorteios']);
  for (const id of ['jornal', 'trocas', 'avisos', 'leaks']) { const x = ruim.interacao(U, { customId: `av:${id}` }); await handleComponent(x); assert.match(texto(x), /Mostre isto para a staff/); }
  assert.deepEqual(ruim.cargosDe(U), []);

  // sem a categoria, não cria nada
  const sem = servidor(s => ({ ...s, canais: [] })); i = sem.interacao(STAFF); await comando.execute(i);
  assert.match(texto(i), /Não achei a categoria \*\*Recepção/); assert.equal(sem.canais().length, 0);
  console.log('avisos: tudo certo'); process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
