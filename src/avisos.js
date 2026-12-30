// Canal de notificações: um painel com um botão por aviso. Clicar dá o cargo, clicar de novo tira. Quem cria o canal e envia
// (ou atualiza) o painel é a staff, com /painelavisos. Os cargos já existem no servidor e são achados pelo nome (src/nomes.js):
// o bot não cria nenhum. Os botões guardam só qual é o aviso (av:<id>), então continuam valendo depois de reiniciar.
const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  MessageFlags, OverwriteType, PermissionFlagsBits: P, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder,
} = require('discord.js');
const { chave, achar, naoEntrega, emojiDe } = require('./nomes');
const { travarEscrita, permissoesDe } = require('./canais');
const { say } = require('./combat/ui');

const CANAL = '│・🔔〃：𝔑otificações';
const CATEGORIA = 'Recepção';
const ACIMA = 'Boas-Vindas'; // o canal novo fica logo abaixo deste
const COR = 0xd9a62e;
const BANNER = path.join(__dirname, '..', 'assets', 'avisos', 'banner.jpg'); // opcional
const MOTIVO = 'Painel de notificações';

const AVISOS = [
  { id: 'jornal', nome: 'Jornal', frase: 'as notícias do que acontece no reino' },
  { id: 'trocas', nome: 'Trocas', frase: 'quando alguém quer trocar itens' },
  { id: 'avisos', nome: 'Avisos', frase: 'os comunicados importantes da staff' },
  { id: 'leaks', nome: 'Leaks', frase: 'o que está vindo por aí' },
  { id: 'eventos', nome: 'Eventos', frase: 'quando um evento vai começar' },
  { id: 'atualizacoes', nome: 'Atualizações', frase: 'o que mudou no bot e no servidor' },
  { id: 'sorteios', nome: 'Sorteios', frase: 'quando abre um sorteio' },
];

// O cargo de um aviso: { cargo } ou { problema } (texto para a staff)
function cargoDo(guild, aviso) {
  const { item, problema } = achar(guild.roles.cache, aviso.nome);
  if (!item) return { problema };
  const recusa = naoEntrega(item);
  return recusa ? { problema: recusa } : { cargo: item };
}

// ---------------- Painel ----------------
const texto = content => new TextDisplayBuilder().setContent(content);
const linha = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

