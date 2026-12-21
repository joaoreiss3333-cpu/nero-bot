require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');

const token = process.env.DISCORD_TOKEN;
// O ID do cliente é a primeira parte do token, decodificada de base64
const clientId = Buffer.from(token.split('.')[0], 'base64').toString();

const commands = fs
  .readdirSync(path.join(__dirname, 'commands'))
  .filter(f => f.endsWith('.js'))
  .map(f => require(`./commands/${f}`).data.toJSON());

// Com Atividades ligadas, o Discord cria um comando "Iniciar" (tipo 4, ponto de entrada). Ele não pode sumir num registro em massa
// (erro 50240), então é lido do Discord e mandado de volta junto.
const rest = new REST().setToken(token);
rest.get(Routes.applicationCommands(clientId))
  .then(existing => rest.put(Routes.applicationCommands(clientId), { body: [...commands, ...existing.filter(c => c.type === 4)] }))
  .then(d => console.log(`${d.length} comando(s) registrado(s).`))
  .catch(console.error);
