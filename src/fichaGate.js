// Sem ficha aprovada, o jogador não usa os comandos do jogo. Ficam livres: /ficha, /ping e os comandos da staff
// (os que pedem permissão no Discord).
const { PermissionFlagsBits } = require('discord.js');
const { getProfile } = require('./combat/profiles');

const FREE = new Set(['ficha', 'ping']);

// Por que o jogador não pode usar o comando (texto) ou null
function fichaBlocker(command, interaction) {
  const { name, default_member_permissions: staffOnly } = command.data.toJSON();
  if (FREE.has(name) || staffOnly != null) return null;
  if (name === 'resetar' && interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return null;
  const profile = getProfile(interaction.user.id);
  if (profile.name) return null;
  return profile.fichaPending?.status === 'avaliando'
    ? '⏳ A sua ficha está **em avaliação** pela staff. Os comandos liberam assim que ela for aprovada.'
    : '📜 Antes de tudo, crie a sua ficha com `/ficha`. Os comandos liberam quando a staff aprovar.';
}

module.exports = { fichaBlocker };
