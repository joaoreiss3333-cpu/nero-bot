// Um Discord de mentira para os testes: o discord.js é o de verdade, só a conexão é trocada por uma guardada na memória.
// Nada sai do computador. Uso: const d = criar({ cargos, canais, membros, bot }); d.guild, d.pedidos, d.cargosDe(id), d.clicar(...)
const { Client, ClientUser, GatewayIntentBits, PermissionFlagsBits: P } = require('discord.js');

const G = '900000000000000000', BOT = '900000000000000001';
// cargos: do mais alto para o mais baixo [{ id, name, permissions, tags, managed }]. canais: [{ id, name, type, parent_id, permission_overwrites }].
// membros: { id: [cargos] }. bot: { cargos: [ids] }
function criar({ cargos = [], canais = [], membros = {}, bot = { cargos: [] }, base = P.ViewChannel | P.SendMessages }) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
  client.token = 'x'; client.user = new ClientUser(client, { id: BOT, username: 'nero', discriminator: '0', bot: true });
  const roles = [...cargos.map((c, i) => ({ position: cargos.length - i, permissions: '0', color: 0, colors: { primary_color: 0 }, hoist: false, managed: false, mentionable: false, flags: 0, ...c, ...(c.permissions !== undefined && { permissions: String(c.permissions) }) })),
    { id: G, name: '@everyone', position: 0, permissions: String(base), color: 0, colors: { primary_color: 0 }, hoist: false, managed: false, mentionable: false, flags: 0 }];
  const channels = canais.map((c, i) => ({ type: 0, position: i, parent_id: null, permission_overwrites: [], guild_id: G, ...c }));
  const cru = (id, r, ehBot) => ({ user: { id, username: `u${id}`, discriminator: '0', avatar: null, bot: !!ehBot }, roles: [...r], joined_at: new Date(0).toISOString(), flags: 0 });
  const members = new Map([[BOT, cru(BOT, bot.cargos, true)], ...Object.entries(membros).map(([id, r]) => [id, cru(id, r)])]);
  const mensagens = new Map(); // canal -> [mensagem]
  const pedidos = []; // [método, caminho, corpo]
  let proximo = 1n;
  const novoId = () => String(910000000000000000n + proximo++);
  const guild = client.guilds._add({ id: G, name: 'Teste', owner_id: '1', roles, channels, members: [...members.values()], emojis: [], stickers: [], features: [], member_count: members.size });
  const avisar = m => client.actions.GuildMemberUpdate.handle({ ...m, guild_id: G }, { status: 0 }); // o aviso que o gateway mandaria

  const d = { client, guild, pedidos, mensagens, falhar: null, atraso: 0 };
  const rota = (metodo, caminho, body) => {
    const p = caminho.split('/').slice(1);
    if (p[0] === 'guilds' && p[2] === 'roles' && metodo === 'GET') return roles;
    if (p[0] === 'guilds' && p[2] === 'members') {
      const m = members.get(p[3]);
      if (!m) throw Object.assign(new Error('Unknown Member'), { status: 404 });
      if (p[4] === 'roles') { m.roles = metodo === 'PUT' ? [...new Set([...m.roles, p[5]])] : m.roles.filter(r => r !== p[5]); avisar(m); return undefined; }
      if (metodo === 'PATCH' && body.roles) { m.roles = [...body.roles]; avisar(m); }
      return { ...m, roles: [...m.roles] };
    }
    if (p[0] === 'guilds' && p[2] === 'channels') {
      if (metodo === 'GET') return channels;
      if (metodo === 'PATCH') { for (const x of body) channels.find(c => c.id === x.id).position = x.position; return undefined; }
      const c = { id: novoId(), position: channels.length, guild_id: G, ...body, permission_overwrites: body.permission_overwrites ?? [] };
      channels.push(c); return c;
    }
    if (caminho === '/users/@me/channels') return { id: `dm${body.recipient_id}`, type: 1, recipients: [members.get(body.recipient_id).user] }; // conversa no privado
    if (p[0] === 'channels' && p[2] === 'messages') {
      const lista = mensagens.get(p[1]) ?? mensagens.set(p[1], []).get(p[1]);
      if (metodo === 'GET') return lista;
      if (metodo === 'PATCH') return Object.assign(lista.find(m => m.id === p[3]), body);
      const m = { id: novoId(), channel_id: p[1], author: { id: BOT, username: 'nero', discriminator: '0' }, content: '', attachments: [], embeds: [], mentions: [], mention_roles: [], timestamp: new Date().toISOString(), type: 0, ...body };
      lista.unshift(m); return m;
    }
    if (p[0] === 'channels' && metodo === 'PATCH') { const c = channels.find(x => x.id === p[1]); for (const [k, v] of Object.entries(body)) if (v !== undefined) c[k] = v; return c; }
    throw new Error(`rota sem resposta no Discord falso: ${metodo} ${caminho}`);
  };
  const { cdn } = client.rest; // endereços de avatar (só monta o texto, não baixa nada)
  client.rest = Object.fromEntries(['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].map(metodo => [metodo.toLowerCase(), async (caminho, { body } = {}) => {
    const limpo = body === undefined ? undefined : JSON.parse(JSON.stringify(body, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    pedidos.push([metodo, caminho, limpo]);
    if (d.atraso) await new Promise(r => setTimeout(r, d.atraso));
    if (d.falhar?.(metodo, caminho)) throw new Error('recusado');
    return rota(metodo, caminho, limpo);
  }]));
  client.rest.cdn = cdn;
  d.cargosDe = id => [...members.get(id).roles];
  d.mudarCargos = (id, r) => { const m = members.get(id); m.roles = [...r]; avisar(m); }; // como se a staff trocasse à mão
  d.canal = id => channels.find(c => c.id === id);
  d.canais = () => [...channels].sort((a, b) => a.position - b.position);
  // Uma interação de botão ou comando. `respostas`: tudo o que a pessoa recebeu, em texto.
  d.interacao = (userId, extra = {}) => {
    const respostas = [];
    const responder = nome => async r => { respostas.push([nome, r, JSON.stringify(r?.components ?? r ?? null)]); };
    return { user: { id: userId }, guild, client, member: guild.members.cache.get(userId), memberPermissions: guild.members.cache.get(userId)?.permissions, respostas,
      ...Object.fromEntries(['reply', 'update', 'deferReply', 'deferUpdate', 'editReply', 'followUp'].map(n => [n, responder(n)])), ...extra };
  };
  return d;
}

module.exports = { criar, G, BOT };
