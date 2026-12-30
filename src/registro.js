// Cargos de registro no Discord. Cada membro do servidor fica com "Sem Registro" até a staff aprovar a ficha; depois, com
// "Registrado" no lugar. A mesma conferência acerta o cargo do lugar do mapa (viagem/viagem.js) e, por último, os separadores
// entre os grupos de cargos (src/separadores.js). Ela roda quando o bot liga, quando alguém entra e quando os cargos de alguém mudam.
// Só funciona no servidor que tem um cargo com "Sem Registro" no nome (o bot cria o "Registrado" se faltar). Para criar
// os cargos num servidor novo, a staff usa /cargosregistro uma vez (createRoles).
// Quem entra no servidor, ou tem os cargos trocados à mão, só é conferido na hora se o "Server Members Intent" estiver ligado no portal do Discord
// (discord.com/developers → o bot → Bot). Desligado, o bot liga do mesmo jeito e só troca os cargos de quem tem ficha.
const { Events, GatewayIntentBits, IntentsBitField, PermissionFlagsBits, REST, Routes } = require('discord.js');
const { allProfiles } = require('./combat/profiles');
const { naoEntrega } = require('./nomes');
const { criarFila } = require('./fila');
const { isSeparator, listaDe, acertarSeparadores, problemasDosSeparadores } = require('./separadores');

const SEPARATOR_NAME = '🍀═══•⊰♣⊱•═══🍀';
const REGISTERED_NAME = '-ˏˋ ✅ ⁺₊°「Registrado」';
const REGISTERED_COLOR = 0x3ba55d;
const UNREGISTERED_NAME = '-ˏˋ ❌ ⁺₊°「Sem Registro」';
const UNREGISTERED_COLOR = 0x9b0000;
const SEPARATOR_COLOR = 0xc4c9ce;
const REASON = 'Cargos de registro (ficha)';

const plain = text => text.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const isUnregistered = role => /sem\s*registro/.test(plain(role.name));
const isRegistered = role => !isUnregistered(role) && /registrad[oa]/.test(plain(role.name));
const hasFicha = userId => !!allProfiles()[userId]?.name; // ficha aprovada (a mesma regra do fichaGate.js)

const warned = new Set();
const warnOnce = (key, msg) => { if (!warned.has(key)) console.warn(`[registro] ${msg}`); warned.add(key); };

// O portal do Discord liberou a lista de membros para o bot? (flags GATEWAY_GUILD_MEMBERS ou _LIMITED)
async function membersIntentAllowed(token) {
  try {
    const app = await new REST().setToken(token).get(Routes.currentApplication());
    return !!(app.flags & ((1 << 14) | (1 << 15)));
  } catch {
    return false;
  }
}

// Liga o intent de membros no client antes do login, se o portal permitir
async function enableMembersIntent(client, token) {
  if (!(await membersIntentAllowed(token))) {
    console.log('[registro] "Server Members Intent" desligado no portal do Discord: quem entrar no servidor não recebe os cargos na hora.');
    return false;
  }
  client.options.intents = new IntentsBitField([...client.options.intents, GatewayIntentBits.GuildMembers]).freeze();
  return true;
}

// Os cargos do servidor: "Sem Registro", "Registrado" (criado se faltar) e a lista inteira, em ordem. Null se o servidor não usa registro.
const creating = new Map();
async function layout(guild) {
  // Relê os cargos: a posição guardada na memória fica velha depois de criar ou reordenar, e um separador parecia
  // estar acima do cargo do bot (e era pulado)
  await guild.roles.fetch();
  const unregistered = guild.roles.cache.find(isUnregistered);
  if (!unregistered) return null;
  const me = guild.members.me ?? await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    warnOnce(`perm:${guild.id}`, `Sem a permissão "Gerenciar cargos" em ${guild.name}: os cargos de registro não são trocados.`);
    return null;
  }
  let registered = guild.roles.cache.find(isRegistered);
  if (!registered) {
    if (!creating.has(guild.id)) {
      creating.set(guild.id, guild.roles.create({
        name: REGISTERED_NAME, colors: { primaryColor: REGISTERED_COLOR }, permissions: [], hoist: false, mentionable: false,
        position: unregistered.position, reason: REASON,
      }).finally(() => creating.delete(guild.id)));
    }
    registered = await creating.get(guild.id);
  }
  for (const role of [unregistered, registered]) if (naoEntrega(role)) warnOnce(`cargo:${role.id}`, `${guild.name}: ${naoEntrega(role)}`);
  const list = listaDe(guild);
  for (const p of problemasDosSeparadores(list)) warnOnce(`sep:${guild.id}:${p}`, `${guild.name}: ${p}`);
  return { unregistered, registered, list };
}

// Deixa os cargos de um membro certos: Sem Registro ou Registrado, o lugar do mapa e os separadores. Retorna true se mudou algo.
const oneAtATime = criarFila(); // a mesma pessoa pode ser pedida de dois lugares ao mesmo tempo (botão e troca de cargos)
function syncMember(member, roles) {
  if (member.user.bot || !roles) return Promise.resolve(false);
  return oneAtATime(member.id, async () => {
    const [want, drop] = hasFicha(member.id) ? [roles.registered, roles.unregistered] : [roles.unregistered, roles.registered];
    let changed = false;
    if (!member.roles.cache.has(want.id) && !naoEntrega(want)) { await member.roles.add(want.id, REASON); changed = true; }
    if (member.roles.cache.has(drop.id) && drop.editable) { await member.roles.remove(drop.id, REASON); changed = true; }
    try {
      if (await require('./viagem/viagem').sincronizarMembro(member)) changed = true; // o cargo do lugar do mapa onde ele está (/viajar)
    } catch (err) {
      console.error(`[registro] Lugar do mapa de ${member.id}:`, err.message);
      changed = true; // pode ter parado no meio
    }
    // Os separadores dependem de todos os outros cargos: se algum mudou, relê os de agora
    const now = changed ? await member.guild.members.fetch({ user: member.id, force: true }) : member;
    return (await acertarSeparadores(now, roles.list)) || changed;
  });
}

