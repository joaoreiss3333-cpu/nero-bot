// Comandos de atividade do mundo aberto (coletar, caçar, pescar): sorteiam a tabela do local e põem o resultado no inventário.
// O local vem do canal onde o comando é usado (Mundo Aberto do servidor): cada canal é um lugar, sem pergunta.
const { SlashCommandBuilder } = require('discord.js');
const { say, fail } = require('./ui');
const { getProfile, save } = require('./profiles');
const { locationsOf, locationAt, gather } = require('./crafting');
const { RARITIES } = require('./items');
const { inAnyBattle } = require('./battle');

// Mensagem do resultado de uma atividade
function resultText(r, verb) {
  if (r.empty) return `## ${r.location.emoji} ${r.location.name}
${r.location.empty ?? 'Você não encontrou nada.'}`;
  const rarity = RARITIES[r.item.rarity];
  const lost = r.lost ? `\n-# Você não aguentou carregar ${r.lost} (limite de ${r.item.maxStack}).` : '';
  return `## ${r.location.emoji} ${r.location.name}
${verb} **${r.location.name}** e conseguiu ${r.item.emoji} **${r.item.name}** ×${r.qty} ${rarity.emoji} *${rarity.name}*.${lost}`;
}

const { ondeFica } = require('../viagem/lugares');
// Onde a atividade funciona, em menções de canal
const whereText = kind => [...new Set(locationsOf(kind).map(([, l]) => ondeFica(l.channel)))].join(', ');

// kind: 'coleta', 'caca' ou 'pesca'
module.exports = (kind, name, description, verb) => ({
  data: new SlashCommandBuilder().setName(name).setDescription(description),
  async execute(interaction) {
    const here = locationAt(kind, interaction.channelId);
    if (!here) return interaction.reply(fail(`Aqui não dá para fazer isso. Vá até ${whereText(kind)} com \`/viajar\`.`));
    if (inAnyBattle(interaction.user.id)) return interaction.reply(fail('Você está no meio de uma batalha.'));
    const profile = getProfile(interaction.user.id);
    const r = gather(profile, here[0]);
    if (!r.ok) return interaction.reply(fail(r.reason));
    save();
    if (!r.empty) { // missões diárias/semanais: o jogo avisa o que aconteceu (src/missions/eventos.js)
      const { registrar } = require('../missions/eventos');
      registrar(interaction.user.id, kind === 'pesca' ? 'pescar' : 'coletar');
      registrar(interaction.user.id, `mat:${r.item.id}`, { quantidade: r.qty });
    }
    return interaction.reply(say(resultText(r, verb)));
  },
});
