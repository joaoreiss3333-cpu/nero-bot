// Monta o comando de uma loja de economy.SHOPS: abre a vitrine (o vendedor recebe o jogador e mostra os produtos).
// Toda a compra acontece nos botões (shopView.js), sem escolher item no comando.
const { SlashCommandBuilder } = require('discord.js');
const { getProfile } = require('./profiles');
const { SHOPS } = require('./economy');
const { storefront } = require('./shopView');
const { fail, view } = require('./ui');
const { ondeFica } = require('../viagem/lugares');

module.exports = (shopId, description) => {
  const shop = SHOPS[shopId];
  return {
    data: new SlashCommandBuilder().setName(shopId).setDescription(description),
    async execute(interaction) {
      if (shop.channel && interaction.channelId !== shop.channel) {
        return interaction.reply(fail(`${shop.emoji} A ${shop.name} fica em ${ondeFica(shop.channel)}. Vá até lá para comprar (\`/viajar\`).`));
      }
      const profile = getProfile(interaction.user.id);
      return interaction.reply(view(storefront(shopId, profile, interaction.user.id)));
    },
  };
};
