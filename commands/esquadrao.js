// /esquadrao: painel das Estrelas dos Esquadrões, para todos. Sem opção abre o ranking; com `esquadrao` vai direto para
// a página daquele esquadrão. A navegação continua pelos botões (src/merits/view.js). A parte da staff fica em /estrelas.
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const store = require('../src/merits/store');
const view = require('../src/merits/view');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('esquadrao')
    .setDescription('Mostra os esquadrões: ranking de estrelas, integrantes, conquistas e histórico')
    .addStringOption(o => o.setName('esquadrao').setDescription('Ir direto para um esquadrão (vazio = ranking)')
      .addChoices(...store.SQUADS.map(s => ({ name: s.name, value: s.id })))),

  async execute(interaction) {
    if (!interaction.guild) return interaction.reply({ content: 'Os esquadrões só aparecem dentro do servidor.', flags: MessageFlags.Ephemeral });
    await interaction.deferReply(); // a lista de integrantes pode demorar mais de 3s
    const squad = interaction.options.getString('esquadrao');
    return interaction.editReply(squad ? await view.render(interaction.guild, `mr:sq:${squad}:0`) : await view.home(interaction.guild));
  },
};