// `prontos`: [{ aviso, cargo }]
function painel(prontos) {
  const c = new ContainerBuilder().setAccentColor(COR);
  const files = [];
  if (fs.existsSync(BANNER)) {
    files.push(new AttachmentBuilder(BANNER, { name: 'banner.jpg' }));
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://banner.jpg')));
  }
  const itens = prontos.map(({ aviso, cargo }) => ({ ...aviso, emoji: emojiDe(cargo.name) }));
  c.addTextDisplayComponents(texto('# 🔔 O que você quer receber?\nEscolha abaixo o que te interessa. Você só é marcado no que escolher e pode mudar quando quiser.'))
    .addSeparatorComponents(linha())
    .addTextDisplayComponents(texto(itens.map(i => `${i.emoji ? `${i.emoji} ` : ''}**${i.nome}**: ${i.frase}`).join('\n')))
    .addSeparatorComponents(linha());
  const botoes = itens.map(i => {
    const b = new ButtonBuilder().setCustomId(`av:${i.id}`).setLabel(i.nome).setStyle(ButtonStyle.Secondary);
    return i.emoji ? b.setEmoji(i.emoji) : b;
  });
  for (let i = 0; i < botoes.length; i += 4) c.addActionRowComponents(new ActionRowBuilder().addComponents(...botoes.slice(i, i + 4)));
  return { components: [c], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

// ---------------- Canal ----------------
// Todos veem, só o bot escreve
function permissoes(guild, atuais) {
  const bot = guild.members.me.id;
  const novas = travarEscrita(atuais, guild.id, new Map([[bot, OverwriteType.Member]]));
  for (const o of novas) {
    o.deny &= ~P.ViewChannel;
    if (o.id === guild.id) o.allow |= P.ViewChannel | P.ReadMessageHistory;
    if (o.id === bot) o.allow |= P.ViewChannel | P.ReadMessageHistory | P.EmbedLinks | P.AttachFiles;
  }
  return novas.filter(o => o.allow || o.deny);
}

// Acha o canal ou cria. Devolve { canal, criado, problemas } ou { error }.
async function prepararCanal(guild) {
  await guild.channels.fetch();
  const textos = guild.channels.cache.filter(c => c.type === ChannelType.GuildText);
  const jaTem = textos.filter(c => chave(c.name) === chave(CANAL));
  if (jaTem.size > 1) return { error: achar(textos, CANAL, 'o canal').problema };
  if (jaTem.size) {
    const canal = jaTem.first();
    await canal.permissionOverwrites.set(permissoes(guild, permissoesDe(canal)), MOTIVO);
    return { canal, criado: false, problemas: [] };
  }
  const { item: categoria, problema } = achar(guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory), CATEGORIA, 'a categoria');
  if (!categoria) return { error: problema };
  const acima = achar(textos.filter(c => c.parentId === categoria.id), ACIMA, 'o canal');
  const canal = await guild.channels.create({ name: CANAL, type: ChannelType.GuildText, parent: categoria.id, permissionOverwrites: permissoes(guild, []), reason: MOTIVO });
  const problemas = [];
  if (acima.item) {
    await canal.setPosition(acima.item.position + (canal.position < acima.item.position ? 0 : 1), { reason: MOTIVO })
      .catch(err => problemas.push(`Criei o canal, mas não consegui pôr abaixo de ${acima.item} (${err.message}). Arraste você.`));
  } else problemas.push(`${acima.problema} O canal novo ficou no fim da categoria.`);
  return { canal, criado: true, problemas };
}

// /painelavisos: canal + painel. Devolve { canal, criado, novo, problemas } ou { error }.
async function publicar(guild) {
  await guild.roles.fetch();
  const achados = AVISOS.map(aviso => ({ aviso, ...cargoDo(guild, aviso) }));
  const faltas = achados.filter(a => a.problema).map(a => a.problema);
  const prontos = achados.filter(a => a.cargo);
  if (!prontos.length) return { error: ['Nenhum cargo de aviso pôde ser usado, então não mexi em nada.', ...faltas].join('\n') };
  const { canal, criado, problemas, error } = await prepararCanal(guild);
  if (error) return { error: [error, ...faltas].join('\n') };
  const mensagens = await canal.messages.fetch({ limit: 100 });
  const antigo = mensagens.find(m => m.author.id === guild.client.user.id && JSON.stringify(m.components).includes('"av:'));
  if (antigo) await antigo.edit({ ...painel(prontos), attachments: [] }); // attachments: []: tira o banner antigo
  else await canal.send(painel(prontos));
  return { canal, criado, novo: !antigo, problemas: [...faltas, ...problemas] };
}

// ---------------- Botões ----------------
const filas = new Map(); // userId -> Promise: cliques seguidos da mesma pessoa, um de cada vez
function emFila(userId, tarefa) {
  const vez = (filas.get(userId) ?? Promise.resolve()).then(tarefa);
  const fim = vez.catch(() => {}).then(() => { if (filas.get(userId) === fim) filas.delete(userId); });
  filas.set(userId, fim);
  return vez;
}

async function handleAvisoButton(interaction) {
  const aviso = AVISOS.find(a => a.id === interaction.customId.split(':')[1]);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { guild, user } = interaction;
  const { cargo, problema } = aviso ? cargoDo(guild, aviso) : { problema: 'Esse botão é de um painel antigo.' };
  if (!cargo) return interaction.editReply(say(`Não consegui mudar agora. Mostre isto para a staff: ${problema}`));
  return emFila(user.id, async () => {
    const member = await guild.members.fetch({ user: user.id, force: true }); // com os cargos de agora
    const tinha = member.roles.cache.has(cargo.id);
    try {
      await (tinha ? member.roles.remove(cargo.id, MOTIVO) : member.roles.add(cargo.id, MOTIVO));
    } catch (err) {
      console.error('[avisos] Cargo:', err.message);
      return interaction.editReply(say('O Discord não deixou trocar o seu cargo. Tente de novo ou avise a staff.'));
    }
    require('./registro').refreshMember(guild, user.id); // acerta os separadores (nunca lança erro)
    const ligados = AVISOS.filter(a => (a === aviso ? !tinha : member.roles.cache.has(cargoDo(guild, a).cargo?.id)))
      .map(a => { const emoji = emojiDe(cargoDo(guild, a).cargo.name); return `${emoji ? `${emoji} ` : ''}**${a.nome}**`; });
    return interaction.editReply(say([
      tinha ? `🔕 Você não recebe mais **${aviso.nome}**.` : `🔔 Agora você recebe **${aviso.nome}**.`,
      ligados.length ? `Ligado agora:\n${ligados.join('\n')}` : 'Você está sem nenhum aviso ligado.',
    ]));
  });
}

module.exports = { AVISOS, CANAL, painel, publicar, handleAvisoButton };
