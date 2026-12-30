// Staff: põe um jogador num lugar do mapa na hora, ou libera (e tira) o que os reinos Heart, Diamond e Spade pedem.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { LUGARES, ACESSOS, getLugar } = require('../src/viagem/lugares');
const { mover, darAcesso } = require('../src/viagem/viagem');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('viajaradm')
    .setDescription('Staff: controla as viagens dos jogadores')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('mover').setDescription('Staff: leva um jogador para um lugar na hora')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true))
      .addStringOption(o => o.setName('lugar').setDescription('Para onde').setRequired(true)
        .addChoices(...Object.values(LUGARES).map(l => ({ name: l.nome, value: l.id })))))
    .addSubcommand(s => s.setName('acesso').setDescription('Staff: dá ou tira o que um reino pede para entrar')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true))
      .addStringOption(o => o.setName('qual').setDescription('O que').setRequired(true)
        .addChoices(...Object.entries(ACESSOS).map(([value, a]) => ({ name: a.nome, value }))))
      .addBooleanOption(o => o.setName('ter').setDescription('Sim dá, não tira').setRequired(true))),

  async execute(interaction) {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return interaction.reply(fail('Só a staff pode usar este comando, dentro do servidor.'));
    const user = interaction.options.getUser('jogador');
    const profile = getProfile(user.id);
    if (!profile.name) return interaction.reply(fail('Essa pessoa ainda não tem ficha aprovada.'));

    if (interaction.options.getSubcommand() === 'acesso') {
      const id = interaction.options.getString('qual'), ter = interaction.options.getBoolean('ter');
      darAcesso(profile, id, ter);
      save();
      return interaction.reply({ ...say(`${user} ${ter ? 'agora tem' : 'não tem mais'}: **${ACESSOS[id].nome}**.`, { ephemeral: true }), allowedMentions: { users: [] } });
    }

    const lugar = getLugar(interaction.options.getString('lugar'));
    if (require('../src/combat/battle').inAnyBattle(user.id)) return interaction.reply(fail('Essa pessoa está numa batalha. Espere acabar.'));
    await interaction.deferReply({ ephemeral: true });
    try {
      await mover(interaction.guild, user.id, lugar.id);
    } catch (err) {
      console.error('[viagem] /viajaradm mover:', err.message);
      return interaction.editReply(say('O lugar mudou na ficha, mas não consegui trocar os cargos. Confira se a pessoa está no servidor e se o cargo do bot está acima dos cargos do mapa.'));
    }
    return interaction.editReply({ ...say(`${lugar.emoji} ${user} agora está em **${lugar.nome}**.`), allowedMentions: { users: [] } });
  },
};
