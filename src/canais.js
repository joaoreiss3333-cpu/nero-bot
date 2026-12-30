// Quem pode escrever em cada canal. Só mexe em escrever e criar tópico, nunca em quem enxerga.
// /arrumarcanais (staff) fecha a escrita dos canais de enfeite e dos canais de FECHADOS: só a staff e os bots escrevem neles.
// O que havia antes fica em data/permissoes-canais.json; /arrumarcanais desfazer devolve.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags, OverwriteType, PermissionFlagsBits: P } = require('discord.js');
const { chave, achar, deStaff } = require('./nomes');
const { box, view, say, fail } = require('./combat/ui');

const ESCREVER = P.SendMessages | P.SendMessagesInThreads | P.CreatePublicThreads | P.CreatePrivateThreads;

// Canais onde ninguém fala (achados pelo nome, src/nomes.js)
const FECHADOS = [
  'Boas-Vindas', 'Saídas', 'Sistema-Site',
  'Regras', 'Avisos', 'Eventos', 'Sorteios', 'Leaks', 'Atualizações', 'Formulário-Staff',
  'Boosts', 'Recompensa-Boost', 'Loja-Paga',
  'Parcerias', 'Franquia-Nexus', 'Guias-da-Comunidade',
  'Avaliar-Ficha',
  'Edital', 'Aprovados',
];
const BOTS = ['Bot Oficial', 'Bot']; // cargos dos bots
const MOTIVO = 'Canais onde ninguém fala (/arrumarcanais)';

// As permissões do canal com a escrita só para `podem` (Map: id → tipo, 0 cargo, 1 pessoa). O resto de cada permissão continua igual.
function travarEscrita(permissoes, todosId, podem) {
  const mapa = new Map(permissoes.map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }]));
  const pegar = (id, type = 0) => { if (!mapa.has(id)) mapa.set(id, { id, type, allow: 0n, deny: 0n }); return mapa.get(id); };
  for (const o of mapa.values()) if (!podem.has(o.id)) o.allow &= ~ESCREVER;
  pegar(todosId).deny |= ESCREVER;
  for (const [id, type] of podem) { const o = pegar(id, type); o.allow |= ESCREVER; o.deny &= ~ESCREVER; }
  return [...mapa.values()].filter(o => o.allow || o.deny);
}

// As permissões de agora de um canal do discord.js, no formato de travarEscrita
const permissoesDe = canal => [...canal.permissionOverwrites.cache.values()].map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));
const emTexto = lista => lista.map(o => ({ id: o.id, type: o.type, allow: String(o.allow), deny: String(o.deny) })).sort((a, b) => (a.id < b.id ? -1 : 1));
const iguais = (a, b) => JSON.stringify(emTexto(a)) === JSON.stringify(emTexto(b));

// ---------------- Quais canais ----------------
// Traços usados como linha: os de desenho (╭ ─ ━ │ ═), hífens e os que são letras em outra língua mas aqui servem de linha
const TRACO = /[\u2500-\u257F\u23AF\u25AC\p{Pd}_~=ー一丨ㅡㅣ|｜〡〢〣]/u;
// 'sim': só linha com um kanji no meio. 'parecido': também não tem letra comum, mas não é bem isso (a staff decide). null: canal comum.
function enfeite(nome) {
  if (chave(nome)) return null;
  const kanjis = [...String(nome)].filter(c => /\p{Script=Han}/u.test(c) && !TRACO.test(c)).length;
  const outrasLetras = [...String(nome)].some(c => /[\p{L}\p{N}]/u.test(c) && !/\p{Script=Han}/u.test(c) && !TRACO.test(c));
  return kanjis === 1 && TRACO.test(nome) && !outrasLetras ? 'sim' : 'parecido';
}

const DE_TEXTO = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia];
const COM_CONVERSA = [...DE_TEXTO, ChannelType.GuildVoice, ChannelType.GuildStageVoice]; // canal de voz também tem conversa escrita

