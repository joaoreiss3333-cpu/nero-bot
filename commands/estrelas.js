// /estrelas: a parte da staff das Estrelas dos Esquadrões (o painel dos jogadores é o /esquadrao). Fica escondido de
// quem não tem Gerenciar Servidor; o cargo de staff escolhido em /estrelas configurar staff também pode usar, desde que
// o servidor libere o comando para ele (Configurações do servidor → Integrações → bot → /estrelas). Toda mudança de pontos ou de temporada pede confirmação por botão
// (mc:ok:<token> / mc:no:<token>). O pedido confirmado é conferido de novo antes de gravar.
const crypto = require('crypto');
const {
  SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const store = require('../src/merits/store');
const view = require('../src/merits/view');
const members = require('../src/merits/members');
const ranks = require('../src/merits/ranks');

const CONFIRM_MS = 10 * 60 * 1000;
const pending = new Map(); // token -> { userId, kind, req, expires }

const squadChoices = store.SQUADS.map(s => ({ name: s.name, value: s.id }));
const activityChoices = store.ACTIVITIES.map(a => ({ name: a.name, value: a.id }));

const ephemeral = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });

function hasRole(member, roleId) {
  if (!roleId || !member) return false;
  return member.roles?.cache ? member.roles.cache.has(roleId) : !!member.roles?.includes?.(roleId);
}
const isAdmin = interaction => !!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
const isStaff = interaction => isAdmin(interaction) || hasRole(interaction.member, store.config().staffRoleId);

// Menções e IDs colados no campo "participantes" (sem repetir, no máximo 25)
function parseParticipants(raw) {
  if (!raw) return [];
  const ids = [...raw.matchAll(/<@!?(\d{17,20})>|\b(\d{17,20})\b/g)].map(m => m[1] ?? m[2]);
  return [...new Set(ids)].slice(0, 25);
}

function confirmButtons(token, label) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`mc:ok:${token}`).setLabel(label).setStyle(ButtonStyle.Success).setEmoji('✅'),
    new ButtonBuilder().setCustomId(`mc:no:${token}`).setLabel('Cancelar').setStyle(ButtonStyle.Secondary).setEmoji('❌'),
  );
}

