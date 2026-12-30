// Staff: abre entradas extras de masmorra (as normais ficam em config.DUNGEON.PLACES), libera o acesso e destrava expedições
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getSetting, setSetting } = require('../src/settings');
const { getProfile, save } = require('../src/combat/profiles');
const { DUNGEONS, getDungeon } = require('../src/dungeon/dungeons');
const { runAt, abandon } = require('../src/dungeon/run');
const { say, fail } = require('../src/combat/ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('masmorra')
    .setDescription('Staff: configura as masmorras')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s
      .setName('canal')
      .setDescription('Este canal vira uma entrada extra de uma masmorra')
      .addStringOption(o => o.setName('masmorra').setDescription('Qual masmorra').setRequired(true)
        .addChoices(...Object.values(DUNGEONS).map(d => ({ name: d.name, value: d.id })))))
    .addSubcommand(s => s
      .setName('acesso')
      .setDescription('Quem pode explorar as masmorras')
      .addStringOption(o => o.setName('quem').setDescription('Quem pode').setRequired(true)
        .addChoices({ name: 'Só a staff (teste)', value: 'staff' }, { name: 'Todos os jogadores', value: 'todos' })))
    .addSubcommand(s => s
      .setName('liberar')
      .setDescription('Devolve a exploração de hoje a um jogador')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true)))
    .addSubcommand(s => s.setName('encerrar').setDescription('Encerra a expedição que está neste tópico')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const reply = content => interaction.reply(say(content, { ephemeral: true }));

    if (sub === 'canal') {
      const dungeon = getDungeon(interaction.options.getString('masmorra'));
      setSetting('dungeonExtra', { ...getSetting('dungeonExtra'), [interaction.channelId]: dungeon.id });
      return reply(`✅ ${interaction.channel} agora é uma entrada extra de **${dungeon.name}**. Os jogadores usam \`/explorar masmorra\` aqui.`);
    }
    if (sub === 'acesso') {
      const all = interaction.options.getString('quem') === 'todos';
      setSetting('dungeonOpen', all);
      return reply(all ? '✅ Masmorras liberadas para todos os jogadores.' : '✅ Só a staff pode explorar agora.');
    }
    if (sub === 'liberar') {
      const user = interaction.options.getUser('jogador');
      delete getProfile(user.id).dungeonDay;
      save();
      return reply(`✅ ${user} pode explorar de novo hoje.`);
    }
    const run = runAt(interaction.channelId);
    if (!run) return interaction.reply(fail('Não há expedição neste tópico.'));
    await reply('✅ Encerrando a expedição.');
    return abandon(run, 'A staff encerrou a expedição.');
  },
};