function quaisCanais(guild) {
  const canais = [...guild.channels.cache.values()].filter(c => COM_CONVERSA.includes(c.type));
  const ordem = c => [c.parent?.rawPosition ?? -1, c.rawPosition];
  const emOrdem = lista => lista.sort((a, b) => ordem(a)[0] - ordem(b)[0] || ordem(a)[1] - ordem(b)[1]);
  const textos = new Map(canais.filter(c => DE_TEXTO.includes(c.type)).map(c => [c.id, c]));
  const achados = FECHADOS.map(nome => achar(textos, nome, 'o canal'));
  return {
    enfeites: emOrdem(canais.filter(c => enfeite(c.name) === 'sim')),
    nomeados: achados.filter(a => a.item).map(a => a.item),
    problemas: [
      ...achados.filter(a => a.problema).map(a => a.problema),
      ...canais.filter(c => enfeite(c.name) === 'parecido').map(c => `"${c.name}" parece enfeite, mas não é linha com um kanji: não mexo.`),
    ],
  };
}

// ---------------- Quem continua escrevendo ----------------
// A staff (cargos com permissão de staff e o cargo de staff do /estrelas) e os bots. Devolve { podem: Map, staff: [cargos], error }.
function quemEscreve(guild) {
  const bots = BOTS.map(nome => achar(guild.roles.cache, nome));
  const faltas = bots.filter(b => b.problema).map(b => b.problema);
  if (faltas.length) return { error: `${faltas.join('\n')}\nSem esses cargos, os outros bots perderiam a escrita. Arrume e use o comando de novo.` };
  const daEstrela = require('./merits/store').config().staffRoleId;
  const deBot = r => bots.some(b => b.item === r) || r.managed;
  const staff = [...guild.roles.cache.values()].filter(r => r.id !== guild.id && !deBot(r) && (deStaff(r) || r.id === daEstrela)).sort((a, b) => b.comparePositionTo(a));
  const podem = new Map([...bots.map(b => b.item), ...staff.filter(r => !r.permissions.has(P.Administrator))].map(r => [r.id, OverwriteType.Role])); // administrador já pode tudo
  const eu = guild.members.me;
  if (!eu.permissions.has(P.Administrator) && !eu.roles.cache.some(r => podem.has(r.id))) podem.set(eu.id, OverwriteType.Member); // este bot nunca se tranca fora
  return { podem, staff, bots: bots.map(b => b.item) };
}

// Permissão dada direto num canal a um bot (pelo cargo próprio dele ou à conta dele) ou a alguém da staff: continua escrevendo
async function diretosQueFicam(guild, canais, { staff }) {
  const ficam = new Map();
  for (const o of canais.flatMap(permissoesDe)) {
    if (!(BigInt(o.allow) & ESCREVER) || ficam.has(o.id)) continue;
    if (o.type === OverwriteType.Role) { if (guild.roles.cache.get(o.id)?.tags?.botId) ficam.set(o.id, o.type); continue; }
    const m = await guild.members.fetch(o.id).catch(() => null);
    if (m && (m.user.bot || m.permissions.has(P.Administrator) || staff.some(r => m.roles.cache.has(r.id)))) ficam.set(o.id, o.type);
  }
  return ficam;
}

// ---------------- Planos ----------------
// Um plano: { mudam: [{ canal, novas, perdem: [ids] }], ... , codigo }. O código muda se qualquer coisa mudar no servidor, e o
// botão Confirmar só vale para o plano que a pessoa leu.
const codigoDe = mudam => crypto.createHash('sha1').update(JSON.stringify(mudam.map(m => [m.canal.id, emTexto(m.antes), emTexto(m.novas)]))).digest('hex').slice(0, 12);

async function planoFechar(guild) {
  await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
  const quem = quemEscreve(guild);
  if (quem.error) return { error: quem.error };
  const { enfeites, nomeados, problemas } = quaisCanais(guild);
  const canais = [...new Set([...enfeites, ...nomeados])];
  const ficam = await diretosQueFicam(guild, canais, quem);
  const mudam = canais.map(canal => {
    const antes = permissoesDe(canal);
    // Os que ficam só entram nos canais onde já estavam
    const podem = new Map([...quem.podem, ...antes.filter(o => ficam.has(o.id) && o.allow & ESCREVER).map(o => [o.id, o.type])]);
    return { canal, antes, novas: travarEscrita(antes, guild.id, podem), enfeite: enfeites.includes(canal),
      perdem: antes.filter(o => o.id !== guild.id && !podem.has(o.id) && o.allow & ESCREVER) };
  }).filter(m => !iguais(m.antes, m.novas));
  return { ...quem, problemas, mudam, prontos: canais.length - mudam.length, codigo: codigoDe(mudam) };
}

