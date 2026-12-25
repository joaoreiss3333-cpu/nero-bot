// Envia o painel do canal de recompensas de boost, ou atualiza o que já está lá. Uso: node ferramentas/painel-boost.js
// Não liga o bot: só fala com o Discord uma vez e termina (pode rodar com o bot oficial ligado).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { REST, Routes, MessagePayload, Client } = require('discord.js');
const { CANAL, painel } = require('../src/boosts');
const { custom, skinRequest } = require('../src/combat/emojiSkin');

(async () => {
  const rest = new REST().setToken(process.env.DISCORD_TOKEN);
  const app = await rest.get(Routes.currentApplication());
  // Os emojis desenhados que o bot já enviou: "e<código>_<hash>"
  for (const e of (await rest.get(Routes.applicationEmojis(app.id))).items) {
    const m = /^e(.+)_[0-9a-f]{4}$/.exec(e.name);
    if (m) custom.set(m[1].replace(/_/g, '-'), { id: e.id, name: e.name });
  }
  const eu = await rest.get(Routes.user());
  const antigo = (await rest.get(Routes.channelMessages(CANAL), { query: new URLSearchParams({ limit: '100' }) }))
    .find(m => m.author.id === eu.id && JSON.stringify(m.components).includes('banner.jpg'));
  const { body, files } = await MessagePayload.create({ client: new Client({ intents: [] }) }, painel()).resolveBody().resolveFiles();
  const fullRoute = antigo ? Routes.channelMessage(CANAL, antigo.id) : Routes.channelMessages(CANAL);
  const pedido = skinRequest({ fullRoute, body, files });
  const m = await rest[antigo ? 'patch' : 'post'](fullRoute, { body: pedido.body, files: pedido.files });
  console.log(`${antigo ? 'Atualizado' : 'Enviado'}: https://discord.com/channels/${m.guild_id ?? '@me'}/${CANAL}/${m.id}`);
})().catch(err => { console.error(err); process.exit(1); });
