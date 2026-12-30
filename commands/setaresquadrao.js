// Staff: coloca uma pessoa num esquadrão (ou tira dele), trocando os cargos do Discord. O esquadrão de cada um é sempre
// lido desses cargos (src/merits/members.js), que a staff liga em /estrelas configurar esquadrao.
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const store = require('../src/merits/store');
const { squadOf, setSquad } = require('../src/merits/members');
const { refreshMember } = require('../src/registro');

const NONE = 'nenhum';
const POSTS = { integrante: 'Integrante', vice: 'Vice-capitão', capitao: 'Capitão' };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setaresquadrao')
    .setDescription('Staff: coloca uma pessoa em um esquadrão (ou tira dele)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true))
    .addStringOption(o => o.setName('esquadrao').setDescription('Para qual esquadrão').setRequired(true)
      .addChoices(...store.SQUADS.map(s => ({ name: s.name, value: s.id })), { name: 'Nenhum (tirar do esquadrão)', value: NONE }))
    .addStringOption(o => o.setName('posto').setDescription('O posto dela (vazio = integrante, ou o que já tem nesse esquadrão)')
      .addChoices(...Object.entries(POSTS).map(([value, name]) => ({ name, value })))),

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    // Confere de novo aqui: as Integrações do servidor podem liberar o comando para outros cargos
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return fail('Só a staff pode usar este comando, dentro do servidor.');
    const user = interaction.options.getUser('jogador');
    if (user.bot) return fail('Bots não entram em esquadrão.');
    const choice = interaction.options.getString('esquadrao');
    const squadId = choice === NONE ? null : choice;
    const asked = interaction.options.getString('posto');
    if (!squadId && asked) return fail('Para tirar alguém do esquadrão, deixe o `posto` vazio.');

    await interaction.deferReply();
    const done = content => interaction.editReply({ content, allowedMentions: { parse: [] } });
    const member = await interaction.guild.members.fetch({ user: user.id, force: true }).catch(() => null); // cargos de agora
    if (!member) return done('Essa pessoa não está no servidor.');
    const before = squadOf(member);
    const post = asked ?? (before?.id === squadId ? before?.role : null) ?? 'integrante';
    const res = await setSquad(interaction.guild, member, squadId, post);
    if (res.error) return done(`❌ Nada foi alterado: ${res.error}`);
    if (!res.changed) return done(squadId ? `${user} já está assim: **${store.getSquad(squadId).name}** · ${POSTS[post]}.` : `${user} já não está em nenhum esquadrão.`);
    refreshMember(interaction.guild, user.id); // quem saiu e estava no CT volta para a capital (nunca lança erro)
    if (!squadId) return done(`🛡️ ${user} saiu ${before ? `de **${before.name}** e ficou` : 'e ficou'} sem esquadrão.`);
    return done(`🛡️ ${user} agora é de **${store.getSquad(squadId).name}** · ${POSTS[post]}.${before && before.id !== squadId ? `\n-# Antes: ${before.name}.` : ''}`);
  },
};