const ARQUIVO = process.env.CANAIS_ARQUIVO || path.join(__dirname, '..', 'data', 'permissoes-canais.json'); // a variável existe só para os testes
function lerCopia() {
  try {
    return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err; // arquivo estragado: melhor parar do que perder as permissões antigas
  }
}
function salvarCopia(copia) {
  fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true });
  fs.writeFileSync(`${ARQUIVO}.tmp`, JSON.stringify(copia, null, 2));
  fs.renameSync(`${ARQUIVO}.tmp`, ARQUIVO);
}

// Devolve só a escrita de antes: quem enxerga pode ter mudado desde então (ex.: ferramentas/permissoes-viagem.js) e continua como está
function escritaDeAntes(agora, antes, existe) {
  const mapa = new Map(agora.map(o => [o.id, { id: o.id, type: o.type, allow: BigInt(o.allow) & ~ESCREVER, deny: BigInt(o.deny) & ~ESCREVER }]));
  for (const o of antes) {
    const [allow, deny] = [BigInt(o.allow) & ESCREVER, BigInt(o.deny) & ESCREVER];
    if ((!allow && !deny) || !existe(o)) continue;
    const x = mapa.get(o.id) ?? { id: o.id, type: o.type, allow: 0n, deny: 0n };
    mapa.set(o.id, { ...x, allow: x.allow | allow, deny: x.deny | deny });
  }
  return [...mapa.values()].filter(o => o.allow || o.deny);
}

async function planoDesfazer(guild) {
  await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
  const copia = lerCopia();
  const mudam = Object.entries(copia).filter(([id]) => guild.channels.cache.has(id)).map(([id, c]) => {
    const canal = guild.channels.cache.get(id), antes = permissoesDe(canal);
    return { canal, antes, novas: escritaDeAntes(antes, c.permissoes, o => o.type === OverwriteType.Member || guild.roles.cache.has(o.id)), perdem: [] };
  });
  return { mudam, problemas: [], codigo: codigoDe(mudam) };
}

// Aplica um plano. Devolve { feitos, falhas: [textos] }.
async function aplicar(plano, desfazer) {
  const copia = lerCopia();
  if (!desfazer) {
    // Guarda tudo antes de mexer. O que já estava na cópia não muda: é o de antes da primeira vez.
    for (const { canal, antes } of plano.mudam) copia[canal.id] ??= { nome: canal.name, permissoes: emTexto(antes) };
    salvarCopia(copia);
  }
  const falhas = [];
  let feitos = 0;
  for (const { canal, novas } of plano.mudam) {
    try {
      await canal.permissionOverwrites.set(novas, desfazer ? `${MOTIVO}: desfazer` : MOTIVO);
      feitos++;
      if (desfazer) delete copia[canal.id];
    } catch (err) {
      falhas.push(`${canal}: ${err.message}`);
    }
  }
  if (desfazer) salvarCopia(copia); // os que falharam continuam guardados, para tentar de novo
  return { feitos, falhas };
}

// ---------------- Telas ----------------
const mencao = o => (o.type === OverwriteType.Member ? `<@${o.id}>` : `<@&${o.id}>`);
const LIMITE = 3500; // letras por mensagem (o Discord aceita 4000)

