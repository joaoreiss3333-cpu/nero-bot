// Staff: cria o canal de notificações e envia o painel dos avisos (src/avisos.js). Usar de novo atualiza os dois.
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { say, fail } = require('../src/combat/ui');
const { publicar } = require('../src/avisos');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('painelavisos')
    .setDescription('Staff: cria (ou atualiza) o canal de notificações e o painel dos avisos')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return interaction.reply(fail('Só a staff pode usar este comando, dentro do servidor.'));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let r;
    try {
      r = await publicar(interaction.guild);
    } catch (err) {
      console.error('[avisos] /painelavisos:', err);
      return interaction.editReply(say(`O Discord recusou: ${err.message}. Confira se o bot tem **Gerenciar canais** e **Gerenciar cargos** e use o comando de novo.`));
    }
    if (r.error) return interaction.editReply(say(`⚠️ ${r.error}`));
    return interaction.editReply(say([
      `✅ ${r.criado ? 'Criei' : 'Atualizei'} o canal ${r.canal} e ${r.novo ? 'enviei' : 'atualizei'} o painel.`,
      r.problemas.length ? `⚠️ Para a staff arrumar:\n${r.problemas.map(p => `• ${p}`).join('\n')}\n-# Depois de arrumar, use o comando de novo.` : null,
    ]));
  },
};
