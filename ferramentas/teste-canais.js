// Teste do /arrumarcanais com um Discord de mentira: node ferramentas/teste-canais.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.CANAIS_ARQUIVO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'canais-')), 'copia.json');
process.env.MERITOS_FILE = path.join(path.dirname(process.env.CANAIS_ARQUIVO), 'meritos.json');
const { PermissionFlagsBits: P } = require('discord.js');
const { criar, G, BOT } = require('./discord-falso');
const C = require('../src/canais');
const comando = require('../commands/arrumarcanais');
const { handleComponent } = require('../src/combat/components');

const ADM = '100000000000000001', MOD = '100000000000000002', JOGADOR = '100000000000000003', ESCRITOR = '100000000000000004', OUTRO_BOT = '100000000000000005';
const o = (id, allow, deny = 0n, type = 0) => ({ id, type, allow: String(allow), deny: String(deny) });
const V = P.ViewChannel, E = P.SendMessages;
const cargos = (tirar = []) => [
  { id: '300', name: 'Admin', permissions: P.Administrator }, { id: '301', name: '-ˏˋ 🤖「𝔅ot Oficial」' }, { id: '302', name: 'Bot' }, { id: '303', name: 'Moderador', permissions: P.ManageMessages },
  { id: '304', name: 'Registrado' }, { id: '305', name: 'Jornalista' }, { id: '306', name: 'MEE6', managed: true, tags: { bot_id: OUTRO_BOT } },
].filter(c => !tirar.includes(c.id));
const nomes = ['│・👋〃：𝔅oas-𝔙indas', '𝔖aídas', 'sistema-site', '📜-regras', 'avisos', '𝕰ventos', 'sorteios', 'leaks', 'atualizações', 'formulário-staff', 'boosts', 'recompensa-boost', 'loja-paga', 'parcerias', 'franquia-nexus', 'guias-da-comunidade', '𝒜valiar-𝔉icha', 'edital', 'aprovados'];
const canais = () => [
  { id: '1', name: 'Recepção', type: 4 },
  { id: '20', name: '╭───・王・───╮', parent_id: '1' }, { id: '21', name: '╰━━・魔・━━╯', type: 2, parent_id: '1', permission_overwrites: [o(G, 0n, V), o('304', V | E)] },
  { id: '22', name: '╭──・魔法・──╮', parent_id: '1' }, { id: '23', name: '│・💬〃：chat-geral', parent_id: '1' }, { id: '24', name: 'avisos-do-rp', parent_id: '1', permission_overwrites: [o('304', E)] },
  ...nomes.map((name, i) => ({ id: String(40 + i), name, parent_id: '1' })),
].map(c => ({ ...c, permission_overwrites: c.permission_overwrites ?? {
  43: [o(G, V, 0n), o('304', E | P.AddReactions), o('303', 0n, E)], // regras: registrados falavam, moderador não
  44: [o('305', E), o('306', E), o(ESCRITOR, E, 0n, 1), o(MOD, E, 0n, 1)], // avisos: um cargo, um bot e duas pessoas com permissão própria
  56: [o(G, 0n, V), o('303', V)], // avaliar-ficha: escondido
}[c.id] ?? [] }));
const servidor = (tirar, mudar = x => x) => criar({ cargos: cargos(tirar), canais: mudar(canais()), bot: { cargos: ['301'] },
  membros: { [ADM]: ['300'], [MOD]: ['303'], [JOGADOR]: ['304'], [ESCRITOR]: ['304', '305'], [OUTRO_BOT]: ['306'] } });
const texto = i => i.respostas.map(r => r[2]).join('\n');
const botao = (i, rotulo) => i.respostas.flatMap(r => (r[1]?.components ?? []).flatMap(c => c.toJSON().components)).filter(c => c.type === 1).flatMap(r => r.components).find(b => b.label === rotulo)?.custom_id;

