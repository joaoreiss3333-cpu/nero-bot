// Mensagens nos canais de RP gastam a fome de quem escreveu. É RP todo canal fora das categorias de config.NON_RP_CATEGORIES.
const { NON_RP_CATEGORIES } = require('./combat/config');
const { allProfiles, save } = require('./combat/profiles');
const { countMessage } = require('./combat/hunger');

// Olha o canal, o pai (categoria, ou o canal de um tópico) e a categoria do pai
const isRpChannel = channel =>
  ![channel?.id, channel?.parentId, channel?.parent?.parentId].some(id => NON_RP_CATEGORIES.includes(id));

function trackRpMessage(message) {
  if (!message.guildId || message.author.bot || message.webhookId || message.system || !isRpChannel(message.channel)) return;
  const profile = allProfiles()[message.author.id];
  if (!profile?.name) return; // quem não tem ficha não tem personagem para sentir fome
  if (countMessage(profile)) save();
}

module.exports = { trackRpMessage, isRpChannel };
