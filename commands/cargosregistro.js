// Staff: cria os cargos de registro neste servidor (separador, Sem Registro, Registrado, separador) e confere os cargos
// de todos. Só precisa usar uma vez; depois o bot troca os cargos sozinho (src/registro.js).
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, GatewayIntentBits } = require('discord.js');
const { createRoles } = require('../src/registro');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('cargosregistro')
    .setDescription('Staff: cria os cargos Sem Registro e Registrado, entre separadores, e confere os cargos de todos')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ content: 'Só a staff pode usar este comando, dentro do servidor.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }); // conferir todo mundo pode demorar
    const withMembers = interaction.client.options.intents.has(GatewayIntentBits.GuildMembers);
    const { error, created, problems } = await createRoles(interaction.guild, withMembers);
    if (error) return interaction.editReply(error);
    return interaction.editReply([
      created.length ? `✅ Criei: ${created.map(n => `**${n}**`).join(', ')}.` : '✅ Os cargos de registro já existiam.',
      'Os cargos de todos foram conferidos: quem tem ficha aprovada fica com **Registrado**, o resto com **Sem Registro**, e cada um com os separadores dos grupos em que tem cargo.',
      ...problems.map(p => `⚠️ ${p}`),
      withMembers ? null : '-# O "Server Members Intent" está desligado no portal do Discord: por enquanto só quem tem ficha recebeu cargo, e quem entrar no servidor (ou tiver os cargos trocados à mão) não é conferido na hora.',
    ].filter(Boolean).join('\n'));
  },
};
