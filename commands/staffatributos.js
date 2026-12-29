// Staff: coloca os próprios atributos no valor que quiser, sem gastar pontos e passando do teto do /distribuir.
// Só mexe na ficha de quem usa. Os jogadores continuam no /distribuir, com os pontos do nível e o teto de ATTRIBUTE_CAP.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES, isMagicAttr, isAntiMagic } = require('../src/combat/progression');
const { inAnyBattle } = require('../src/combat/battle');

const MAX_VALUE = 1000;
const GROUPS = {
  todos: { name: 'Todos os atributos', keys: Object.keys(ATTRIBUTES) },
  fisicos: { name: 'Todos os físicos', keys: Object.keys(PHYSICAL_ATTRIBUTES) },
  magicos: { name: 'Todos os mágicos', keys: Object.keys(MAGIC_ATTRIBUTES) },
};

const fail = (interaction, content) => interaction.reply({ content, ephemeral: true });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('staffatributos')
    .setDescription('Staff: define os seus próprios atributos, sem gastar pontos e sem o limite do /distribuir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o
      .setName('atributo')
      .setDescription('Qual atributo mudar')
      .setRequired(true)
      .addChoices(...[...Object.entries(GROUPS).map(([value, g]) => [value, g.name]), ...Object.entries(ATTRIBUTES)]
        .map(([value, name]) => ({ name, value }))))
    .addIntegerOption(o => o
      .setName('valor')
      .setDescription(`Com quantos pontos o atributo fica (0 a ${MAX_VALUE})`)
      .setRequired(true)
      .setMinValue(0)
      .setMaxValue(MAX_VALUE)),

  async execute(interaction) {
    // Confere de novo aqui: as Integrações do servidor podem liberar o comando para outros cargos
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return fail(interaction, 'Só a staff pode usar este comando. Para gastar os seus pontos, use `/distribuir`.');
    }
    if (inAnyBattle(interaction.user.id)) return fail(interaction, 'Não dá para mudar os atributos no meio de uma batalha.');

    const choice = interaction.options.getString('atributo');
    const value = interaction.options.getInteger('valor');
    const profile = getProfile(interaction.user.id);
    const keys = (GROUPS[choice]?.keys ?? [choice]).filter(attr => !(isAntiMagic(profile) && isMagicAttr(attr)));
    if (!keys.length) return fail(interaction, 'A Anti Magia não tem atributos mágicos.');
    const lines = keys.map(attr => {
      const before = profile.attrs[attr];
      profile.attrs[attr] = value;
      return `**${ATTRIBUTES[attr]}** ${before} → **${value}**`;
    });
    save();
    return interaction.reply({
      content: `🛠️ Seus atributos de staff:\n${lines.join('\n')}\n-# Nenhum ponto foi gasto. Para voltar ao normal, use o comando de novo com o valor antigo.`,
      ephemeral: true,
    });
  },
};
