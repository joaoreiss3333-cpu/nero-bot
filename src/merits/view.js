// Telas do painel de estrelas (/esquadrao). Os botões levam tudo o que precisam no customId (mr:<tela>:<args>) e
// releem os dados a cada clique: não guardam nada em memória, então não expiram nem quebram quando o bot reinicia.
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, SectionBuilder, ThumbnailBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const { EMBED_COLOR } = require('../combat/config');
const store = require('./store');
const { roster } = require('./members');

// Emblema de cada esquadrão: assets/esquadroes/<id>.png (ex.: touros_negros.png). Sem a imagem, usa o ícone do cargo, se houver.
// O Discord busca a imagem pelo endereço público dela no GitHub (anexar o arquivo na mensagem não mostrava o emblema).
const EMBLEM_URL = 'https://raw.githubusercontent.com/joaoreiss3333-cpu/nero-bot/main/assets/esquadroes';
const EMBLEM_DIR = path.join(__dirname, '..', '..', 'assets', 'esquadroes');
function emblem(squadId) {
  const file = path.join(EMBLEM_DIR, `${squadId}.png`);
  return fs.existsSync(file) ? `${EMBLEM_URL}/${squadId}.png` : null;
}

const MEMBERS_PER_PAGE = 5;
const ENTRIES_PER_PAGE = 5;
const SEASONS_PER_PAGE = 4;
const ROMAN = ['I', 'II', 'III'];

const ts = (iso, style = 'd') => `<t:${Math.floor(new Date(iso).getTime() / 1000)}:${style}>`;
const posLabel = pos => (pos <= 3 ? `**${ROMAN[pos - 1]}**` : `${pos}º`);
const plural = (n, one, many) => `${n} ${Math.abs(n) === 1 ? one : many}`;
const signed = n => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const squadName = id => store.getSquad(id)?.name ?? id;

const text = content => new TextDisplayBuilder().setContent(content);
const sep = (big = false) => new SeparatorBuilder().setSpacing(big ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);
const btn = (id, label, style = ButtonStyle.Secondary, emoji) => {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
};
const row = (...buttons) => new ActionRowBuilder().addComponents(buttons);

const container = () => new ContainerBuilder().setAccentColor(EMBED_COLOR);
const message = c => ({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });

const header = subtitle => text(`## Estrelas dos Esquadrões\n-# Registro oficial dos Cavaleiros Mágicos do Reino Clover${subtitle ? ` · ${subtitle}` : ''}`);

function seasonLine() {
  const s = store.activeSeason();
  return s ? `**Temporada:** ${s.name} · desde ${ts(s.start, 'D')}` : '**Temporada:** nenhuma em andamento';
}

// Botões de páginas: ⬅️ / ➡️ só aparecem quando há para onde ir
function pager(base, page, pages) {
  const out = [];
  if (page > 0) out.push(btn(`${base}:${page - 1}`, 'Anterior', ButtonStyle.Secondary, '⬅️'));
  if (page < pages - 1) out.push(btn(`${base}:${page + 1}`, 'Próxima', ButtonStyle.Secondary, '➡️'));
  return out;
}

const navRow = () => row(
  btn('mr:rank:temporada', 'Ranking', ButtonStyle.Primary, '🏆'),
  btn('mr:squads', 'Esquadrões', ButtonStyle.Secondary, '🛡️'),
  btn('mr:hist:all:0', 'Histórico', ButtonStyle.Secondary, '📜'),
  btn('mr:seas:0', 'Temporadas', ButtonStyle.Secondary, '📖'),
);

function rankingLines(list, counts) {
  return list.map(r => {
    const members = counts?.[r.squad] != null ? ` · ${plural(counts[r.squad], 'integrante', 'integrantes')}` : '';
    const name = r.pos <= 3 ? `**${r.name}**` : r.name;
    return `${posLabel(r.pos)} · ${name} — ${plural(r.points, 'estrela', 'estrelas')}${members}`;
  });
}

