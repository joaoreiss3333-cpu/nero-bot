// Configura no Discord quem vê cada canal do mapa, a partir de src/viagem/lugares.js: os canais de um lugar só aparecem
// para o cargo "Em X", e o canal do caminho só para o cargo "Caminho X" (a staff vê tudo). Fala direto com a API, sem ligar outro bot.
//   node ferramentas/permissoes-viagem.js            mostra o que mudaria, sem mexer em nada
//   node ferramentas/permissoes-viagem.js --aplicar  guarda as permissões de agora em data/permissoes-viagem.json e aplica
//   node ferramentas/permissoes-viagem.js --desfazer devolve as permissões guardadas
// Aplicar só depois de o bot estar no ar com o /viajar: é ele que põe os cargos em quem tem ficha.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { REST, Routes, PermissionFlagsBits: P } = require('discord.js');
const { LUGARES } = require('../src/viagem/lugares');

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
  const ehTopoOuFim = /^[╭╰]/u.test(canal.name);
  if (canal.id === MUNDO_ABERTO || canal.parent_id === MUNDO_ABERTO) {
    const dono = lugares.find(l => l.canais?.includes(canal.id));
    if (dono) return [dono.em];
    return canal.id === MUNDO_ABERTO || ehTopoOuFim ? lugares.filter(l => l.canais).map(l => l.em) : [];
  }
  if (canal.id === LOCAIS_DO_MAPA || canal.parent_id === LOCAIS_DO_MAPA) {
    const dono = lugares.find(l => l.caminho === canal.id);
    if (dono) return [dono.caminhoCargo];
    return canal.id === LOCAIS_DO_MAPA || ehTopoOuFim ? lugares.map(l => l.caminhoCargo) : []; // os separadores do meio somem
  }
  const dono = lugares.find(l => l.categoria && (l.categoria === canal.id || l.categoria === canal.parent_id));
  return dono ? [dono.em] : null;
}

// As permissões de agora + a nossa regra de "ver canal" (o resto do que a staff configurou continua)
function novasPermissoes(canal, guildId, cargos) {
  const mapa = new Map((canal.permission_overwrites ?? []).map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }]));
  const pegar = id => { if (!mapa.has(id)) mapa.set(id, { id, type: 0, allow: 0n, deny: 0n }); return mapa.get(id); };
  const doMapa = new Set(lugares.flatMap(l => [l.em, l.caminhoCargo]));
  for (const id of doMapa) if (mapa.has(id)) mapa.get(id).allow &= ~P.ViewChannel; // uma configuração antiga não sobra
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
  const cargos = Object.fromEntries((await rest.get(Routes.guildRoles(guildId))).map(r => [r.id, r.name]));

  const erros = [...lugares.flatMap(l => [l.em, l.caminhoCargo]), ...STAFF].filter(id => !cargos[id]).map(id => `cargo ${id} não existe`);
  for (const id of lugares.flatMap(l => [l.caminho, l.entrada, l.categoria, ...(l.canais ?? [])]).filter(Boolean)) if (!canais.some(c => c.id === id)) erros.push(`canal ${id} não existe`);
  if (erros.length) throw new Error(erros.join('\n'));

  const plano = canais.map(c => ({ c, cargos: quemVe(c) })).filter(p => p.cargos)
    .map(p => ({ ...p, novas: novasPermissoes(p.c, guildId, p.cargos) }));
  const mudam = plano.filter(p => !igual(p.c.permission_overwrites, p.novas));
  for (const { c, cargos: ids } of plano) console.log(`${c.type === 4 ? '\n# ' : '  '}${c.name}  →  ${ids.length > 2 ? `${ids.length} cargos` : ids.map(id => cargos[id]).join(', ') || '(só a staff)'}`);
  console.log(`\n${plano.length} canais e categorias do mapa, ${mudam.length} para mudar.`);
  if (!aplicar) return console.log('Nada foi alterado. Para valer: --aplicar');

  const faltam = await semCargo(guildId);
  if (faltam.length) throw new Error(`${faltam.length} jogador(es) com ficha ainda sem cargo de lugar: ligue o bot com o /viajar antes, senão eles ficam sem canal nenhum.`);
  if (!fs.existsSync(COPIA)) fs.writeFileSync(COPIA, JSON.stringify(plano.map(p => ({ id: p.c.id, name: p.c.name, permission_overwrites: p.c.permission_overwrites ?? [] })), null, 2));
  for (const { c, novas } of mudam) await rest.patch(Routes.channel(c.id), { body: { permission_overwrites: novas }, ...MOTIVO });
  console.log(`Pronto: ${mudam.length} canais configurados. Para voltar atrás: --desfazer`);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });
module.exports = { quemVe, novasPermissoes };
