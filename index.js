require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, Collection, Events, GatewayIntentBits } = require('discord.js');
const { handleComponent } = require('./src/combat/components');
const { registerEffectIcons } = require('./src/combat/effectIcons');
const { registerAbilityIcons } = require('./src/combat/abilityIcons');
const { installEmojiSkin, registerEmojis } = require('./src/combat/emojiSkin');
const { trackRpMessage } = require('./src/rpActivity');
const { fichaBlocker } = require('./src/fichaGate');
const { installRegistro, enableMembersIntent } = require('./src/registro');
const { installBoosts } = require('./src/boosts');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
client.commands = new Collection();
installEmojiSkin(client);
installRegistro(client); // cargos Sem Registro / Registrado (src/registro.js)
installBoosts(client); // recompensas de quem dá boost no servidor (src/boosts.js)

for (const file of fs.readdirSync(path.join(__dirname, 'commands')).filter(f => f.endsWith('.js'))) {
  const command = require(`./commands/${file}`);
  client.commands.set(command.data.name, command);
}

client.once(Events.ClientReady, c => {
  console.log(`Online como ${c.user.tag}`);
  require('./src/missions/runtime').iniciar(c); // missões: pagamentos pendentes e prazos de votação depois de um reinício
  require('./src/viagem/viagem').iniciar(c); // viagens que estavam no meio do caminho (/viajar)
  registerEffectIcons(c)
    .catch(err => console.error('Ícones dos efeitos indisponíveis (usando emojis comuns):', err.message))
    .then(() => registerEmojis(c))
    .catch(err => console.error('Emojis desenhados indisponíveis (usando emojis comuns):', err.message))
    .then(() => registerAbilityIcons(c))
    .catch(err => console.error('Ícones das magias indisponíveis:', err.message));
});

client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isAutocomplete()) {
    try {
      await client.commands.get(interaction.commandName)?.autocomplete?.(interaction);
    } catch (err) {
      console.error(err);
    }
    return;
  }
  const command = interaction.isChatInputCommand() ? client.commands.get(interaction.commandName) : null;
  const isComponent = interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu() || interaction.isUserSelectMenu();
  if (!command && !isComponent) return;
  try {
    if (command) {
      const blocked = fichaBlocker(command, interaction); // sem ficha aprovada, só /ficha
      if (blocked) await interaction.reply({ content: blocked, ephemeral: true });
      else await command.execute(interaction);
    } else await handleComponent(interaction);
  } catch (err) {
    console.error(err);
    const msg = { content: 'Ocorreu um erro ao executar o comando.', ephemeral: true };
    try {
      if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
      else await interaction.reply(msg);
    } catch (replyErr) {
      console.error('Não foi possível avisar o usuário do erro:', replyErr.message);
    }
  }
});

client.on(Events.MessageCreate, trackRpMessage);
// Missões: escrever num canal vale como "cheguei" para quem tem uma viagem pedindo aquele canal
client.on(Events.MessageCreate, m => require('./src/missions/runtime').aoMensagem(m).catch(err => console.error('[missões] aoMensagem:', err)));

// Um erro isolado não deve derrubar o bot
client.on(Events.Error, err => console.error('Erro do client:', err));
process.on('unhandledRejection', err => console.error('Promise rejeitada:', err));

// Antes de entrar: liga a lista de membros só se o portal do Discord permitir (senão o bot nem conectaria)
enableMembersIntent(client, process.env.DISCORD_TOKEN).then(() => client.login(process.env.DISCORD_TOKEN));

// O site roda junto com o bot (mesmas fichas em memória). SITE=off no .env desliga.
if (process.env.SITE !== 'off') require('./src/web/server').start(client);
