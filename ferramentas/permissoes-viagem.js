// Configura no Discord quem vê cada canal do mapa, a partir de src/viagem/lugares.js: os canais de um lugar só aparecem
// para o cargo "Em X", e o canal do caminho só para o cargo "Caminho X" (a staff vê tudo). Fala direto com a API, sem ligar outro bot.
//   node ferramentas/permissoes-viagem.js            mostra o que mudaria, sem mexer em nada
//   node ferramentas/permissoes-viagem.js --aplicar  guarda as permissões de agora em data/permissoes-viagem.json e aplica
//   node ferramentas/permissoes-viagem.js --desfazer devolve as permissões guardadas
// Nos CTs dos esquadrões a regra é mais dura: além da staff e dos bots, só o cargo "Em" do CT enxerga (o cargo do esquadrão,
// o do capitão e o do vice perdem o "Ver canal"). Sala de CT que já era mais fechada que a categoria fica como está.
// Aplicar só depois de o bot estar no ar com o /viajar: é ele que põe os cargos em quem tem ficha.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { REST, Routes, PermissionFlagsBits: P } = require('discord.js');
const { LUGARES } = require('../src/viagem/lugares');
const merits = require('../src/merits/store');
const { chave } = require('../src/nomes');

const COPIA = path.join(__dirname, '..', 'data', 'permissoes-viagem.json');
const FICHAS = path.join(__dirname, '..', 'data', 'players.json');
const MUNDO_ABERTO = '1579944848415260712';
const LOCAIS_DO_MAPA = '1585053008914555032';
// Da staff, só Moderador precisa entrar aqui: Dono e Admin são administradores e já veem tudo (decisão de João)
const STAFF = ['1580694027236282429'];
const MOTIVO = { reason: 'Sistema de viagem (/viajar)' };

const rest = new REST().setToken(process.env.DISCORD_TOKEN ?? '');
const lugares = Object.values(LUGARES);

// Cargos que enxergam o canal (além da staff), ou null se o canal não é do mapa
function quemVe(canal) {
  const caminho = lugares.find(l => l.caminho === canal.id); // em qualquer categoria
  if (caminho) return [caminho.caminhoCargo];
  const ehTopoOuFim = /^[╭╰]/u.test(canal.name);
  if (canal.id === MUNDO_ABERTO || canal.parent_id === MUNDO_ABERTO) {
    const dono = lugares.find(l => l.canais?.includes(canal.id));
    if (dono) return [dono.em];
    return canal.id === MUNDO_ABERTO || ehTopoOuFim ? lugares.filter(l => l.canais).map(l => l.em) : [];
  }
  if (canal.id === LOCAIS_DO_MAPA || canal.parent_id === LOCAIS_DO_MAPA) {
    return canal.id === LOCAIS_DO_MAPA || ehTopoOuFim ? lugares.map(l => l.caminhoCargo) : []; // os separadores do meio somem
  }
  const dono = lugares.find(l => l.categoria && (l.categoria === canal.id || l.categoria === canal.parent_id));
  return dono ? [dono.em] : null;
}

// O CT de um canal (as salas, a categoria e o caminho), ou null
const ctDoCanal = canal => lugares.find(l => l.esquadrao && [canal.id, canal.parent_id].some(id => id && (id === l.categoria || id === l.caminho))) ?? null;

// O cargo de cada esquadrão: o ligado em /estrelas configurar esquadrao ou, sem isso, o que tem o nome dele. { idDoEsquadrao: idDoCargo }
function cargosDosEsquadroes(roles) {
  return Object.fromEntries(merits.SQUADS.map(s => {
    const ligado = roles.find(r => r.id === merits.squadConfig(s.id).roleId);
    const iguais = roles.filter(r => chave(r.name) === chave(s.name));
    return [s.id, ligado?.id ?? (iguais.length === 1 ? iguais[0].id : null)];
  }));
}

