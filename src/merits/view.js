// Telas do painel de estrelas (/esquadrao). Os botões levam tudo o que precisam no customId (mr:<tela>:<args>) e
// releem os dados a cada clique: não guardam nada em memória, então não expiram nem quebram quando o bot reinicia.
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, SectionBuilder, ThumbnailBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, StringSelectMenuBuilder, AttachmentBuilder,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const { EMBED_COLOR } = require('../combat/config');
const store = require('./store');
const ranks = require('./ranks');
const { roster, squadOf } = require('./members');
const { allProfiles } = require('../combat/profiles');
const { itemIcon } = require('../combat/emojiSkin');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

// Emblema de cada esquadrão: assets/esquadroes/<id>.png (ex.: touros_negros.png). Sem a imagem, usa o ícone do cargo, se houver.
// O Discord busca a imagem pelo endereço público dela no GitHub (anexar o arquivo na mensagem não mostrava o emblema).
const EMBLEM_URL = 'https://raw.githubusercontent.com/joaoreiss3333-cpu/nero-bot/main/assets/esquadroes';
const EMBLEM_DIR = path.join(__dirname, '..', '..', 'assets', 'esquadroes');
function emblem(squadId) {
  const file = path.join(EMBLEM_DIR, `${squadId}.png`);
  return fs.existsSync(file) ? `${EMBLEM_URL}/${squadId}.png` : null;
}

const MEMBERS_PER_PAGE = 15; // uma linha por pessoa (o menu "Ver um cavaleiro" aceita até 25)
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

// O rosto de um cavaleiro: o retrato da ficha do personagem, reduzido e anexado na mensagem; sem ficha, o avatar do Discord.
// Devolve { url, file } (file = o anexo que precisa ir junto, ou null).
const FACE = 256;
const faces = new Map(); // userId -> { key, png } (o retrato só é reduzido de novo se o arquivo mudar)
async function faceOf(member, userId) {
  const avatar = { url: member?.displayAvatarURL({ size: FACE }) ?? null, file: null };
  const src = allProfiles()[userId]?.portraitUrl;
  if (!src) return avatar;
  try {
    const key = /^https?:/.test(src) ? src : `${src}:${fs.statSync(src).mtimeMs}`;
    if (faces.get(userId)?.key !== key) {
      const img = await loadImage(src);
      const side = Math.min(img.width, img.height); // quadrado do alto da imagem, onde fica o rosto
      const canvas = createCanvas(FACE, FACE);
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, 0, side, side, 0, 0, FACE, FACE);
      faces.set(userId, { key, png: canvas.toBuffer('image/png') });
    }
    const name = `retrato_${userId}.png`;
    return { url: `attachment://${name}`, file: new AttachmentBuilder(faces.get(userId).png, { name }) };
  } catch (err) {
    console.error(`[estrelas] retrato de ${userId}:`, err.message);
    return avatar;
  }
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
  const names = ms => ms.map(m => allProfiles()[m.id]?.name ?? m.displayName).join(', ');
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

  // Integrantes: nome do personagem, rank e estrelas (a foto fica no /cavaleiro)
  // Capitão e vice na frente; os outros, de quem tem mais estrelas para quem tem menos
  const post = x => (x.role === 'capitao' ? 0 : x.role === 'vice' ? 1 : 2);
  const members = (!r.error && cfg.roleId ? [...info.members] : [])
    .sort((x, y) => post(x) - post(y) || store.personalStars(y.member.id) - store.personalStars(x.member.id));
  const pages = Math.max(1, Math.ceil(members.length / MEMBERS_PER_PAGE));
  const p = Math.min(Math.max(page, 0), pages - 1);
  let shown = [];
  if (members.length) {
    shown = members.slice(p * MEMBERS_PER_PAGE, (p + 1) * MEMBERS_PER_PAGE);
    const lines = shown.map(({ member, role }) => `**${cut(allProfiles()[member.id]?.name ?? member.displayName, 40)}**${POSTS[role] ? ` (${POSTS[role]})` : ''} · 🎖️ ${ranks.rankOf(member.id).name} · ⭐ ${store.personalStars(member.id)}`);
    c.addSeparatorComponents(sep())
      .addTextDisplayComponents(text(`### Integrantes${pages > 1 ? ` · página ${p + 1} de ${pages}` : ''}\n${lines.join('\n')}`));
  }
  const conflicts = r.conflicts.filter(x => x.squads.includes(squadId));
  if (conflicts.length) {
    c.addTextDisplayComponents(text(`-# ⚠️ Fora da contagem por terem cargo de mais de um esquadrão: ${conflicts.map(x => x.member.displayName).join(', ')}`));
  }

  if (shown.length) {
    c.addActionRowComponents(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId('mr:kn').setPlaceholder('Ver um cavaleiro')
      .addOptions(shown.map(({ member }) => {
        const rank = ranks.rankOf(member.id);
        return { label: cut(allProfiles()[member.id]?.name ?? member.displayName, 100), description: rank.name, value: member.id, emoji: itemIcon(`rank_${rank.group}`, '🎖️') };
      }))));
  }
  c.addActionRowComponents(row(
    ...pager(`mr:sq:${squadId}`, p, pages),
    btn(`mr:hist:${squadId}:0`, 'Histórico', ButtonStyle.Secondary, '📜'),
    btn('mr:squads', 'Voltar', ButtonStyle.Secondary, '⬅️'),
  ));
  return message(c);
}

