// Staff: registra corpos sacrificados no RP (profile.sacrifices). Eles liberam as Femcantações Malévolas da Megicula na árvore
// (`requiresSacrifice` em abilities.js). Soma ao que o jogador já tem; quantidade negativa tira.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { say } = require('../src/combat/ui');
const { getProfile, save } = require('../src/combat/profiles');
const { abilities } = require('../src/combat/abilities');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sacrificio')
    .setDescription('Staff: dá ou tira corpos sacrificados de um jogador (Femcantações da Megicula)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('Quem fez o sacrifício').setRequired(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Quantos corpos somar (negativo tira)').setRequired(true)
      .setMinValue(-100).setMaxValue(100)),

  async execute(interaction) {
    const user = interaction.options.getUser('jogador');
    const profile = getProfile(user.id);
    const before = profile.sacrifices ?? 0;
    const after = Math.max(0, before + interaction.options.getInteger('quantidade'));
    profile.sacrifices = after;
    save();

    const spells = Object.values(abilities).filter(a => a.requiresSacrifice);
    const lines = [
      `${user}: 🩸 corpos sacrificados **${before}** → **${after}**.`,
      ...spells.map(a => `${after >= a.requiresSacrifice ? '✅' : '🔒'} **${a.name}** (${a.requiresSacrifice} ${a.requiresSacrifice === 1 ? 'corpo' : 'corpos'})`),
    ];
    if (spells.length && !spells.some(a => a.demon === profile.demon)) lines.push('-# Esse jogador ainda não tem o poder da Megicula: os corpos ficam guardados para quando tiver.');
    else if (after > before) lines.push('-# O nível, os atributos e os pontos de habilidade da magia continuam sendo pedidos na árvore.');
    return interaction.reply({ ...say(lines.join('\n')), allowedMentions: { users: [] } });
  },
};
