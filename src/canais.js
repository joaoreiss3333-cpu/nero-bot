// Quem pode escrever em um canal. Só mexe em escrever e criar tópico, nunca em quem enxerga.
const { PermissionFlagsBits: P } = require('discord.js');

const ESCREVER = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads;

// As permissões do canal com a escrita só para `podem` (Map: id → tipo, 0 cargo, 1 pessoa). O resto de cada permissão continua igual.
function travarEscrita(permissoes, todosId, podem) {
  const mapa = new Map(permissoes.map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }]));
  const pegar = (id, type = 0) => { if (!mapa.has(id)) mapa.set(id, { id, type, allow: 0n, deny: 0n }); return mapa.get(id); };
  for (const o of mapa.values()) if (!podem.has(o.id)) o.allow &= ~ESCREVER;
  pegar(todosId).deny |= ESCREVER;
  for (const [id, type] of podem) { const o = pegar(id, type); o.allow |= ESCREVER; o.deny &= ~ESCREVER; }
  return [...mapa.values()].filter(o => o.allow || o.deny);
}

// As permissões de agora de um canal do discord.js, no formato de travarEscrita
const permissoesDe = canal => [...canal.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));

module.exports = { ESCREVER, travarEscrita, permissoesDe };