// Quantos integrantes cada esquadrão tem (null se a lista não estiver disponível ou o cargo não estiver ligado)
function memberCounts(r) {
  if (r.error) return null;
  return Object.fromEntries(Object.entries(r.squads).map(([id, s]) => [id, s.configured ? s.members.length : null]));
}

// ---------- Telas ----------
async function home(guild) {
  const r = await roster(guild);
  const season = store.activeSeason();
  const list = store.standings(season?.id ?? null);
  const lines = rankingLines(list, memberCounts(r));
  const c = container()
    .addTextDisplayComponents(header(), text(seasonLine()))
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(text(`${season ? '### Ranking da temporada' : '### Ranking histórico'}\n${lines.slice(0, 3).join('\n')}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text(lines.slice(3).join('\n')));
  const notes = [];
  if (!season) notes.push('Sem temporada em andamento: mostrando as estrelas de toda a história.');
  if (r.error) notes.push(r.error);
  if (notes.length) c.addTextDisplayComponents(text(notes.map(n => `-# ${n}`).join('\n')));
  c.addActionRowComponents(navRow());
  return message(c);
}

function ranking(mode) {
  const season = store.activeSeason();
  const historic = mode === 'historico' || !season;
  const list = store.standings(historic ? null : season.id);
  const c = container()
    .addTextDisplayComponents(header(historic ? 'Ranking histórico' : 'Ranking da temporada'), text(historic
      ? 'Todas as estrelas conquistadas ao longo da história do Reino Clover.'
      : `${seasonLine()}\nEstrelas conquistadas nesta temporada.`))
    .addSeparatorComponents(sep(true))
    .addTextDisplayComponents(text(rankingLines(list).join('\n')))
    .addActionRowComponents(row(
      ...(season ? [btn(`mr:rank:${historic ? 'temporada' : 'historico'}`, historic ? 'Ver temporada' : 'Ver histórico', ButtonStyle.Primary, '🏆')] : []),
      btn('mr:squads', 'Esquadrões', ButtonStyle.Secondary, '🛡️'),
      btn('mr:home', 'Voltar', ButtonStyle.Secondary, '⬅️'),
    ));
  return message(c);
}

function squadList() {
  const buttons = store.SQUADS.map(s => btn(`mr:sq:${s.id}:0`, s.name, ButtonStyle.Secondary));
  const c = container()
    .addTextDisplayComponents(header('Esquadrões'), text('Escolha um esquadrão para ver os integrantes, as estrelas e as conquistas.'))
    .addSeparatorComponents(sep(true))
    .addActionRowComponents(row(...buttons.slice(0, 4)), row(...buttons.slice(4, 9))) // até 5 botões por fileira
    .addActionRowComponents(row(btn('mr:home', 'Voltar', ButtonStyle.Secondary, '⬅️')));
  return message(c);
}

async function squadPage(guild, squadId, page) {
  const squad = store.getSquad(squadId);
  if (!squad) return home(guild);
  const cfg = store.squadConfig(squadId);
  const season = store.activeSeason();
  const list = store.standings(season?.id ?? null);
  const me = list.find(r => r.squad === squadId);
  const r = await roster(guild);
  const info = r.squads[squadId];
  const role = cfg.roleId ? guild.roles.cache.get(cfg.roleId) : null;

  // Identificação
  const names = ms => ms.map(m => m.displayName).join(', ');
  const ident = [
    `## ${squad.name}`,
    season
      ? `**Posição:** ${me.pos}º de ${list.length} · **Temporada:** ${plural(me.points, 'estrela', 'estrelas')} · **Histórico:** ${plural(me.historic, 'estrela', 'estrelas')}`
      : `**Posição histórica:** ${me.pos}º de ${list.length} · **Histórico:** ${plural(me.historic, 'estrela', 'estrelas')}`,
  ];
  if (!cfg.roleId) ident.push('-# O cargo deste esquadrão ainda não foi ligado pela staff (`/estrelas configurar esquadrao`).');
  else if (r.error) ident.push(`-# ${r.error}`);
  else {
    ident.push(`**Integrantes:** ${info.members.length}`);
    if (cfg.captainRoleId) ident.push(`**Capitão:** ${info.captains.length ? names(info.captains) : 'vago'}`);
    if (cfg.viceRoleId) ident.push(`**Vice-capitão:** ${info.vices.length ? names(info.vices) : 'vago'}`);
  }
  // Conquistas: temporadas vencidas
  const won = store.seasons().filter(s => s.winners?.includes(squadId));
  if (won.length) {
    const title = store.config().rewardTitle ?? 'Campeão da temporada';
    ident.push(`🏆 **${title}:** ${won.map(s => s.name).join(', ')}`);
  }

  const c = container();
  const icon = emblem(squadId) ?? role?.iconURL?.({ size: 128 });
  if (icon) {
    c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(ident.join('\n'))).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)));
  } else c.addTextDisplayComponents(text(ident.join('\n')));

  // Últimas atividades
  const recent = store.entries({ squad: squadId }).slice(0, 3);
  c.addSeparatorComponents(sep())
    .addTextDisplayComponents(text(`### Últimas atividades\n${recent.length
      ? recent.map(e => `${signed(e.amount)} · ${cut(entryTitle(e), 60)} · ${ts(e.at)}`).join('\n')
      : '-# Nenhuma estrela registrada ainda.'}`));

  // Integrantes (com avatar)
  const members = !r.error && cfg.roleId ? info.members : [];
  const pages = Math.max(1, Math.ceil(members.length / MEMBERS_PER_PAGE));
  const p = Math.min(Math.max(page, 0), pages - 1);
  if (members.length) {
    c.addSeparatorComponents(sep())
      .addTextDisplayComponents(text(`### Integrantes${pages > 1 ? ` · página ${p + 1} de ${pages}` : ''}`));
    for (const { member, role: post } of members.slice(p * MEMBERS_PER_PAGE, (p + 1) * MEMBERS_PER_PAGE)) {
      const tag = post === 'capitao' ? '\n-# Capitão' : post === 'vice' ? '\n-# Vice-capitão' : '';
      c.addSectionComponents(new SectionBuilder()
        .addTextDisplayComponents(text(`**${member.displayName}**${tag}`))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(member.displayAvatarURL({ size: 128 }))));
    }
  }
  const conflicts = r.conflicts.filter(x => x.squads.includes(squadId));
  if (conflicts.length) {
    c.addTextDisplayComponents(text(`-# ⚠️ Fora da contagem por terem cargo de mais de um esquadrão: ${conflicts.map(x => x.member.displayName).join(', ')}`));
  }

  c.addActionRowComponents(row(
    ...pager(`mr:sq:${squadId}`, p, pages),
    btn(`mr:hist:${squadId}:0`, 'Histórico', ButtonStyle.Secondary, '📜'),
    btn('mr:squads', 'Voltar', ButtonStyle.Secondary, '⬅️'),
  ));
  return message(c);
}

