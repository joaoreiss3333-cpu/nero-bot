// Telas do /viajar (só o jogador vê): onde estou → para onde vou → como vou. Prefixo dos botões e menus: vj:
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const { getProfile } = require('../combat/profiles');
const { box, view, fail } = require('../combat/ui');
const { LUGARES, ACESSOS, getLugar, segundos, textoTempo } = require('./lugares');
const V = require('./viagem');

const linha = (...itens) => new ActionRowBuilder().addComponents(...itens);

const MAX_OPCOES = 25; // limite do Discord por menu: passando disso, a lista continua em outro menu

// `member`: com os cargos de agora, para mostrar só o CT do próprio esquadrão
function telaDestinos(profile, member) {
  const aqui = V.lugarDe(profile);
  const rapido = V.modosDe(profile).at(-1);
  const destinos = Object.values(LUGARES).filter(l => l !== aqui && V.podeVer(member, l))
    .map(l => ({ l, s: segundos(aqui.id, l.id), livre: V.temAcesso(profile, l.requer) }))
    .sort((a, b) => a.s - b.s || a.l.nome.localeCompare(b.l.nome, 'pt-BR'));
  const menus = [];
  for (let i = 0; i < destinos.length; i += MAX_OPCOES) {
    menus.push(new StringSelectMenuBuilder().setCustomId(`vj:destino:${i}`).setPlaceholder(i ? 'Mais longe...' : 'Para onde você quer ir?')
      .addOptions(destinos.slice(i, i + MAX_OPCOES).map(({ l, s, livre }) => ({
        label: l.nome, value: l.id, emoji: livre ? l.emoji : '🔒',
        description: livre
          ? `A pé: ${textoTempo(s)}${rapido.id === 'pe' ? '' : ` · ${rapido.nome}: ${textoTempo(segundos(aqui.id, l.id, rapido.tempo))}`}`.slice(0, 100)
          : `Precisa de: ${ACESSOS[l.requer].nome}`,
      }))));
  }
  return menus.reduce((c, menu) => c.addActionRowComponents(linha(menu)), box([
    `## 🗺️ Viajar\nVocê está em ${aqui.emoji} **${aqui.nome}**.`,
    'Escolha o destino. O tempo depende de onde você está, e os lugares mais perto vêm primeiro.',
  ]));
}

function telaModos(profile, destino) {
  const aqui = V.lugarDe(profile);
  const modos = V.modosDe(profile);
  const botoes = modos.map(m => new ButtonBuilder().setCustomId(`vj:ir:${destino.id}:${m.id}`)
    .setLabel(`${m.nome} · ${textoTempo(segundos(aqui.id, destino.id, m.tempo))}`).setEmoji(m.emoji)
    .setStyle(m.id === 'pe' ? ButtonStyle.Secondary : ButtonStyle.Primary));
  botoes.push(new ButtonBuilder().setCustomId('vj:voltar').setLabel('Outro destino').setStyle(ButtonStyle.Secondary));
  const c = box([
    `## ${destino.emoji} ${aqui.nome} → ${destino.nome}`,
    'Como você quer viajar? Durante o caminho você só vê o canal da viagem, e não dá para voltar atrás.',
  ]);
  for (let i = 0; i < botoes.length; i += 5) c.addActionRowComponents(linha(...botoes.slice(i, i + 5)));
  return c;
}

const telaCaminho = v => box([
  `## 👣 Você está a caminho\n**${getLugar(v.de).nome}** → **${getLugar(v.para).nome}**`,
  `Chegada <t:${Math.floor(v.chega / 1000)}:R>. O seu canal agora é <#${getLugar(v.para).caminho}>.`,
]);

async function abrir(interaction) {
  const profile = getProfile(interaction.user.id);
  // Conserta sozinho se alguém tiver mexido nos cargos à mão
  V.sincronizar(interaction.guild, interaction.user.id).catch(err => console.error('[viagem] Cargos:', err.message));
  if (profile.viagem) return interaction.reply(view(telaCaminho(profile.viagem), true));
  const erro = V.bloqueio(interaction.user.id, profile);
  return interaction.reply(erro ? fail(erro) : view(telaDestinos(profile, interaction.member), true));
}

async function handleTravel(interaction) {
  const [, acao, destinoId, modoId] = interaction.customId.split(':');
  const profile = getProfile(interaction.user.id);
  if (profile.viagem) return interaction.update(view(telaCaminho(profile.viagem)));
  if (acao === 'voltar') return interaction.update(view(telaDestinos(profile, interaction.member)));
  if (acao === 'destino') {
    const destino = getLugar(interaction.values[0]);
    // A tela pode ser antiga: a pessoa já se moveu ou mudou de esquadrão desde então
    if (!destino || destino === V.lugarDe(profile) || !V.podeVer(interaction.member, destino)) return interaction.update(view(telaDestinos(profile, interaction.member)));
    if (!V.temAcesso(profile, destino.requer)) return interaction.reply(fail(`🔒 **${destino.nome}** está fechado para você. ${ACESSOS[destino.requer].falta}`));
    return interaction.update(view(telaModos(profile, destino)));
  }
  await interaction.deferUpdate(); // trocar cargos pode passar de 3s
  const r = await V.partir(interaction.guild, interaction.user.id, destinoId, modoId);
  return interaction.editReply(view(r.error ? box(r.error) : telaCaminho(getProfile(interaction.user.id).viagem ?? { de: destinoId, para: destinoId, chega: r.chega * 1000 })));
}

module.exports = { abrir, handleTravel, telaDestinos, telaModos };
