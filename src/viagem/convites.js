// Convites do /viajar: quem tem vassoura ou magia de transporte leva outras pessoas do mesmo lugar. Cada uma precisa aceitar.
// Ficam só na memória: se o bot reiniciar, o convite morre e é só usar /viajar de novo. Botões: vj:convite:<ação>:<quem convidou>
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getProfile } = require('../combat/profiles');
const { box, view, fail } = require('../combat/ui');
const { iconeTexto } = require('./lugares');
const V = require('./viagem');

const PRAZO = 2 * 60_000;
const convites = new Map(); // quem convidou -> { dono, de, para, modo, pessoas: Map(id -> 'espera' | 'vai' | 'nao'), fim, relogio, editar }

const SITUACAO = { espera: '⏳ ainda não respondeu', vai: '✅ vai junto', nao: '❌ não vai' };
const aceitos = c => [...c.pessoas].filter(([, s]) => s === 'vai').map(([id]) => id);

function telaConvite(c) {
  const botao = (acao, nome, estilo) => new ButtonBuilder().setCustomId(`vj:convite:${acao}:${c.dono}`).setLabel(nome).setStyle(estilo);
  return box([
    `## ${c.modo.emoji} Convite de viagem\n<@${c.dono}> vai para ${iconeTexto(c.para)} **${c.para.nome}** com **${c.modo.nome}** e quer levar:`,
    [...c.pessoas].map(([id, s]) => `<@${id}> — ${SITUACAO[s]}`).join('\n'),
    `-# A viagem começa quando todos responderem. O convite vence <t:${Math.floor(c.fim / 1000)}:R>. No caminho, cada um só vê o canal da viagem.`,
  ]).addActionRowComponents(new ActionRowBuilder().addComponents(
    botao('aceitar', 'Embarcar', ButtonStyle.Success), botao('recusar', 'Recusar', ButtonStyle.Secondary),
    botao('partir', 'Partir agora', ButtonStyle.Primary), botao('cancelar', 'Cancelar', ButtonStyle.Danger)));
}

// Tira o convite da lista. Só quem consegue tirar segue adiante: dois cliques juntos não fazem duas viagens.
function fechar(c) {
  if (convites.get(c.dono) !== c) return false;
  clearTimeout(c.relogio);
  return convites.delete(c.dono);
}

const encerrar = (c, texto) => c.editar?.(view(box(texto))).catch(err => console.error('[viagem] Convite:', err.message));

function cancelar(dono, texto = 'O convite de viagem foi cancelado.') {
  const c = convites.get(dono);
  if (c && fechar(c)) encerrar(c, texto);
}

// Quem escolheu as pessoas no menu: confere cada uma e publica o convite no canal
async function convidar(interaction, para, modo) {
  const dono = interaction.user.id;
  const de = V.lugarDe(getProfile(dono));
  const ids = [...new Set(interaction.values)];
  if (ids.includes(dono)) return interaction.reply(fail('Você já vai na viagem: escolha só as outras pessoas.'));
  if (ids.length + 1 > modo.vagas) return interaction.reply(fail(`**${modo.nome}** leva no máximo ${modo.vagas} pessoas, contando você.`));
  const erro = V.bloqueio(dono, getProfile(dono)) ?? (V.temAcesso(getProfile(dono), para.requer) ? null : `🔒 **${para.nome}** está fechado para você.`);
  if (erro) return interaction.reply(fail(erro));
  const problemas = ids.map(id => [id, V.impede(id, de, para)]).filter(([, m]) => m);
  if (problemas.length) return interaction.reply(fail(['Não dá para levar todo mundo que você escolheu:', problemas.map(([id, m]) => `<@${id}> ${m}.`).join('\n')]));

  cancelar(dono, 'Este convite foi trocado por um novo.');
  const c = { dono, de, para, modo, pessoas: new Map(ids.map(id => [id, 'espera'])), fim: Date.now() + PRAZO };
  convites.set(dono, c);
  c.relogio = setTimeout(() => { if (fechar(c)) encerrar(c, `⏳ O convite de <@${dono}> para **${para.nome}** venceu. É só usar \`/viajar\` de novo.`); }, PRAZO);
  c.relogio.unref?.();
  try {
    await interaction.update(view(box(`${modo.emoji} Convite enviado neste canal. Você parte quando todos responderem, ou quando clicar em **Partir agora**.`)));
    const msg = await interaction.followUp({ ...view(telaConvite(c)), allowedMentions: { users: ids } });
    c.editar = corpo => interaction.editReply({ message: msg.id, ...corpo, allowedMentions: { users: [] } });
  } catch (err) {
    fechar(c);
    throw err;
  }
}

async function partir(interaction, c) {
  const r = await V.partir(interaction.guild, c.dono, c.para.id, c.modo.id, aceitos(c));
  const texto = r.error ? [`A viagem de <@${c.dono}> não começou.`, r.error]
    : [`${c.modo.emoji} ${V.mencoes([c.dono, ...r.foram])} ${r.foram.length ? 'partiram' : 'partiu'} para **${c.para.nome}**.`,
      r.ficaram.map(f => `<@${f.id}> ficou: ${f.motivo}.`).join('\n')];
  return interaction.editReply({ ...view(box(texto)), allowedMentions: { users: [] } });
}

async function responder(interaction) {
  const [, , acao, dono] = interaction.customId.split(':');
  const eu = interaction.user.id, c = convites.get(dono);
  if (!c) return interaction.update(view(box('Este convite de viagem não vale mais.')));
  const atualizar = () => interaction.update({ ...view(telaConvite(c)), allowedMentions: { users: [] } });

  if (acao === 'partir' || acao === 'cancelar') {
    if (eu !== dono) return interaction.reply(fail('Só quem convidou pode fazer isso.'));
    fechar(c);
    if (acao === 'cancelar') return interaction.update(view(box(`<@${dono}> cancelou a viagem para **${c.para.nome}**.`)));
    await interaction.deferUpdate();
    return partir(interaction, c);
  }

  if (!c.pessoas.has(eu)) return interaction.reply(fail(eu === dono ? 'Você já vai: espere os convidados ou clique em **Partir agora**.' : 'Este convite não é para você.'));
  if (acao === 'aceitar') {
    const motivo = V.impede(eu, c.de, c.para);
    if (motivo) return interaction.reply(fail(`Você não pode embarcar agora: ${motivo}.`));
    if ([...convites.values()].some(o => o !== c && o.pessoas.get(eu) === 'vai')) return interaction.reply(fail('Você já aceitou outro convite de viagem. Recuse aquele antes.'));
  }
  c.pessoas.set(eu, acao === 'aceitar' ? 'vai' : 'nao');
  if ([...c.pessoas.values()].includes('espera')) return atualizar();
  fechar(c);
  if (!aceitos(c).length) return interaction.update(view(box(`Ninguém embarcou na viagem de <@${dono}> para **${c.para.nome}**. Para ir sozinho, use \`/viajar\` de novo.`)));
  await interaction.deferUpdate();
  return partir(interaction, c);
}

module.exports = { convites, convidar, responder, cancelar };
