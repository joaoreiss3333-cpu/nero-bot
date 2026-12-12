// Staff: dá (ou tira, com quantidade negativa) spins de grimório, de trevo, de linhagem ou de traço de um jogador
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');

const TYPES = { grimoire: 'spin(s) de grimório', clover: 'spin(s) de trevo', lineage: 'spin(s) de linhagem', trait: 'spin(s) de traço' };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spins')
    .setDescription('Staff: dá spins de grimório, trevo, linhagem ou traço (negativo para tirar)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem recebe').setRequired(true))
    .addStringOption(o => o.setName('tipo').setDescription('Qual spin').setRequired(true)
      .addChoices({ name: 'Grimório', value: 'grimoire' }, { name: 'Trevo', value: 'clover' }, { name: 'Linhagem', value: 'lineage' }, { name: 'Traço', value: 'trait' }))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos (negativo para tirar)').setRequired(true).setMinValue(-100).setMaxValue(100)),

  async execute(interaction) {
    const user = interaction.options.getUser('jogador');
    const type = interaction.options.getString('tipo');
    const amount = interaction.options.getInteger('quantidade');
    if (!amount) return interaction.reply({ content: 'A quantidade não pode ser 0.', flags: MessageFlags.Ephemeral });
    const profile = getProfile(user.id);
    profile.spins = { grimoire: 0, clover: 0, lineage: 0, trait: 0, ...profile.spins };
    profile.spins[type] = Math.max(0, profile.spins[type] + amount);
    save();
    return interaction.reply({
      content: `${amount > 0 ? '🎁' : '➖'} ${user} ${amount > 0 ? `recebeu **${amount}**` : `perdeu **${-amount}**`} ${TYPES[type]}. Agora tem **${profile.spins[type]}**.`,
      allowedMentions: { users: [] },
    });
  },
};
