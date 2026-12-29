const { SlashCommandBuilder } = require('discord.js');
const C = require('../src/combat/config');
const { getProfile, save } = require('../src/combat/profiles');
const { ATTRIBUTES, capFor, roomFor, isMagicAttr, isAntiMagic } = require('../src/combat/progression');
const { getBattle, findPlayer } = require('../src/combat/battle');

const fail = (interaction, content) => interaction.reply({ content, ephemeral: true });

module.exports = {
  data: new SlashCommandBuilder()
    .setName('distribuir')
    .setDescription('Gasta seus pontos de atributo, físicos ou mágicos (não dá para desfazer). Veja no /perfil')
    .addStringOption(o => o
      .setName('atributo')
      .setDescription('Qual atributo aumentar')
      .setRequired(true)
      .addChoices(...Object.entries(ATTRIBUTES).map(([value, name]) => ({ name, value }))))
    .addIntegerOption(o => o
      .setName('pontos')
      .setDescription('Quantos pontos gastar')
      .setRequired(true)
      .setMinValue(1)),

  async execute(interaction) {
    const battle = getBattle(interaction.channelId);
    if (battle && findPlayer(battle, interaction.user.id)) {
      return fail(interaction, 'Você não pode distribuir pontos no meio de uma batalha.');
    }
    const profile = getProfile(interaction.user.id);
    const attr = interaction.options.getString('atributo');
    const amount = interaction.options.getInteger('pontos');
    // Atributos mágicos gastam o saldo do grimório (separado do físico) e só liberam depois da cerimônia
    const magic = isMagicAttr(attr);
    const pool = magic ? 'magicPoints' : 'points';
    const kind = magic ? 'mágico(s)' : 'físico(s)';
    if (magic && !profile.grimoire) {
      return fail(interaction, 'Os atributos mágicos só liberam depois que você recebe o seu grimório na `/cerimonia`. Os pontos ficam guardados até lá.');
    }
    if (magic && isAntiMagic(profile)) {
      return fail(interaction, 'A Anti Magia não tem atributos mágicos. Em troca, você ganha pontos **físicos** a mais conforme sobe de nível.');
    }
    if (amount > profile[pool]) return fail(interaction, `Você só tem **${profile[pool]}** ponto(s) ${kind} para distribuir.`);
    if (amount > roomFor(profile, attr)) {
      return fail(interaction, `${ATTRIBUTES[attr]} não pode passar de **${capFor(profile.level)}** no nível ${profile.level} (você tem ${profile.attrs[attr]}).${capFor(profile.level) < C.ATTRIBUTE_CAP ? ` O teto sobe 1 a cada nível, até ${C.ATTRIBUTE_CAP}.` : ''}`);
    }

    profile[pool] -= amount;
    profile.attrs[attr] += amount;
    save();
    return interaction.reply({
      content: `✅ **${ATTRIBUTES[attr]}** subiu para **${profile.attrs[attr]}** (-${amount} ponto${amount > 1 ? 's' : ''}). Pontos ${kind} restantes: **${profile[pool]}**.`,
      ephemeral: true,
    });
  },
};