function entryTitle(e) {
  if (e.op === 'correcao') return `Correção do registro #${e.corrects}`;
  if (e.op === 'remover') return 'Remoção de estrelas';
  return store.activity(e.activity)?.name ?? 'Estrelas concedidas';
}

function entryBlock(e) {
  const corr = store.correctionOf(e.id);
  const season = store.getSeason(e.season);
  const lines = [
    `**#${e.id} · ${squadName(e.squad)} · ${signed(e.amount)}** — ${entryTitle(e)}`,
    `**Justificativa:** ${cut(e.reason, 300)}`,
  ];
  if (e.code) lines.push(`**Código:** \`${e.code}\``);
  if (e.participants?.length) lines.push(`**Participantes:** ${e.participants.map(id => `<@${id}>`).join(', ')}`);
  lines.push(`-# Responsável: <@${e.by}> · ${ts(e.at, 'f')}${season ? ` · ${season.name}` : ''}${corr ? ` · corrigido no #${corr.id}` : ''}`);
  return lines.join('\n');
}

function history(squadId, page) {
  const squad = squadId === 'all' ? null : store.getSquad(squadId);
  const list = store.entries({ squad: squad?.id ?? null });
  const pages = Math.max(1, Math.ceil(list.length / ENTRIES_PER_PAGE));
  const p = Math.min(Math.max(page, 0), pages - 1);
  const c = container()
    .addTextDisplayComponents(header(squad ? `Histórico · ${squad.name}` : 'Histórico'),
      text(`${plural(list.length, 'registro', 'registros')}${pages > 1 ? ` · página ${p + 1} de ${pages}` : ''}`));
  const slice = list.slice(p * ENTRIES_PER_PAGE, (p + 1) * ENTRIES_PER_PAGE);
  if (!slice.length) c.addTextDisplayComponents(text('-# Nenhuma estrela registrada ainda.'));
  for (const e of slice) c.addSeparatorComponents(sep()).addTextDisplayComponents(text(entryBlock(e)));
  c.addActionRowComponents(row(
    ...pager(`mr:hist:${squadId}`, p, pages),
    btn(squad ? `mr:sq:${squad.id}:0` : 'mr:home', 'Voltar', ButtonStyle.Secondary, '⬅️'),
  ));
  return message(c);
}

function seasonsPage(page) {
  const list = store.seasons();
  const pages = Math.max(1, Math.ceil(list.length / SEASONS_PER_PAGE));
  const p = Math.min(Math.max(page, 0), pages - 1);
  const c = container().addTextDisplayComponents(header('Temporadas'));
  if (!list.length) c.addTextDisplayComponents(text('-# Nenhuma temporada foi iniciada ainda.'));
  for (const s of list.slice(p * SEASONS_PER_PAGE, (p + 1) * SEASONS_PER_PAGE)) {
    const lines = [`### ${s.name}`, s.end ? `${ts(s.start)} até ${ts(s.end)}` : `Em andamento desde ${ts(s.start)}`];
    if (s.end) {
      lines.push(s.winners?.length ? `🏆 **Vencedor:** ${s.winners.map(squadName).join(', ')}` : '-# Sem vencedor (ninguém pontuou).');
      lines.push(s.final.filter(r => r.pos <= 3).map(r => `${posLabel(r.pos)} · ${squadName(r.squad)} — ${plural(r.points, 'estrela', 'estrelas')}`).join('\n'));
    } else {
      const top = store.standings(s.id).filter(r => r.pos <= 3);
      lines.push(top.map(r => `${posLabel(r.pos)} · ${r.name} — ${plural(r.points, 'estrela', 'estrelas')}`).join('\n'));
    }
    c.addSeparatorComponents(sep()).addTextDisplayComponents(text(lines.join('\n')));
  }
  c.addActionRowComponents(row(...pager('mr:seas', p, pages), btn('mr:home', 'Voltar', ButtonStyle.Secondary, '⬅️')));
  return message(c);
}

// Monta a tela pedida pelo customId (mr:...). Qualquer pessoa pode navegar: são informações públicas.
async function render(guild, customId) {
  const [, view, a, b] = customId.split(':');
  const page = Number(b) || 0;
  if (view === 'rank') return ranking(a);
  if (view === 'squads') return squadList();
  if (view === 'sq') return squadPage(guild, a, page);
  if (view === 'hist') return history(a, page);
  if (view === 'seas') return seasonsPage(Number(a) || 0);
  return home(guild);
}

async function handleMeritButton(interaction) {
  if (!interaction.guild) return interaction.reply({ content: 'O painel de estrelas só funciona dentro do servidor.', flags: MessageFlags.Ephemeral });
  await interaction.deferUpdate(); // a lista de integrantes pode demorar mais de 3s
  // attachments: [] tira imagens anexadas por versões antigas desta tela
  return interaction.editReply({ ...await render(interaction.guild, interaction.customId), attachments: [] });
}

module.exports = { home, render, history, seasonsPage, entryBlock, handleMeritButton };