function askConfirm(interaction, kind, req, preview, label) {
  for (const [t, p] of pending) if (p.expires < Date.now()) pending.delete(t);
  const token = crypto.randomBytes(6).toString('hex');
  pending.set(token, { userId: interaction.user.id, kind, req, expires: Date.now() + CONFIRM_MS });
  return interaction.reply({
    content: `${preview}\n\n-# Confira e confirme. Este pedido vale por 10 minutos.`,
    components: [confirmButtons(token, label)],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

function previewEntry(req, entry) {
  const squad = store.getSquad(req.squad).name;
  const act = entry.activity ? store.activity(entry.activity).name : null;
  const lines = [`**${squad}: ${entry.amount > 0 ? '+' : '−'}${Math.abs(entry.amount)} estrelas**`];
  if (entry.corrects) lines.push(`Correção do registro #${entry.corrects} (o original fica no histórico).`);
  if (act) lines.push(`Atividade: ${act}`);
  if (entry.code) lines.push(`Código: \`${entry.code}\``);
  lines.push(`Justificativa: ${entry.reason}`);
  if (entry.participants.length) lines.push(`Participantes: ${entry.participants.map(id => `<@${id}>`).join(', ')}`);
  return lines.join('\n');
}

// ---------- Subcomandos ----------
function adicionar(interaction) {
  const o = interaction.options;
  const req = {
    op: 'adicionar', squad: o.getString('esquadrao'), reason: o.getString('justificativa'), activity: o.getString('atividade'),
    amount: o.getInteger('quantidade'), code: o.getString('codigo'), participants: parseParticipants(o.getString('participantes')),
  };
  const res = store.validate(req);
  if (res.error) return ephemeral(interaction, res.error);
  return askConfirm(interaction, 'entry', req, `Conceder estrelas?\n${previewEntry(req, res.entry)}`, 'Conceder');
}

function remover(interaction) {
  const o = interaction.options;
  const req = { op: 'remover', squad: o.getString('esquadrao'), reason: o.getString('justificativa'), amount: o.getInteger('quantidade'), corrects: o.getInteger('corrige') };
  const res = store.validate(req);
  if (res.error) return ephemeral(interaction, res.error);
  return askConfirm(interaction, 'entry', req, `Remover estrelas?\n${previewEntry(req, res.entry)}`, 'Remover');
}

// Estrelas e títulos de uma pessoa (rank de Cavaleiro Mágico)
const TITLES = { grao: 'Grão Cavaleiro Mágico', rei_mago: 'Rei Mago', nenhum: 'nenhum título' };
function titleError(req) {
  if (req.title === 'grao' && store.personalStars(req.user) < ranks.GRAO_STARS) {
    return `Para ser Grão Cavaleiro Mágico são ${ranks.GRAO_STARS} estrelas, e <@${req.user}> tem ${store.personalStars(req.user)}.`;
  }
  if (req.title === 'nenhum' ? !store.titleOf(req.user) : store.titleOf(req.user) === req.title) return `<@${req.user}> já está assim.`;
  return null;
}
function cavaleiro(interaction, sub) {
  const o = interaction.options;
  const target = o.getUser('jogador');
  if (target.bot) return ephemeral(interaction, 'Bots não são Cavaleiros Mágicos.');
  const user = target.id;
  if (sub === 'estrelas') {
    const req = { user, amount: o.getInteger('quantidade'), reason: o.getString('justificativa').trim() };
    const total = store.personalStars(user) + req.amount;
    if (!req.amount) return ephemeral(interaction, 'A quantidade não pode ser zero.');
    if (total < 0) return ephemeral(interaction, `<@${user}> só tem ${store.personalStars(user)} estrela(s).`);
    return askConfirm(interaction, 'personal', req,
      `${req.amount > 0 ? 'Dar' : 'Tirar'} estrelas de cavaleiro?\n<@${user}>: ${store.personalStars(user)} → **${total}** (${ranks.byStars(total).name})\nJustificativa: ${req.reason}\n-# Só mexe na carreira da pessoa, não no esquadrão.`, 'Confirmar');
  }
  const req = { user, title: o.getString('titulo') };
  const error = titleError(req);
  if (error) return ephemeral(interaction, error);
  const old = req.title === 'rei_mago' && store.reiMago();
  return askConfirm(interaction, 'title', req, `<@${user}> passa a ter: **${TITLES[req.title]}**.${old ? `\n<@${old}> deixa de ser o Rei Mago.` : ''}`, 'Confirmar');
}

function historico(interaction) {
  const squad = interaction.options.getString('esquadrao') ?? 'all';
  return interaction.reply({ ...view.history(squad, 0), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

function temporada(interaction, sub) {
  if (sub === 'ver') return interaction.reply({ ...view.seasonsPage(0) });
  if (!isStaff(interaction)) return ephemeral(interaction, 'Só a staff pode iniciar ou encerrar temporadas.');
  if (sub === 'iniciar') {
    const name = interaction.options.getString('nome').trim();
    if (store.activeSeason()) return ephemeral(interaction, `Já existe uma temporada ativa (**${store.activeSeason().name}**). Encerre-a antes.`);
    return askConfirm(interaction, 'start', { name },
      `Iniciar a temporada **${name}**?\nO ranking da temporada começa do zero. O ranking histórico continua como está.`, 'Iniciar');
  }
  const season = store.activeSeason();
  if (!season) return ephemeral(interaction, 'Não há temporada ativa.');
  const top = store.standings(season.id);
  const leaders = top.filter(r => r.pos === 1 && r.points > 0);
  return askConfirm(interaction, 'end', { seasonId: season.id },
    `Encerrar a temporada **${season.name}**?\n${top.slice(0, 3).map(r => `${r.pos}º ${r.name}: ${r.points}`).join('\n')}\n`
    + `${leaders.length ? `Vencedor registrado: **${leaders.map(r => r.name).join(', ')}**` : 'Ninguém pontuou: a temporada fica sem vencedor.'}\n`
    + 'O resultado fica guardado para sempre. Depois disso, use `/estrelas temporada iniciar` para a próxima.', 'Encerrar');
}

function configurar(interaction, sub) {
  if (!isAdmin(interaction)) return ephemeral(interaction, 'Só quem tem a permissão **Gerenciar Servidor** pode mudar a configuração das estrelas.');
  const o = interaction.options;
  if (sub === 'esquadrao') {
    const squad = store.getSquad(o.getString('esquadrao'));
    const role = o.getRole('cargo'), captain = o.getRole('capitao'), vice = o.getRole('vice');
    if (!role && !captain && !vice) return ephemeral(interaction, 'Escolha pelo menos um cargo: `cargo`, `capitao` ou `vice`.');
    if (role) {
      const taken = store.SQUADS.find(s => s.id !== squad.id && store.squadConfig(s.id).roleId === role.id);
      if (taken) return ephemeral(interaction, `O cargo ${role} já está ligado a **${taken.name}**.`);
    }
    store.setSquadRoles(squad.id, { roleId: role?.id, captainRoleId: captain?.id, viceRoleId: vice?.id });
    members.forget(interaction.guildId);
    const cfg = store.squadConfig(squad.id);
    const show = id => (id ? `<@&${id}>` : 'não definido');
    return ephemeral(interaction, `**${squad.name}** configurado.\nCargo: ${show(cfg.roleId)} · Capitão: ${show(cfg.captainRoleId)} · Vice: ${show(cfg.viceRoleId)}`);
  }
  if (sub === 'valor') {
    const act = store.activity(o.getString('atividade'));
    const min = o.getInteger('minimo');
    const max = o.getInteger('maximo') ?? min;
    if (max < min) return ephemeral(interaction, 'O máximo não pode ser menor que o mínimo.');
    store.setActivityValue(act.id, min, max);
    return ephemeral(interaction, `**${act.name}** agora vale ${min === max ? min : `de ${min} a ${max}`} estrelas.`);
  }
  if (sub === 'staff') {
    const role = o.getRole('cargo');
    store.setStaffRole(role?.id ?? null);
    return ephemeral(interaction, role
      ? `Agora o cargo ${role} também pode dar e tirar estrelas e cuidar das temporadas (a configuração continua só com quem tem Gerenciar Servidor).`
      : 'Cargo de staff removido: só quem tem Gerenciar Servidor cuida das estrelas.');
  }
  if (sub === 'titulo') {
    const title = o.getString('texto')?.trim() || null;
    store.setRewardTitle(title);
    return ephemeral(interaction, title
      ? `Os vencedores de temporada aparecem com o título **${title}** na página do esquadrão.`
      : 'Título removido: os vencedores aparecem como "Campeão da temporada".');
  }
  // ver
  const cfg = store.config();
  const show = id => (id ? `<@&${id}>` : '—');
  const lines = [
    '**Esquadrões** (cargo · capitão · vice)',
    ...store.SQUADS.map(s => { const c = store.squadConfig(s.id); return `${s.name}: ${show(c.roleId)} · ${show(c.captainRoleId)} · ${show(c.viceRoleId)}`; }),
    '', '**Valores**',
    ...store.activities().map(a => `${a.name}: ${a.min === a.max ? a.min : `${a.min} a ${a.max}`}`),
    '', `**Cargo de staff:** ${show(cfg.staffRoleId)} (além de Gerenciar Servidor)`,
    `**Título do vencedor:** ${cfg.rewardTitle ?? 'Campeão da temporada (padrão)'}`,
  ];
  return ephemeral(interaction, lines.join('\n'));
}

// ---------- Confirmação ----------
async function handleMeritConfirm(interaction) {
  const [, action, token] = interaction.customId.split(':');
  const p = pending.get(token);
  if (!p || p.expires < Date.now()) {
    pending.delete(token);
    return interaction.update({ content: 'Este pedido expirou (ou o bot reiniciou). Use o comando de novo.', components: [] });
  }
  if (p.userId !== interaction.user.id) return ephemeral(interaction, 'Só quem fez o pedido pode confirmar.');
  pending.delete(token); // antes de gravar: um segundo clique não grava duas vezes
  if (action === 'no') return interaction.update({ content: 'Cancelado. Nada foi alterado.', components: [] });
  if (!isStaff(interaction)) return interaction.update({ content: 'Você não tem mais permissão para isso.', components: [] });

  const done = content => interaction.update({ content, components: [], allowedMentions: { parse: [] } });
  if (p.kind === 'entry') {
    const res = store.record(p.req, interaction.user.id);
    if (res.error) return done(`Nada foi alterado: ${res.error}`);
    return done(`Registrado como **#${res.entry.id}**.\n${previewEntry(p.req, res.entry)}`);
  }
  if (p.kind === 'personal') {
    const res = store.recordPersonal(p.req, interaction.user.id);
    if (res.error) return done(`Nada foi alterado: ${res.error}`);
    return done(`<@${p.req.user}> agora tem **${store.personalStars(p.req.user)}** estrelas: **${ranks.rankOf(p.req.user).name}**.`);
  }
  if (p.kind === 'title') {
    const error = titleError(p.req);
    if (error) return done(`Nada foi alterado: ${error}`);
    store.setTitle(p.req.user, p.req.title === 'nenhum' ? null : p.req.title);
    return done(`<@${p.req.user}> agora é **${ranks.rankOf(p.req.user).name}**.`);
  }
  if (p.kind === 'start') {
    const res = store.startSeason(p.req.name, interaction.user.id);
    if (res.error) return done(`Nada foi alterado: ${res.error}`);
    return done(`A temporada **${res.season.name}** começou.`);
  }
  if (p.kind === 'end') {
    if (store.activeSeason()?.id !== p.req.seasonId) return done('Nada foi alterado: essa temporada já foi encerrada.');
    const res = store.endSeason(interaction.user.id);
    if (res.error) return done(`Nada foi alterado: ${res.error}`);
    const winners = res.season.winners.map(id => store.getSquad(id).name);
    return done(`A temporada **${res.season.name}** foi encerrada.${winners.length ? ` Vencedor: **${winners.join(', ')}**.` : ' Sem vencedor.'}`);
  }
  return done('Pedido desconhecido.');
}

const squadOpt = (o, required = true) => o.setName('esquadrao').setDescription('Qual esquadrão').setRequired(required).addChoices(...squadChoices);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('estrelas')
    .setDescription('Staff: estrelas dos esquadrões (dar, tirar, histórico, temporadas e configuração)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('adicionar').setDescription('Staff: concede estrelas a um esquadrão')
      .addStringOption(squadOpt)
      .addStringOption(o => o.setName('justificativa').setDescription('Por que o esquadrão ganhou as estrelas').setRequired(true).setMaxLength(500))
      .addStringOption(o => o.setName('atividade').setDescription('Tipo de atividade (usa o valor configurado)').addChoices(...activityChoices))
      .addIntegerOption(o => o.setName('quantidade').setDescription('Quantas estrelas (obrigatório sem atividade ou quando ela tem faixa)').setMinValue(1).setMaxValue(store.MAX_AMOUNT))
      .addStringOption(o => o.setName('participantes').setDescription('Mencione quem participou (@fulano @ciclano)').setMaxLength(1000))
      .addStringOption(o => o.setName('codigo').setDescription('Código da missão/evento: impede dar estrelas duas vezes pela mesma atividade').setMaxLength(60)))
    .addSubcommand(s => s.setName('remover').setDescription('Staff: tira estrelas de um esquadrão (ou corrige um registro)')
      .addStringOption(squadOpt)
      .addStringOption(o => o.setName('justificativa').setDescription('Por que as estrelas estão sendo tiradas').setRequired(true).setMaxLength(500))
      .addIntegerOption(o => o.setName('quantidade').setDescription('Quantas estrelas tirar').setMinValue(1).setMaxValue(store.MAX_AMOUNT))
      .addIntegerOption(o => o.setName('corrige').setDescription('Número do registro (#) que está sendo corrigido').setMinValue(1)))
    .addSubcommand(s => s.setName('historico').setDescription('Staff: consulta todos os registros de estrelas')
      .addStringOption(o => squadOpt(o, false)))
    .addSubcommandGroup(g => g.setName('cavaleiro').setDescription('Staff: estrelas e títulos de uma pessoa')
      .addSubcommand(s => s.setName('estrelas').setDescription('Dá (ou tira, com número negativo) estrelas pessoais')
        .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true))
        .addIntegerOption(o => o.setName('quantidade').setDescription('Quantas (negativo tira)').setRequired(true).setMinValue(-store.MAX_PERSONAL).setMaxValue(store.MAX_PERSONAL))
        .addStringOption(o => o.setName('justificativa').setDescription('Por quê (aparece no /cavaleiro)').setRequired(true).setMinLength(5).setMaxLength(200)))
      .addSubcommand(s => s.setName('titulo').setDescription('Nomeia Grão Cavaleiro Mágico ou Rei Mago (ou tira o título)')
        .addUserOption(o => o.setName('jogador').setDescription('Quem').setRequired(true))
        .addStringOption(o => o.setName('titulo').setDescription('Qual título').setRequired(true).addChoices(
          { name: 'Grão Cavaleiro Mágico', value: 'grao' }, { name: 'Rei Mago (só um)', value: 'rei_mago' }, { name: 'Nenhum (volta ao rank das estrelas)', value: 'nenhum' }))))
    .addSubcommandGroup(g => g.setName('temporada').setDescription('Temporadas de estrelas')
      .addSubcommand(s => s.setName('ver').setDescription('Mostra a temporada atual e as anteriores'))
      .addSubcommand(s => s.setName('iniciar').setDescription('Staff: inicia uma nova temporada')
        .addStringOption(o => o.setName('nome').setDescription('Nome da temporada').setRequired(true).setMinLength(2).setMaxLength(60)))
      .addSubcommand(s => s.setName('encerrar').setDescription('Staff: encerra a temporada atual e registra o vencedor')))
    .addSubcommandGroup(g => g.setName('configurar').setDescription('Staff: configuração das estrelas')
      .addSubcommand(s => s.setName('esquadrao').setDescription('Liga os cargos do Discord a um esquadrão')
        .addStringOption(squadOpt)
        .addRoleOption(o => o.setName('cargo').setDescription('Cargo de quem é do esquadrão'))
        .addRoleOption(o => o.setName('capitao').setDescription('Cargo que marca o capitão'))
        .addRoleOption(o => o.setName('vice').setDescription('Cargo que marca o vice-capitão')))
      .addSubcommand(s => s.setName('valor').setDescription('Muda quantas estrelas uma atividade vale')
        .addStringOption(o => o.setName('atividade').setDescription('Qual atividade').setRequired(true).addChoices(...activityChoices))
        .addIntegerOption(o => o.setName('minimo').setDescription('Valor (ou o mínimo da faixa)').setRequired(true).setMinValue(1).setMaxValue(store.MAX_AMOUNT))
        .addIntegerOption(o => o.setName('maximo').setDescription('Máximo da faixa (vazio = valor fixo)').setMinValue(1).setMaxValue(store.MAX_AMOUNT)))
      .addSubcommand(s => s.setName('staff').setDescription('Escolhe o cargo de staff que cuida das estrelas (vazio = remove)')
        .addRoleOption(o => o.setName('cargo').setDescription('Cargo da staff')))
      .addSubcommand(s => s.setName('titulo').setDescription('Título cosmético do esquadrão vencedor da temporada (vazio = padrão)')
        .addStringOption(o => o.setName('texto').setDescription('Ex.: Esquadrão mais prestigiado da temporada').setMaxLength(60)))
      .addSubcommand(s => s.setName('ver').setDescription('Mostra a configuração atual'))),

  async execute(interaction) {
    if (!interaction.guild) return ephemeral(interaction, 'As estrelas só funcionam dentro do servidor.');
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    if (group === 'temporada') return temporada(interaction, sub);
    if (group === 'configurar') return configurar(interaction, sub);
    if (!isStaff(interaction)) return ephemeral(interaction, 'Só a staff pode usar esse comando. Para ver as estrelas, use `/esquadrao`.');
    if (group === 'cavaleiro') return cavaleiro(interaction, sub);
    if (sub === 'adicionar') return adicionar(interaction);
    if (sub === 'remover') return remover(interaction);
    if (sub === 'historico') return historico(interaction);
  },

  handleMeritConfirm,
  parseParticipants,
};
