// Staff: fecha a escrita dos canais de enfeite e dos canais onde só a staff e os bots falam (src/canais.js). Mostra a lista antes e só
// muda depois do Confirmar.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { mostrar } = require('../src/canais');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('arrumarcanais')
    .setDescription('Staff: deixa só a staff e os bots escreverem nos canais onde ninguém fala (mostra a lista antes)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption(o => o.setName('desfazer').setDescription('Sim: devolve a escrita como era antes')),
  execute: interaction => mostrar(interaction, !!interaction.options.getBoolean('desfazer')),
};