// Alguém com esses cargos enxerga o canal? (a conta do Discord: @everyone, depois o que os cargos negam, depois o que permitem)
function enxerga(canal, ids, guildId) {
  const os = canal.permission_overwrites ?? [];
  const tem = (o, campo) => !!(BigInt(o?.[campo] ?? 0) & P.ViewChannel);
  const todos = os.find(o => o.id === guildId), meus = os.filter(o => ids.includes(o.id));
  if (meus.some(o => tem(o, 'allow'))) return true;
  return !meus.some(o => tem(o, 'deny')) && (tem(todos, 'allow') || !tem(todos, 'deny'));
}

// Sala de CT mais fechada que a categoria: quem é do esquadrão e está no CT não entra nela (ex.: só o capitão). Abrir para o
// cargo "Em" mostraria a sala a todo o esquadrão, então ela fica como está. Igual à categoria não conta como fechada.
function ehFechado(canal, categoria, guildId, ct, cargoEsquadrao) {
  if (!categoria || canal.id === categoria.id || canal.parent_id !== ct.categoria) return false;
  const ver = c => JSON.stringify((c.permission_overwrites ?? []).map(o => [o.id, String(BigInt(o.allow) & P.ViewChannel), String(BigInt(o.deny) & P.ViewChannel)])
    .filter(([, a, d]) => a !== '0' || d !== '0').sort());
  return !enxerga(canal, [ct.em, cargoEsquadrao], guildId) && ver(canal) !== ver(categoria);
}

// Junta à cópia guardada os canais que ainda não estavam nela. O que já estava não muda: é o de antes da primeira vez.
function juntarCopia(guardada, plano) {
  const tem = new Set(guardada.map(c => c.id));
  return [...guardada, ...plano.filter(p => !tem.has(p.c.id)).map(p => ({ id: p.c.id, name: p.c.name, permission_overwrites: p.c.permission_overwrites ?? [] }))];
}

// As permissões de agora + a nossa regra de "ver canal" (o resto do que a staff configurou continua).
// `manter` (só nos CTs): ids dos bots. Com ele, ninguém além de `cargos`, da staff e dos bots continua vendo.
function novasPermissoes(canal, guildId, cargos, manter = null) {
  const mapa = new Map((canal.permission_overwrites ?? []).map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }]));
  const pegar = id => { if (!mapa.has(id)) mapa.set(id, { id, type: 0, allow: 0n, deny: 0n }); return mapa.get(id); };
  const doMapa = new Set(lugares.flatMap(l => [l.em, l.caminhoCargo]));
  for (const id of doMapa) if (mapa.has(id)) mapa.get(id).allow &= ~P.ViewChannel; // uma configuração antiga não sobra
  if (manter) for (const o of mapa.values()) if (!manter.has(o.id)) o.allow &= ~P.ViewChannel;
  const todos = pegar(guildId);
  todos.allow &= ~P.ViewChannel; todos.deny |= P.ViewChannel;
  for (const id of [...cargos, ...STAFF]) { const o = pegar(id); o.allow |= P.ViewChannel; o.deny &= ~P.ViewChannel; }
  return [...mapa.values()].filter(o => o.allow || o.deny).map(o => ({ ...o, allow: String(o.allow), deny: String(o.deny) }));
}
const igual = (a, b) => { const k = l => JSON.stringify(l.map(o => [o.id, o.type, String(o.allow), String(o.deny)]).sort()); return k(a ?? []) === k(b); };

async function semCargo(guildId) {
  const fichas = Object.entries(JSON.parse(fs.readFileSync(FICHAS, 'utf8'))).filter(([, p]) => p.name).map(([id]) => id);
  const doMapa = new Set(lugares.flatMap(l => [l.em, l.caminhoCargo]));
  const faltam = [];
  for (const id of fichas) {
    const m = await rest.get(Routes.guildMember(guildId, id)).catch(err => { if (err.status === 404) return null; throw err; }); // 404: saiu do servidor
    if (m && !m.roles.some(r => doMapa.has(r))) faltam.push(id);
  }
  return faltam;
}

