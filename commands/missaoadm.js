// Staff: ferramentas das missões (o editor de verdade é o Estúdio, no site). Aqui: abrir eventos, encerrar missões e liberar repetições.
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { SQUADS } = require('../src/merits/store');
const store = require('../src/missions/store');
const runtime = require('../src/missions/runtime');
const { say, fail } = require('../src/combat/ui');

const siteUrl = () => (process.env.SITE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');

const missaoOpt = o => o.setName('missao').setDescription('Qual missão').setRequired(true).setAutocomplete(true);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('missaoadm')
    .setDescription('Staff: ferramentas das missões')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('estudio').setDescription('O link do Estúdio de Missões (onde a staff cria e edita)'))
    .addSubcommand(s => s.setName('evento').setDescription('Abre ou fecha uma missão de EVENTO para todos os jogadores')
      .addStringOption(missaoOpt)
      .addStringOption(o => o.setName('estado').setDescription('Abrir ou fechar').setRequired(true).addChoices({ name: 'Abrir', value: 'abrir' }, { name: 'Fechar', value: 'fechar' })))
    .addSubcommand(s => s.setName('mural').setDescription('Define o canal do mural de missões do CT de um esquadrão (ou tira o mural)')
      .addStringOption(o => o.setName('esquadrao').setDescription('Qual esquadrão').setRequired(true).setAutocomplete(true))
      .addChannelOption(o => o.setName('canal').setDescription('O canal do CT (deixe vazio para tirar o mural)').addChannelTypes(ChannelType.GuildText, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.GuildAnnouncement)))
    .addSubcommand(s => s.setName('ativas').setDescription('Lista as missões em andamento'))
    .addSubcommand(s => s.setName('concluir').setDescription('Conclui (e paga) a missão de um jogador')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true)).addStringOption(missaoOpt))
    .addSubcommand(s => s.setName('encerrar').setDescription('Encerra, como fracassada, a missão de um jogador')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true)).addStringOption(missaoOpt))
    .addSubcommand(s => s.setName('resetar').setDescription('Zera as missões para testar de novo (de um jogador, de uma missão ou de todos)')
      .addUserOption(o => o.setName('jogador').setDescription('Quem (vazio = todos os jogadores)'))
      .addStringOption(o => o.setName('missao').setDescription('Qual missão (vazio = todas)').setAutocomplete(true))
      .addBooleanOption(o => o.setName('confirmar').setDescription('Obrigatório ao zerar TODAS as missões de TODOS os jogadores')))
    .addSubcommand(s => s.setName('liberar').setDescription('Deixa um jogador pegar de novo uma missão que ele já concluiu')
      .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true)).addStringOption(missaoOpt)),

  async autocomplete(interaction) {
    const q = String(interaction.options.getFocused()).toLowerCase();
    if (interaction.options.getFocused(true).name === 'esquadrao') {
      return interaction.respond(SQUADS.filter(s => s.name.toLowerCase().includes(q)).map(s => ({ name: s.name, value: s.id })));
    }
    const lista = store.missoes().filter(m => m.nome.toLowerCase().includes(q) || m.id.includes(q)).slice(0, 25);
    return interaction.respond(lista.map(m => ({ name: `${m.nome} (${m.status.toLowerCase()})`.slice(0, 100), value: m.id })));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const reply = c => interaction.reply(say(c, { ephemeral: true }));
    if (sub === 'estudio') return reply(`🎬 **Estúdio de Missões:** ${siteUrl()}/#/estudio\n-# Entre com o Discord; só quem tem a permissão de gerenciar o servidor vê o Estúdio.`);
    if (sub === 'mural') {
      const esq = SQUADS.find(s => s.id === interaction.options.getString('esquadrao'));
      if (!esq) return interaction.reply(fail('Esse esquadrão não existe.'));
      const canal = interaction.options.getChannel('canal');
      const extras = store.extras();
      extras.murais ??= {};
      if (!canal) {
        delete extras.murais[esq.id];
        store.salvar();
        return reply(`🪧 O mural dos **${esq.name}** foi tirado.`);
      }
      const outro = Object.keys(extras.murais).find(id => id !== esq.id && extras.murais[id] === canal.id);
      if (outro) return interaction.reply(fail(`Esse canal já é o mural dos ${SQUADS.find(s => s.id === outro)?.name ?? outro}. Cada esquadrão tem o seu.`));
      extras.murais[esq.id] = canal.id;
      store.salvar();
      return reply(`🪧 Mural dos **${esq.name}**: ${canal}. Os integrantes usam \`/procurar\` lá para ver as missões de mural.`);
    }
    if (sub === 'ativas') {
      const cenas = store.todasAsCenas().filter(c => c.status === 'ATIVA');
      if (!cenas.length) return reply('Nenhuma missão em andamento.');
      return reply(cenas.slice(0, 30).map(c => `**${store.missao(c.missaoId)?.nome ?? c.missaoId}** · ${c.membros.map(id => `<@${id}>`).join(', ')} · etapa \`${c.estado.etapa}\``).join('\n'));
    }
    if (sub === 'resetar') {
      const user = interaction.options.getUser('jogador');
      const id = interaction.options.getString('missao');
      const alvo = id ? store.missao(id) : null;
      if (id && !alvo) return interaction.reply(fail('Essa missão não existe.'));
      if (!user && !alvo && !interaction.options.getBoolean('confirmar')) return interaction.reply(fail('Isso zera **todas** as missões de **todos** os jogadores. Se é isso mesmo, rode de novo com `confirmar: True`. Para testar só a sua, escolha o `jogador`.'));
      const emAndamento = await runtime.resetar(user?.id, alvo?.id);
      const historico = store.zerarHistoricos(user?.id, alvo?.id);
      return interaction.reply(say(`🔄 Missões zeradas (${user ? user.displayName : 'todos os jogadores'}, ${alvo ? alvo.nome : 'todas as missões'}): **${emAndamento}** em andamento encerrada(s) e **${historico}** registro(s) de conclusão apagado(s). Já dá para pegar de novo pelo \`/missoes\`.\n-# Não paga nada e não mexe nas missões diárias e semanais.`, { ephemeral: true }));
    }
    const m = store.missao(interaction.options.getString('missao'));
    if (!m) return interaction.reply(fail('Essa missão não existe.'));
    if (sub === 'evento') {
      const abrir = interaction.options.getString('estado') === 'abrir';
      const pub = store.publicada(m.id);
      if (!pub) return interaction.reply(fail('Essa missão não está publicada.'));
      if (pub.json.meta.categoria !== 'EVENTO') return interaction.reply(fail('Só missões de categoria EVENTO abrem e fecham assim. As de HISTORIA ficam sempre abertas.'));
      const extras = store.extras();
      extras.eventosAbertos ??= {};
      if (abrir) extras.eventosAbertos[m.id] = true; else delete extras.eventosAbertos[m.id];
      store.salvar();
      return reply(`${abrir ? '🎪 Evento aberto' : '🔒 Evento fechado'}: **${m.nome}**. ${abrir ? 'Aparece na aba Eventos do `/missoes`.' : 'Quem já está nele termina.'}`);
    }
    const user = interaction.options.getUser('jogador');
    if (sub === 'liberar') {
      const h = store.historicoDe(user.id, m.id);
      store.zerarHistorico(user.id, m.id); // zera o histórico: a missão volta a ser pegável
      return reply(`✅ ${user} pode pegar **${m.nome}** de novo${h.concluidas ? '' : ' (ela nem estava concluída)'}.`);
    }
    const cena = store.cenaAtivaDaMissao(user.id, m.id);
    if (!cena) return interaction.reply(fail(`${user.displayName} não está nessa missão agora.`));
    await runtime.forcar(cena.id, sub === 'concluir' ? 'concluir' : 'falhar');
    return reply(sub === 'concluir' ? `✅ **${m.nome}** concluída para a cena de ${user} (todo o grupo recebe a recompensa).` : `✅ **${m.nome}** encerrada como fracassada.`);
  },
};
