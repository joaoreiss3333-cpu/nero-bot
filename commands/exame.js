// /exame: o Exame de Admissão dos Cavaleiros Mágicos (staff). A staff inscreve os candidatos no canal e inicia;
// a partir daí o exame corre sozinho. Fases: 1ª a vassoura (src/exame/vassouraRun.js), 2ª o tiro ao alvo (src/exame/tiroRun.js) 3ª a parede (src/exame/paredeRun.js) e 4ª o x1 (src/exame/dueloRun.js, comando /x1 para os candidatos escolherem o adversário), uma depois da outra.
// As inscrições ficam na memória: se o bot reiniciar, é só inscrever de novo.
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getProfile } = require('../src/combat/profiles');
const broom = require('../src/exame/vassouraRun');
const target = require('../src/exame/tiroRun');
const wall = require('../src/exame/paredeRun');
const duel = require('../src/exame/dueloRun');
const act = require('../src/exame/atividade'); // as três primeiras fases como Atividade do Discord

const { darVassouras } = require('../src/viagem/viagem');
const { say } = require('../src/combat/ui');

const MAX_CANDIDATES = 25;
const signups = new Map(); // id do canal -> Set de ids dos candidatos

// Menções e IDs colados no campo (sem repetir)
const parseIds = raw => [...new Set([...(raw ?? '').matchAll(/<@!?(\d{17,20})>|\b(\d{17,20})\b/g)].map(m => m[1] ?? m[2]))];
const reply = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
const running = channelId => broom.running(channelId) || target.running(channelId) || wall.running(channelId) || duel.running(channelId) || act.running(channelId); // qualquer fase
const mention = id => `<@${id}>`;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('exame')
    .setDescription('Staff: Exame de Admissão dos Cavaleiros Mágicos')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('inscrever').setDescription('Staff: coloca candidatos na lista deste canal')
      .addStringOption(o => o.setName('candidatos').setDescription('Mencione (@) os candidatos, ou cole os IDs').setRequired(true)))
    .addSubcommand(s => s.setName('remover').setDescription('Staff: tira candidatos da lista deste canal')
      .addStringOption(o => o.setName('candidatos').setDescription('Mencione (@) ou cole os IDs').setRequired(true)))
    .addSubcommand(s => s.setName('lista').setDescription('Staff: mostra quem está inscrito neste canal'))
    .addSubcommand(s => s.setName('iniciar').setDescription('Staff: começa o exame neste canal com os inscritos')
      .addStringOption(o => o.setName('fase').setDescription('Para testar: começar direto por uma fase (o normal é o exame completo)')
        .addChoices({ name: 'Exame completo', value: 'completo' }, { name: 'Só a vassoura (teste)', value: 'vassoura' }, { name: 'Só o tiro ao alvo (teste)', value: 'tiro' }, { name: 'Só a parede (teste)', value: 'parede' }, { name: 'Só o x1 (teste)', value: 'duelo' }))
      .addStringOption(o => o.setName('modo').setDescription('Como as fases vassoura, tiro e parede aparecem (o normal é a Atividade)')
        .addChoices({ name: 'Atividade do Discord (padrão)', value: 'atividade' }, { name: 'Clássico, em mensagens no canal', value: 'classico' })))
    .addSubcommand(s => s.setName('cancelar').setDescription('Staff: para o exame que está rolando neste canal ou limpa a lista')),

  async execute(interaction) {
    // As Integrações do servidor podem liberar o comando para outros cargos: confere de novo aqui
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reply(interaction, 'Só a staff pode usar este comando.');
    const channelId = interaction.channelId;
    const sub = interaction.options.getSubcommand();
    const set = signups.get(channelId) ?? new Set();

    if (sub === 'inscrever' || sub === 'remover') {
      if (running(channelId)) return reply(interaction, 'Já tem um exame rolando neste canal. Espere acabar.');
      const ids = parseIds(interaction.options.getString('candidatos'));
      if (!ids.length) return reply(interaction, 'Não achei ninguém. Mencione os candidatos com @ ou cole os IDs.');
      if (sub === 'remover') {
        ids.forEach(id => set.delete(id));
      } else {
        const refused = ids.filter(id => !getProfile(id).name); // sem ficha aprovada, sem personagem
        const ok = ids.filter(id => !refused.includes(id));
        if (set.size + ok.filter(id => !set.has(id)).length > MAX_CANDIDATES) return reply(interaction, `O exame comporta no máximo ${MAX_CANDIDATES} candidatos.`);
        ok.forEach(id => set.add(id));
        signups.set(channelId, set);
        const extra = refused.length ? `\n⚠️ Sem ficha aprovada, ficaram de fora: ${refused.map(mention).join(', ')}` : '';
        return reply(interaction, `✅ Inscritos neste canal (${set.size}): ${[...set].map(mention).join(', ')}${extra}`);
      }
      signups.set(channelId, set);
      return reply(interaction, `✅ Restam ${set.size} inscrito(s): ${[...set].map(mention).join(', ') || 'ninguém'}`);
    }

    if (sub === 'lista') {
      return reply(interaction, set.size ? `📋 Inscritos neste canal (${set.size}): ${[...set].map(mention).join(', ')}` : 'Ninguém inscrito neste canal. Use `/exame inscrever`.');
    }

    if (sub === 'cancelar') {
      if (act.cancel(channelId) || broom.cancel(channelId) || target.cancel(channelId) || wall.cancel(channelId) || duel.cancel(channelId)) return reply(interaction, '🛑 Cancelando o exame: ele para no fim da rajada atual.');
      signups.delete(channelId);
      return reply(interaction, '🧹 A lista de inscritos deste canal foi limpa.');
    }

    // iniciar
    if (running(channelId)) return reply(interaction, 'Já tem um exame rolando neste canal.');
    if (!set.size) return reply(interaction, 'Ninguém inscrito neste canal. Use `/exame inscrever` antes.');
    const candidates = await Promise.all([...set].map(async id => {
      const member = await interaction.guild?.members.fetch(id).catch(() => null);
      const profile = getProfile(id);
      return { id, name: profile.name || member?.displayName || 'Candidato', avatarUrl: profile.portraitUrl ?? member?.displayAvatarURL({ extension: 'png', size: 256 }) };
    }));
    signups.delete(channelId);
    await reply(interaction, `▶️ ${{ vassoura: 'Teste da vassoura', tiro: 'Teste do tiro ao alvo', parede: 'Teste da parede', duelo: 'Teste do x1' }[interaction.options.getString('fase')] ?? 'Exame'} iniciado com ${candidates.length} candidato(s).`);
    (async () => {
      const chosen = interaction.options.getString('fase');
      const only = chosen && chosen !== 'completo' ? chosen : null; // teste ('tiro', 'parede' ou 'duelo'): pula as fases de antes, todos com 0 ponto
      // Exame completo até o fim (não cancelado): cada candidato ganha a Vassoura Mágica, que deixa o /viajar mais rápido
      const finish = async result => {
        const got = result && darVassouras(result.map(c => c.id));
        if (got?.length) await interaction.channel.send({ ...say(`🧹 Por terminar o exame, ${got.map(mention).join(', ')} ${got.length > 1 ? 'receberam' : 'recebeu'} uma **Vassoura Mágica**! Ela aparece no \`/viajar\` e encurta o caminho.`), allowedMentions: { users: got } });
      };
      const zero = candidates.map(c => ({ id: c.id, name: c.name, score: 0 }));
      if (interaction.options.getString('modo') !== 'classico' && only !== 'duelo') { // as fases vassoura, tiro e parede juntas, na Atividade
        const after = await act.runActivityExam(interaction.channel, candidates, { phases: only ? [only] : ['vassoura', 'tiro', 'parede'] });
        if (after && !only) await finish(await duel.runDuelPhase(interaction.channel, after, candidates)); // teste de uma fase só: termina aqui, sem o x1
        else if (after) await interaction.channel.send('✅ Teste da fase terminado.');
        return;
      }
      const afterBroom = only && only !== 'vassoura' ? zero : await broom.runBroomPhase(interaction.channel, candidates);
      const afterTarget = !afterBroom ? null : only === 'parede' || only === 'duelo' ? afterBroom : await target.runTargetPhase(interaction.channel, afterBroom);
      const afterWall = !afterTarget ? null : only === 'duelo' ? afterTarget : await wall.runWallPhase(interaction.channel, afterTarget);
      if (afterWall) {
        const result = await duel.runDuelPhase(interaction.channel, afterWall, candidates);
        if (!only) await finish(result);
      } // as notas vão somadas de fase em fase: as próximas entram aqui
    })().catch(err => {
      console.error('Erro no exame:', err);
      interaction.channel.send('⚠️ O exame parou por causa de um erro.').catch(() => {});
    });
  },
};
