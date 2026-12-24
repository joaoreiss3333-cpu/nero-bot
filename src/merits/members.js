// Integrantes dos esquadrões, lidos dos cargos do Discord (nada de cadastro manual).
// Usa a lista de membros por REST (guild.members.list), que não muda as intents com que o bot liga: se a
// "Server Members Intent" não estiver ligada no Developer Portal, o Discord recusa a lista e o painel só avisa.
const store = require('./store');

const CACHE_MS = 2 * 60 * 1000; // a lista é pedida no máximo a cada 2 minutos por servidor
const cache = new Map(); // guildId -> { at, members: Collection | null, error }
const pending = new Map(); // guildId -> Promise (dois cliques ao mesmo tempo esperam a mesma busca)

async function fetchAll(guild) {
  const all = new Map();
  let after;
  for (;;) {
    const page = await guild.members.list({ limit: 1000, after, cache: true });
    for (const [id, m] of page) all.set(id, m);
    if (page.size < 1000) break;
    after = page.lastKey();
  }
  return all;
}

async function guildMembers(guild) {
  const hit = cache.get(guild.id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;
  if (!pending.has(guild.id)) {
    pending.set(guild.id, fetchAll(guild)
      .then(members => ({ at: Date.now(), members, error: null }))
      .catch(err => {
        console.error('[estrelas] Não foi possível listar os membros:', err.message);
        const error = err.code === 50001 || err.status === 403
          ? 'A lista de integrantes precisa da "Server Members Intent" ligada no Developer Portal do bot.'
          : 'Não foi possível consultar os integrantes agora.';
        return { at: Date.now(), members: null, error };
      })
      .then(res => { cache.set(guild.id, res); pending.delete(guild.id); return res; }));
  }
  return pending.get(guild.id);
}

// Para cada esquadrão: integrantes, capitães e vices. Quem tem cargo de mais de um esquadrão não conta em nenhum
// (fica em `conflicts`), para não ser contado duas vezes.
async function roster(guild) {
  const { members, error } = await guildMembers(guild);
  const result = { error, conflicts: [], squads: {} };
  for (const s of store.SQUADS) result.squads[s.id] = { configured: !!store.squadConfig(s.id).roleId, members: [], captains: [], vices: [] };
  if (!members) return result;

  for (const m of members.values()) {
    if (m.user.bot) continue;
    const mine = store.SQUADS.filter(s => {
      const roleId = store.squadConfig(s.id).roleId;
      return roleId && m.roles.cache.has(roleId);
    });
    if (mine.length > 1) { result.conflicts.push({ member: m, squads: mine.map(s => s.id) }); continue; }
    if (!mine.length) continue;
    const s = mine[0];
    const cfg = store.squadConfig(s.id);
    const entry = result.squads[s.id];
    const isCaptain = !!cfg.captainRoleId && m.roles.cache.has(cfg.captainRoleId);
    const isVice = !isCaptain && !!cfg.viceRoleId && m.roles.cache.has(cfg.viceRoleId);
    const row = { member: m, role: isCaptain ? 'capitao' : isVice ? 'vice' : null };
    entry.members.push(row);
    if (isCaptain) entry.captains.push(m);
    if (isVice) entry.vices.push(m);
  }
  // Capitão primeiro, depois vice, depois por nome
  const rank = r => (r.role === 'capitao' ? 0 : r.role === 'vice' ? 1 : 2);
  for (const e of Object.values(result.squads)) {
    e.members.sort((a, b) => rank(a) - rank(b) || a.member.displayName.localeCompare(b.member.displayName, 'pt'));
  }
  return result;
}

// O esquadrão de um integrante, pelos cargos: { id, name, role: 'capitao' | 'vice' | null }. Sem cargo de esquadrão
// (ou com o de mais de um, como na contagem acima), null.
function squadOf(member) {
  if (!member) return null;
  const has = roleId => !!roleId && member.roles.cache.has(roleId);
  const mine = store.SQUADS.filter(s => has(store.squadConfig(s.id).roleId));
  if (mine.length !== 1) return null;
  const cfg = store.squadConfig(mine[0].id);
  return { id: mine[0].id, name: mine[0].name, role: has(cfg.captainRoleId) ? 'capitao' : has(cfg.viceRoleId) ? 'vice' : null };
}

// O mesmo, a partir do ID (o site só tem o ID). Busca o integrante em cada servidor do bot; guarda por 1 minuto.
const byUser = new Map(); // userId -> { at, squad }
async function squadOfUser(client, userId) {
  const hit = byUser.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.squad;
  let squad = null;
  for (const guild of client?.guilds.cache.values() ?? []) {
    const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
    squad = squadOf(member);
    if (squad) break;
  }
  byUser.set(userId, { at: Date.now(), squad });
  return squad;
}

const forget = guildId => cache.delete(guildId); // depois de mudar a configuração dos cargos

// Põe a pessoa em `squadId` (null = em nenhum) no `post` 'integrante' | 'vice' | 'capitao', trocando só os cargos de esquadrão.
// Confere tudo antes de mexer. Devolve { changed } ou { error } (texto).
async function setSquad(guild, member, squadId, post = 'integrante') {
  await guild.roles.fetch(); // os cargos de agora: algum pode ter sido apagado
  const cfg = squadId ? store.squadConfig(squadId) : {};
  const want = [];
  if (squadId) {
    const name = store.getSquad(squadId).name;
    const needed = [['cargo', 'o cargo', cfg.roleId]];
    if (post === 'capitao') needed.push(['capitao', 'o cargo de capitão', cfg.captainRoleId]);
    if (post === 'vice') needed.push(['vice', 'o cargo de vice-capitão', cfg.viceRoleId]);
    for (const [option, label, id] of needed) {
      if (!id || !guild.roles.cache.has(id)) {
        return { error: `${label} de **${name}** ${id ? 'foi apagado do servidor' : 'ainda não foi ligado'}. Ligue com \`/estrelas configurar esquadrao\` (opção \`${option}\`).` };
      }
      want.push(id);
    }
  }
  const all = new Set(store.SQUADS.flatMap(s => { const c = store.squadConfig(s.id); return [c.roleId, c.captainRoleId, c.viceRoleId]; }).filter(Boolean));
  const add = want.filter(id => !member.roles.cache.has(id));
  const remove = [...all].filter(id => member.roles.cache.has(id) && !want.includes(id));
  if (!add.length && !remove.length) return { changed: false };
  const stuck = [...add, ...remove].map(id => guild.roles.cache.get(id)).find(r => r && !r.editable);
  if (stuck) return { error: `não consigo mexer no cargo **${stuck.name}**. O cargo do bot precisa ficar acima dele e ter "Gerenciar cargos".` };
  try {
    if (add.length) await member.roles.add(add, 'Esquadrão definido pela staff');
    if (remove.length) await member.roles.remove(remove, 'Esquadrão definido pela staff');
  } catch (err) {
    console.error('[estrelas] troca de esquadrão:', err.message);
    return { error: 'o Discord recusou a troca de cargos. Confira os cargos da pessoa e tente de novo.' };
  } finally {
    forget(guild.id);
    byUser.delete(member.id);
  }
  return { changed: true };
}

module.exports = { setSquad, roster, forget, squadOf, squadOfUser };