(async () => {
  for (const [nome, certo] of [['╭───・王・───╮', 'sim'], ['─────王─────', 'sim'], ['ーーー魔ーーー', 'sim'], ['--🍀-王-🍀--', 'sim'], ['╭──魔法──╮', 'parecido'], ['─────', 'parecido'], ['王', 'parecido'], ['│・王・chat', null], ['geral', null]]) assert.equal(C.enfeite(nome), certo, nome);

  const d = servidor();
  // a conta de permissões do próprio discord.js: a pessoa pode mesmo fazer isso no canal?
  const pode = (quem, canal, p) => { const c = d.guild.channels.cache.get(canal), m = d.guild.members.cache.get(quem); return c.permissionsFor(m).has(p); };
  const todos = [ADM, MOD, JOGADOR, ESCRITOR, OUTRO_BOT], ids = canais().filter(c => c.type !== 4).map(c => c.id);
  const foto = p => JSON.stringify(todos.map(q => ids.map(c => pode(q, c, p))));
  const [viaAntes, reagiaAntes, escreviaAntes] = [foto(V), foto(P.AddReactions), foto(E)];
  const cruAntes = JSON.stringify(ids.map(id => d.canal(id).permission_overwrites));
  const rodar = async (quem, desfazer = null) => { const i = d.interacao(quem, { options: { getBoolean: () => desfazer } }); await comando.execute(i); return i; };
  const clicar = async (quem, customId) => { const i = d.interacao(quem, { customId }); await handleComponent(i); return i; };

  let i = await rodar(JOGADOR); assert.match(texto(i), /Só a staff/);
  i = await rodar(ADM);
  assert.match(texto(i), /Nestes \*\*21\*\* canais/); assert.match(texto(i), /enfeite \(2\)/); assert.match(texto(i), /lista \(19\)/);
  assert.match(texto(i), /<#43> · perde a escrita: <@&304>/); assert.match(texto(i), new RegExp(`<#44> · perde a escrita: <@&305> <@${ESCRITOR}>`)); assert.match(texto(i), /魔法.*não mexo/);
  assert.match(texto(i), /Continuam escrevendo:\*\* <@&300> <@&303> <@&301> <@&302>/);
  assert.ok(d.pedidos.every(p => p[0] === 'GET') && !fs.existsSync(process.env.CANAIS_ARQUIVO), 'só mostrar não muda nada');

  const confirmar = botao(i, 'Confirmar');
  assert.match(texto(await clicar(JOGADOR, confirmar)), /Só a staff/);
  assert.match(texto(await clicar(ADM, 'ac:nao')), /Nenhum canal mudou/);
  // mudou algo no servidor depois da lista: não aplica
  const canal45 = d.canal('45').permission_overwrites; d.canal('45').permission_overwrites = [o('305', E)];
  assert.match(texto(await clicar(ADM, confirmar)), /não mexi em nada/); d.canal('45').permission_overwrites = canal45;
  assert.ok(d.pedidos.every(p => p[0] === 'GET'));

  i = await clicar(ADM, confirmar); assert.match(texto(i), /Pronto: 21 canais/);
  const fechados = ids.filter(id => !['22', '23', '24'].includes(id));
  for (const id of fechados) for (const p of [E, P.CreatePublicThreads, P.CreatePrivateThreads, P.SendMessagesInThreads]) {
    for (const q of [JOGADOR, ESCRITOR]) assert.ok(!pode(q, id, p), `${q} em ${id}`);
    for (const q of [ADM, MOD, BOT]) assert.ok(pode(q, id, p), `${q} em ${id}`);
  }
  assert.ok(pode(OUTRO_BOT, '44', E), 'bot com permissão própria no canal continua'); assert.ok(!pode(OUTRO_BOT, '45', E));
  for (const id of ['22', '23', '24']) assert.ok(pode(JOGADOR, id, E), `${id} não é da lista`);
  assert.equal(foto(V), viaAntes, 'quem enxerga não mudou'); assert.equal(foto(P.AddReactions), reagiaAntes, 'reações não mudaram');
  i = await rodar(ADM); assert.match(texto(i), /já estão certos/);

  // canal da lista que chegou depois: entra na cópia sem trocar o que já estava guardado
  const guardado = JSON.parse(fs.readFileSync(process.env.CANAIS_ARQUIVO, 'utf8'));
  d.canal('43').permission_overwrites.push(o('305', E)); i = await rodar(ADM); assert.match(texto(i), /Nestes \*\*1\*\*/); await clicar(ADM, botao(i, 'Confirmar'));
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.CANAIS_ARQUIVO, 'utf8')), guardado);

  // desfazer: a escrita volta; quem enxerga fica como está AGORA. Se um canal falhar, continua guardado
  i = await rodar(ADM, true); assert.match(texto(i), /Desfazer/); const volta = botao(i, 'Confirmar');
  d.falhar = (m, c) => m === 'PATCH' && c.endsWith('/43'); i = await clicar(ADM, volta); d.falhar = null;
  assert.match(texto(i), /20 canais voltaram/); assert.match(texto(i), /Não consegui em 1/); assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(process.env.CANAIS_ARQUIVO, 'utf8'))), ['43']);
  const esconder = d.canal('43').permission_overwrites.find(x => x.id === G); esconder.allow = '0'; esconder.deny = String(BigInt(esconder.deny) | V);
  i = await rodar(ADM, true); await clicar(ADM, botao(i, 'Confirmar'));
  assert.ok(!pode(JOGADOR, '43', V), 'canal escondido depois continua escondido');
  const agora = d.canal('43').permission_overwrites.find(x => x.id === G); agora.allow = String(V); agora.deny = '0';
  await d.guild.channels.fetch();
  assert.equal(foto(E), escreviaAntes, 'escrita igual à de antes');
  const semOrdem = s => JSON.stringify(JSON.parse(s).map(l => l.map(x => JSON.stringify([x.id, x.type, x.allow, x.deny])).sort()));
  assert.equal(semOrdem(JSON.stringify(ids.map(id => d.canal(id).permission_overwrites))), semOrdem(cruAntes), 'permissões idênticas às de antes');
  assert.match(texto(await rodar(ADM, true)), /nada para desfazer/);

  // sem um dos cargos de bot, ou com canal faltando ou repetido
  const s1 = servidor(['302']); i = s1.interacao(ADM, { options: { getBoolean: () => null } }); await comando.execute(i); assert.match(texto(i), /Não achei o cargo \*\*Bot\*\*/); assert.ok(!botao(i, 'Confirmar'));
  const s2 = servidor([], l => [...l.filter(c => c.id !== '57'), { id: '99', name: 'LEAKS' }]); i = s2.interacao(ADM, { options: { getBoolean: () => null } }); await comando.execute(i);
  assert.match(texto(i), /Não achei o canal \*\*Edital/); assert.match(texto(i), /Há 2 parecidos com o canal \*\*Leaks/); assert.match(texto(i), /Nestes \*\*19\*\*/);
  // servidor grande: a lista vem em várias mensagens, e só a última tem os botões
  const s3 = servidor([], l => [...l, ...Array.from({ length: 200 }, (_, n) => ({ id: `7000000000000000${100 + n}`, name: '──王──' }))]); i = s3.interacao(ADM, { options: { getBoolean: () => null } }); await comando.execute(i);
  const envios = i.respostas.filter(r => ['editReply', 'followUp'].includes(r[0])); assert.ok(envios.length > 1); assert.deepEqual(envios.map(r => r[2].includes('Confirmar')), envios.map((_, n) => n === envios.length - 1));
  assert.ok(envios.every(r => r[1].components[0].toJSON().components.reduce((n, c) => n + (c.content?.length ?? 0), 0) <= 4000));
  console.log('canais: tudo certo'); process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
