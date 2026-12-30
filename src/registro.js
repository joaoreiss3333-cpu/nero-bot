// Cargos de registro no Discord. Cada membro do servidor fica com um separador (🍀═══•⊰♣⊱•═══🍀) em cima e um embaixo
// e, entre eles, "Sem Registro" até a staff aprovar a ficha; depois, "Registrado" no lugar. Os outros separadores do
// servidor ficam para as próximas categorias: o bot não dá nem tira esses.
// Só funciona no servidor que tem um cargo com "Sem Registro" no nome (o bot cria o "Registrado" se faltar). Para criar
// os cargos num servidor novo, a staff usa /cargosregistro uma vez (createRoles).
// Separador é qualquer cargo no formato ═══•⊰ … ⊱•═══: o bot renomeia todos para SEPARATOR_NAME. Valem os que ficam logo
// acima e logo abaixo do registro na lista de cargos. Outras categorias (administração, avisos...) ainda vão ser definidas.
// Quem entra no servidor só recebe os cargos na hora se o "Server Members Intent" estiver ligado no portal do Discord
// (discord.com/developers → o bot → Bot). Desligado, o bot liga do mesmo jeito e só troca os cargos de quem tem ficha.
const { Events, GatewayIntentBits, IntentsBitField, PermissionFlagsBits, REST, Routes } = require('discord.js');
const { allProfiles } = require('./combat/profiles');

const SEPARATOR_NAME = '🍀═══•⊰♣⊱•═══🍀';
const REGISTERED_NAME = '-ˏˋ ✅ ⁺₊°「Registrado」';
const REGISTERED_COLOR = 0x3ba55d;
const UNREGISTERED_NAME = '-ˏˋ ❌ ⁺₊°「Sem Registro」';
const UNREGISTERED_COLOR = 0x9b0000;
const SEPARATOR_COLOR = 0xc4c9ce;
const REASON = 'Cargos de registro (ficha)';

const plain = text => text.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const isSeparator = role => /═{2,}\s*•\s*⊰.*⊱\s*•\s*═{2,}/u.test(role.name);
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

// Os cargos do servidor: separadores, "Sem Registro" e "Registrado" (criado se faltar). Null se o servidor não usa registro.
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
  const all = [...guild.roles.cache.filter(isSeparator).values()].sort((a, b) => a.position - b.position);
  const top = Math.max(unregistered.position, registered.position);
  const bottom = Math.min(unregistered.position, registered.position);
  const separators = [all.find(r => r.position > top), all.findLast(r => r.position < bottom)].filter(Boolean);
  const high = [unregistered, registered, ...separators].filter(r => !r.editable);
  if (high.length) {
    warnOnce(`pos:${guild.id}`, `${high.length} cargo(s) de registro estão acima do cargo do bot em ${guild.name} (ex: "${high[0].name}"): suba o cargo do bot na lista de cargos.`);
  }
  return { unregistered, registered, separators: separators.filter(r => r.editable) };
}

// Todo separador com o mesmo nome
async function renameSeparators(guild) {
  for (const role of guild.roles.cache.filter(r => isSeparator(r) && r.name !== SEPARATOR_NAME && r.editable).values()) {
    await role.setName(SEPARATOR_NAME, REASON).catch(err => console.error(`[registro] Não renomeei "${role.name}":`, err.message));
  }
}

// Deixa os cargos de um membro certos: o separador logo acima e o logo abaixo do registro, e Sem Registro ou Registrado.
// Os outros separadores não são tirados: eles vão separar as próximas categorias de cargos. Retorna true se mudou algo.
async function syncMember(member, roles) {
  if (member.user.bot || !roles) return false;
  const ok = hasFicha(member.id);
  const [want, drop] = ok ? [roles.registered, roles.unregistered] : [roles.unregistered, roles.registered];
  const add = [...roles.separators, want].filter(r => r.editable && !member.roles.cache.has(r.id));
  const remove = [drop].filter(r => r.editable && member.roles.cache.has(r.id));
  if (add.length) await member.roles.add(add, REASON);
  if (remove.length) await member.roles.remove(remove, REASON);
  const moved = await require('./viagem/viagem').sincronizarMembro(member); // e o cargo do lugar do mapa onde ele está (/viajar)
  return !!(add.length || remove.length || moved);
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

// Ao ligar: arruma os separadores e os cargos de todo mundo (sem o intent, só de quem tem ficha)
async function syncGuild(guild, withMembers) {
  const roles = await layout(guild);
  if (!roles) return;
  await renameSeparators(guild);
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
  return { created: created.map(r => r.name) };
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