// Depois de aprovar ou apagar uma ficha, ou de o bot mexer nos cargos de alguém. Nunca lança erro (só registra no console).
async function refreshMember(guild, userId) {
  try {
    if (!guild) return;
    const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null); // com os cargos de agora
    if (member) await syncMember(member, await layout(guild));
  } catch (err) {
    console.error('[registro] Não consegui trocar os cargos:', err.message);
  }
}

// Ao ligar: arruma os cargos de todo mundo (sem o intent, só de quem tem ficha)
async function syncGuild(guild, withMembers) {
  const roles = await layout(guild);
  if (!roles) return;
  const members = withMembers
    ? [...(await guild.members.fetch()).values()]
    : (await Promise.all(Object.keys(allProfiles()).filter(hasFicha).map(id => guild.members.fetch(id).catch(() => null)))).filter(Boolean);
  let changed = 0;
  for (const member of members) {
    if (await syncMember(member, roles).catch(err => console.error(`[registro] ${member.user.tag}:`, err.message))) changed++;
  }
  console.log(`[registro] ${guild.name}: cargos conferidos de ${members.length} membro(s), ${changed} ajustado(s).`);
}

// /cargosregistro: cria o que faltar (separador, Sem Registro, Registrado, separador), deixa os 4 nessa ordem (se não
// estiverem, junta em bloco logo acima do @everyone) e confere os cargos de todos. Retorna os nomes criados, ou um erro.
async function createRoles(guild, withMembers) {
  const me = guild.members.me ?? await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return { error: 'O bot precisa da permissão **Gerenciar cargos** neste servidor.' };
  const make = (name, color) => guild.roles.create({ name, colors: { primaryColor: color }, permissions: [], hoist: false, mentionable: false, reason: REASON });
  const created = [];
  await guild.roles.fetch();
  let unregistered = guild.roles.cache.find(isUnregistered);
  let registered = guild.roles.cache.find(isRegistered);
  if (!unregistered) created.push(unregistered = await make(UNREGISTERED_NAME, UNREGISTERED_COLOR));
  if (!registered) created.push(registered = await make(REGISTERED_NAME, REGISTERED_COLOR));
  await guild.roles.fetch();
  const seps = [...guild.roles.cache.filter(isSeparator).values()].sort((a, b) => a.position - b.position);
  const top = Math.max(unregistered.position, registered.position);
  const bottom = Math.min(unregistered.position, registered.position);
  let above = seps.find(r => r.position > top) ?? seps.find(r => r.position < bottom && r !== seps.findLast(x => x.position < bottom));
  let below = seps.findLast(r => r.position < bottom) ?? seps.find(r => r !== above && r.position > top);
  if (!above) created.push(above = await make(SEPARATOR_NAME, SEPARATOR_COLOR));
  if (!below) created.push(below = await make(SEPARATOR_NAME, SEPARATOR_COLOR));
  // Fora de ordem (ou cargo novo, que nasce embaixo de tudo): junta os 4 em bloco logo acima do @everyone
  await guild.roles.fetch();
  const pos = r => guild.roles.cache.get(r.id).position;
  if (!(pos(above) > pos(unregistered) && pos(unregistered) > pos(registered) && pos(registered) > pos(below))) {
    const block = [below, registered, unregistered, above];
    try {
      await guild.roles.setPositions(block.map((role, i) => ({ role: role.id, position: i + 1 })));
    } catch (err) {
      return { error: `Não consegui pôr os cargos de registro em ordem (${err.message}). Suba o cargo do bot na lista de cargos e use o comando de novo.` };
    }
  }
  await syncGuild(guild, withMembers);
  return { created: created.map(r => r.name), problems: problemasDosSeparadores(listaDe(guild)) };
}

// Os cargos de alguém mudaram (pela staff, por um botão...): confere a pessoa de novo. Espera um pouco para juntar trocas
// seguidas. As trocas que o próprio bot faz também passam por aqui, mas aí não há mais nada a mudar e para.
const ESPERA_MS = 2000;
const esperando = new Map(); // userId -> timer
function conferirDepois(member) {
  clearTimeout(esperando.get(member.id));
  esperando.set(member.id, setTimeout(() => { esperando.delete(member.id); refreshMember(member.guild, member.id); }, ESPERA_MS));
}
const mesmosCargos = (a, b) => a.roles.cache.size === b.roles.cache.size && [...a.roles.cache.keys()].every(id => b.roles.cache.has(id));

function installRegistro(client) {
  client.once(Events.ClientReady, async c => {
    const withMembers = c.options.intents.has(GatewayIntentBits.GuildMembers);
    for (const guild of c.guilds.cache.values()) {
      await syncGuild(guild, withMembers).catch(err => console.error(`[registro] ${guild.name}:`, err.message));
    }
  });
  client.on(Events.GuildMemberAdd, member => refreshMember(member.guild, member.id)); // só chega com o intent ligado
  client.on(Events.GuildMemberUpdate, (antes, depois) => { if (!mesmosCargos(antes, depois)) conferirDepois(depois); }); // idem
}

module.exports = {
  SEPARATOR_NAME, REGISTERED_NAME, UNREGISTERED_NAME, installRegistro, createRoles, enableMembersIntent, membersIntentAllowed, refreshMember, syncMember, layout, syncGuild,
};