function telas(plano, desfazer) {
  const linhas = desfazer
    ? ['## ↩️ Desfazer o /arrumarcanais', `A escrita destes **${plano.mudam.length}** canais volta a ser como era antes. Quem enxerga cada canal não muda.`, ...plano.mudam.map(m => `• ${m.canal}`)]
    : [
      '## 🔇 Canais onde ninguém fala',
      `Nestes **${plano.mudam.length}** canais, só a staff e os bots vão poder escrever e criar tópico. Quem enxerga cada canal não muda.${plano.prontos ? ` Outros ${plano.prontos} já estão certos.` : ''}`,
      `**Continuam escrevendo:** ${[...plano.staff, ...plano.bots].join(' ')}`,
      ...[['Canais de enfeite', true], ['Canais da lista', false]].flatMap(([titulo, sim]) => {
        const destes = plano.mudam.filter(m => m.enfeite === sim);
        return destes.length ? [`### ${titulo} (${destes.length})`, ...destes.map(m => `• ${m.canal}${m.perdem.length ? ` · perde a escrita: ${m.perdem.map(mencao).join(' ')}` : ''}`)] : [];
      }),
    ];
  if (plano.problemas.length) linhas.push('### ⚠️ Para a staff ver', ...plano.problemas.map(p => `• ${p}`));
  const partes = [''];
  for (const l of linhas) {
    if (partes.at(-1).length + l.length + 1 > LIMITE) partes.push('');
    partes[partes.length - 1] += `${partes.at(-1) ? '\n' : ''}${l}`;
  }
  const caixas = partes.map(p => box(p));
  caixas.at(-1).addActionRowComponents(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ac:${desfazer ? 'desfazer' : 'fechar'}:${plano.codigo}`).setLabel('Confirmar').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('ac:nao').setLabel('Cancelar').setStyle(ButtonStyle.Secondary),
  ));
  return caixas.map(c => ({ ...view(c, true), allowedMentions: { parse: [] } }));
}

const ehStaff = interaction => !!interaction.guild && !!interaction.memberPermissions?.has(P.ManageGuild);
const planoDe = (guild, desfazer) => (desfazer ? planoDesfazer(guild) : planoFechar(guild));

// /arrumarcanais: mostra o que vai mudar. Nada muda antes do Confirmar.
async function mostrar(interaction, desfazer) {
  if (!ehStaff(interaction)) return interaction.reply(fail('Só a staff pode usar este comando, dentro do servidor.'));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const plano = await planoDe(interaction.guild, desfazer);
  if (plano.error) return interaction.editReply(say(`⚠️ ${plano.error}`));
  if (!plano.mudam.length) {
    const avisos = plano.problemas.length ? `⚠️ Para a staff ver:\n${plano.problemas.map(p => `• ${p}`).join('\n')}`.slice(0, LIMITE) : null;
    return interaction.editReply(say([desfazer ? 'Não há nada para desfazer.' : '✅ Todos esses canais já estão certos.', avisos]));
  }
  const [primeira, ...resto] = telas(plano, desfazer);
  await interaction.editReply({ ...primeira, flags: MessageFlags.IsComponentsV2 });
  for (const t of resto) await interaction.followUp(t);
}

// Botões ac:<fechar|desfazer>:<código> e ac:nao
let aplicando = false;
async function handleCanaisButton(interaction) {
  if (!ehStaff(interaction)) return interaction.reply(fail('Só a staff pode confirmar isso.'));
  const [, acao, codigo] = interaction.customId.split(':');
  if (acao === 'nao') return interaction.update(say('Cancelado. Nenhum canal mudou.'));
  if (aplicando) return interaction.reply(fail('Já estou mudando os canais. Espere terminar.'));
  aplicando = true;
  try {
    await interaction.deferUpdate();
    const desfazer = acao === 'desfazer';
    const plano = await planoDe(interaction.guild, desfazer);
    if (plano.error) return await interaction.editReply(say(`⚠️ ${plano.error}`));
    if (plano.codigo !== codigo) return await interaction.editReply(say('Alguma coisa mudou no servidor depois que esta lista foi feita, então não mexi em nada. Use `/arrumarcanais` de novo para ver a lista atual.'));
    await interaction.editReply(say(`⏳ Mudando ${plano.mudam.length} canais...`));
    const { feitos, falhas } = await aplicar(plano, desfazer);
    return await interaction.editReply(say([
      desfazer ? `↩️ ${feitos} canais voltaram a ser como eram.` : `✅ Pronto: ${feitos} canais arrumados. Para voltar atrás, use \`/arrumarcanais\` com a opção \`desfazer\` ligada.`,
      falhas.length ? `⚠️ Não consegui em ${falhas.length} (confira se o bot vê o canal e tem **Gerenciar cargos** nele):\n${falhas.map(f => `• ${f}`).join('\n')}`.slice(0, LIMITE) : null,
    ]));
  } finally {
    aplicando = false;
  }
}

module.exports = { ESCREVER, FECHADOS, travarEscrita, permissoesDe, enfeite, mostrar, handleCanaisButton };