async function main() {
  const aplicar = process.argv.includes('--aplicar'), desfazer = process.argv.includes('--desfazer');
  if (desfazer) {
    const antes = JSON.parse(fs.readFileSync(COPIA, 'utf8'));
    for (const c of antes) await rest.patch(Routes.channel(c.id), { body: { permission_overwrites: c.permission_overwrites }, ...MOTIVO });
    fs.renameSync(COPIA, `${COPIA}.desfeito-${Date.now()}`); // o próximo --aplicar guarda uma cópia nova
    return console.log(`Permissões de ${antes.length} canais devolvidas.`);
  }
  const { guild_id: guildId } = await rest.get(Routes.channel(LOCAIS_DO_MAPA));
  const canais = await rest.get(Routes.guildChannels(guildId));
  const roles = await rest.get(Routes.guildRoles(guildId));
  const cargos = Object.fromEntries(roles.map(r => [r.id, r.name]));
  const esquadroes = cargosDosEsquadroes(roles);

  const erros = [...lugares.flatMap(l => [l.em, l.caminhoCargo]), ...STAFF].filter(id => !cargos[id]).map(id => `cargo ${id} não existe`);
  for (const id of lugares.flatMap(l => [l.caminho, l.entrada, l.categoria, ...(l.canais ?? [])]).filter(Boolean)) if (!canais.some(c => c.id === id)) erros.push(`canal ${id} não existe`);
  for (const l of lugares) if (l.esquadrao && !esquadroes[l.esquadrao]) erros.push(`não sei qual é o cargo do esquadrão do ${l.nome}: ligue em /estrelas configurar esquadrao`);
  if (erros.length) throw new Error(erros.join('\n'));

  // Bots que hoje enxergam os CTs continuam enxergando: os cargos de bot e as permissões dadas direto a um bot
  const bots = new Set(roles.filter(r => r.tags?.bot_id || ['bot', 'botoficial'].includes(chave(r.name))).map(r => r.id));
  const diretos = new Set(canais.filter(ctDoCanal).flatMap(c => (c.permission_overwrites ?? []).filter(o => o.type === 1).map(o => o.id)));
  for (const id of diretos) if ((await rest.get(Routes.user(id)).catch(() => null))?.bot) bots.add(id);

  const doMapa = canais.map(c => ({ c, ct: ctDoCanal(c), cargos: quemVe(c) })).filter(p => p.cargos);
  const fechado = p => p.ct && ehFechado(p.c, canais.find(c => c.id === p.c.parent_id), guildId, p.ct, esquadroes[p.ct.esquadrao]);
  const fechados = doMapa.filter(fechado);
  const plano = doMapa.filter(p => !fechados.includes(p)).map(p => ({ ...p, novas: novasPermissoes(p.c, guildId, p.cargos, p.ct ? bots : null) }));
  const mudam = plano.filter(p => !igual(p.c.permission_overwrites, p.novas));
  for (const { c, cargos: ids } of plano) console.log(`${c.type === 4 ? '\n# ' : '  '}${c.name}  →  ${ids.length > 2 ? `${ids.length} cargos` : ids.map(id => cargos[id]).join(', ') || '(só a staff)'}`);
  if (fechados.length) console.log(`\n⚠ Salas de CT mais fechadas que a categoria: ficam como estão.\n${fechados.map(p => `  ${p.c.name} (${p.ct.nome})`).join('\n')}`);
  console.log(`\n${plano.length} canais e categorias do mapa, ${mudam.length} para mudar.`);
  if (!aplicar) return console.log('Nada foi alterado. Para valer: --aplicar');

  const faltam = await semCargo(guildId);
  if (faltam.length) throw new Error(`${faltam.length} jogador(es) com ficha ainda sem cargo de lugar: ligue o bot com o /viajar antes, senão eles ficam sem canal nenhum.`);
  const guardada = fs.existsSync(COPIA) ? JSON.parse(fs.readFileSync(COPIA, 'utf8')) : [];
  fs.writeFileSync(`${COPIA}.tmp`, JSON.stringify(juntarCopia(guardada, plano), null, 2));
  fs.renameSync(`${COPIA}.tmp`, COPIA); // troca de uma vez: uma queda no meio não estraga a cópia
  for (const { c, novas } of mudam) await rest.patch(Routes.channel(c.id), { body: { permission_overwrites: novas }, ...MOTIVO });
  console.log(`Pronto: ${mudam.length} canais configurados. Para voltar atrás: --desfazer`);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });
module.exports = { quemVe, novasPermissoes, ctDoCanal, ehFechado, juntarCopia, cargosDosEsquadroes };