// ---------- O cavaleiro (/cavaleiro): rank, estrelas e esquadrão de uma pessoa ----------
const POSTS = { capitao: 'Capitão', vice: 'Vice-capitão' };
// Barra do degrau: 1 quadradinho por estrela até 12; em degraus maiores, 10 quadradinhos divididos por igual
function bar(done, total) {
  const size = total <= 12 ? total : 10;
  const n = Math.max(0, Math.min(size, Math.floor((done / total) * size)));
  return `${'▰'.repeat(n)}${'▱'.repeat(size - n)}`;
}

async function knightPage(guild, userId) {
  const member = await guild.members.fetch(userId).catch(() => null);
  const squad = squadOf(member);
  const title = store.titleOf(userId);
  const stars = store.personalStars(userId);
  const rank = ranks.rankOf(userId);
  const name = allProfiles()[userId]?.name ?? member?.displayName ?? 'Desconhecido';
  const knight = squad || title; // sem esquadrão (e sem título), ainda não é Cavaleiro Mágico
  const face = await faceOf(member, userId);

  const head = [`-# Registro dos Cavaleiros Mágicos do Reino Clover\n## ${name}`];
  if (knight) {
    head.push(`### 🎖️ ${rank.name}`);
    head.push(`**Esquadrão:** ${squad ? `${squad.name}${POSTS[squad.role] ? ` · ${POSTS[squad.role]}` : ''}` : 'nenhum'}`);
  } else head.push('Ainda não é Cavaleiro Mágico: precisa entrar em um esquadrão.');
  head.push(`**Estrelas:** ⭐ ${stars}`);
  const c = container();
  if (face.url) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(head.join('\n'))).setThumbnailAccessory(new ThumbnailBuilder().setURL(face.url)));
  else c.addTextDisplayComponents(text(head.join('\n')));

  if (knight) {
    const next = ranks.nextOf(rank);
    const lines = [];
    if (next) {
      // Só o que conta deste rank para o próximo (o total fica lá em cima)
      const missing = next.stars - stars;
      const step = next.stars - rank.stars;
      const done = Math.min(step, stars - rank.stars);
      lines.push('### Próximo rank', `🎖️ ${next.name}`, `${bar(done, step)} **${done}** de ${step} estrelas`);
      if (missing > 0) lines.push(`-# ${missing === 1 ? 'Falta 1 estrela' : `Faltam ${missing} estrelas`}.${next === ranks.GRAO ? ' Depois, a nomeação é da staff.' : ''}`);
      else lines.push('-# Já tem as estrelas: falta a nomeação da staff.');
    } else lines.push(rank === ranks.REI_MAGO ? '### O topo do Reino Clover\nSó existe um Rei Mago.' : '### O rank mais alto dos cavaleiros\nAcima dele, só o Rei Mago.');
    lines.push('', `**Missões do mural que pode pegar:** rank ${ranks.missionsOf(rank).join(', ')}`);
    c.addSeparatorComponents(sep()).addTextDisplayComponents(text(lines.join('\n')));
  }

  const recent = store.personalEntries(userId);
  c.addSeparatorComponents(sep()).addTextDisplayComponents(text(`### Últimas estrelas\n${recent.length
    ? recent.slice(0, 5).map(e => `${signed(e.amount)} · ${cut(e.reason, 60)} · ${ts(e.at)}`).join('\n')
    : '-# Nenhuma ainda. Elas vêm das missões do mural do esquadrão (`/procurar` no CT).'}`));

  c.addActionRowComponents(row(
    ...(squad ? [btn(`mr:sq:${squad.id}:0`, squad.name, ButtonStyle.Primary, '🛡️')] : []),
    btn(`mr:ranks:${userId}`, 'Todos os ranks', ButtonStyle.Secondary, '📖'),
  ));
  return face.file ? { ...message(c), files: [face.file] } : message(c);
}

// A escada inteira, do topo para baixo. `userId`: marca onde a pessoa está (e o botão volta para ela)
function ranksPage(userId) {
  const mine = ranks.rankOf(userId);
  const mark = r => (r === mine ? ' ◂ **aqui**' : '');
  const c = container().addTextDisplayComponents(text(
    '## Ranks dos Cavaleiros Mágicos\nAs estrelas vêm das missões do mural do esquadrão: quem participa ganha para si, e o esquadrão também ganha.'));
  const block = lines => c.addSeparatorComponents(sep()).addTextDisplayComponents(text(lines.join('\n')));
  block([`### 🎖️ Rei Mago${mark(ranks.REI_MAGO)}`, 'Um só no reino, escolhido pela staff.',
    `### 🎖️ Grão Cavaleiro Mágico${mark(ranks.GRAO)}`, `⭐ ${ranks.GRAO_STARS} e a nomeação da staff · missões até rank S`]);
  for (const g of ['senior', 'intermediario', 'junior']) {
    block([`### 🎖️ ${ranks.GROUPS[g].name}`, `-# Missões até rank ${ranks.GROUPS[g].missions.at(-1)}`,
      ...ranks.LADDER.filter(r => r.group === g).reverse().map(r => `${r.name.replace(`${ranks.GROUPS[g].name} `, '')} · ⭐ ${r.stars}${mark(r)}`)]);
  }
  c.addActionRowComponents(row(btn(`mr:kn:${userId}`, 'Voltar', ButtonStyle.Secondary, '⬅️')));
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
  if (view === 'kn') return knightPage(guild, a);
  if (view === 'ranks') return ranksPage(a);
  if (view === 'seas') return seasonsPage(Number(a) || 0);
  return home(guild);
}

async function handleMeritButton(interaction) {
  if (!interaction.guild) return interaction.reply({ content: 'O painel de estrelas só funciona dentro do servidor.', flags: MessageFlags.Ephemeral });
  await interaction.deferUpdate(); // a lista de integrantes pode demorar mais de 3s
  // attachments: [] tira imagens anexadas por versões antigas desta tela
  const id = interaction.isStringSelectMenu?.() ? `${interaction.customId}:${interaction.values[0]}` : interaction.customId; // menu "Ver um cavaleiro"
  return interaction.editReply({ ...await render(interaction.guild, id), attachments: [] });
}

module.exports = { home, render, knightPage, history, seasonsPage, entryBlock, handleMeritButton };
