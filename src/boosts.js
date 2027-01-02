// Recompensas de boost do servidor: quando alguém dá boost, os prêmios caem sozinhos na ficha e o bot agradece no canal.
// Como o bot fica sabendo: a cada boost o Discord escreve uma mensagem de sistema no canal de avisos do servidor
// (Configurações do servidor > Visão geral > Mensagens de sistema). Se o aviso de boost for desligado lá, isto para de funcionar.
// O que conta é quantos boosts a pessoa já deu ao todo: o 1º paga o nível 1, o 2º o nível 2, e do 3º em diante cada um paga o 3.
// O painel do canal é enviado ou atualizado com `node ferramentas/painel-boost.js` (rode de novo se mudar os prêmios).
const fs = require('fs');
const path = require('path');
const {
  Events, MessageType, MessageFlags, AttachmentBuilder, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
  SectionBuilder, ThumbnailBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SnowflakeUtil,
} = require('discord.js');
const { getProfile, save: salvarFichas } = require('./combat/profiles');
const { getItem, addItem } = require('./combat/items');
const { fmt } = require('./combat/economy');
const { emojisProntos } = require('./combat/emojiSkin');

const CANAL = '1584785769581646025'; // recompensa-boost: só o painel com os prêmios
const CANAL_AGRADECIMENTO = '1584785752376479784'; // boosts: a mensagem de quem deu boost e o que ganhou
const COR = 0xd6338a;
const ESPERA_MS = 15_000; // dá tempo de o Discord atualizar o total de boosts e junta avisos que chegam quase juntos

// Prêmios de cada nível (o último vale do 3º boost em diante)
const NIVEIS = [
  { nome: '1º Boost', frase: 'O primeiro impulso!', moedas: 30, spins: { trait: 1 }, itens: { ensopado_javali: 2 } },
  { nome: '2º Boost', frase: 'Voando mais alto!', moedas: 70, spins: { lineage: 1, grimoire: 1 }, itens: { ensopado_javali: 4 } },
  { nome: '3º Boost em diante', frase: 'Digno de um Capitão!', moedas: 20, spins: { grimoire: 1 }, itens: { ensopado_javali: 2 } },
];
const SPINS = { grimoire: ['📖', 'Grimório'], lineage: ['🧬', 'Linhagem'], trait: ['💫', 'Traço'] };
const AVISOS = [MessageType.GuildBoost, MessageType.GuildBoostTier1, MessageType.GuildBoostTier2, MessageType.GuildBoostTier3];

const ARTE = path.join(__dirname, '..', 'assets', 'boost');
const arte = nome => new AttachmentBuilder(path.join(ARTE, nome), { name: nome });

// ---------------- Dados: data/boosts.json ----------------
// jogadores: quantos boosts cada um já deu | pagos: avisos já recompensados | ultimo: até onde o canal de avisos já foi
// conferido | total: boosts do servidor na última conta
const FILE = process.env.BOOSTS_ARQUIVO || path.join(__dirname, '..', 'data', 'boosts.json'); // a variável existe só para os testes
let db = { jogadores: {}, pagos: {}, ultimo: null, total: null };
try {
  db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch (err) {
  if (err.code !== 'ENOENT') throw err; // arquivo estragado: melhor não ligar do que pagar tudo de novo
}
function salvar() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

// ---------------- Prêmios ----------------
const indiceDo = numero => Math.min(numero, NIVEIS.length) - 1; // numero: 1 = primeiro boost da pessoa

function linhas(premio) {
  return [
    `🪙 **${premio.moedas}** moedas`,
    ...Object.entries(SPINS).filter(([id]) => premio.spins[id]).map(([id, [emoji, nome]]) => `${emoji} **${premio.spins[id]}** ${premio.spins[id] === 1 ? 'spin' : 'spins'} de ${nome}`),
    ...Object.entries(premio.itens).map(([id, qty]) => `${getItem(id).emoji} **${qty}** ${getItem(id).name}`),
  ];
}

// Paga `quantos` boosts de uma vez. Retorna { premio (tudo somado), numero (quantos a pessoa já deu) }, ou null se o aviso já foi pago.
function pagar(userId, avisoId, quantos = 1) {
  if (db.pagos[avisoId]) return null;
  const premio = { moedas: 0, spins: {}, itens: {} };
  let numero = db.jogadores[userId] ?? 0;
  for (let i = 0; i < quantos; i++) {
    const nivel = NIVEIS[indiceDo(++numero)];
    premio.moedas += nivel.moedas;
    for (const [id, n] of Object.entries(nivel.spins)) premio.spins[id] = (premio.spins[id] ?? 0) + n;
    for (const [id, n] of Object.entries(nivel.itens)) premio.itens[id] = (premio.itens[id] ?? 0) + n;
  }
  // Marca como pago antes de mexer na ficha: uma queda no meio nunca paga duas vezes
  db.jogadores[userId] = numero;
  db.pagos[avisoId] = { userId, quantos, em: new Date().toISOString() };
  salvar();
  const profile = getProfile(userId); // sem ficha ainda: fica guardado e já estará lá quando a ficha for aprovada
  profile.money = (profile.money ?? 0) + premio.moedas;
  profile.spins = { grimoire: 0, clover: 0, lineage: 0, trait: 0, ...profile.spins };
  for (const [id, n] of Object.entries(premio.spins)) profile.spins[id] += n;
  for (const [id, n] of Object.entries(premio.itens)) addItem(profile, id, n);
  salvarFichas();
  return { premio, numero };
}

// ---------------- Mensagens ----------------
const texto = content => new TextDisplayBuilder().setContent(content);
const linha = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const mensagem = (container, files, users = []) => ({ components: [container], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { users } });
const comIcone = (indice, content) => new SectionBuilder().addTextDisplayComponents(texto(content))
  .setThumbnailAccessory(new ThumbnailBuilder().setURL(`attachment://nivel_${indice + 1}.png`));

function painel() {
  const c = new ContainerBuilder().setAccentColor(COR)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://banner.jpg')))
    .addTextDisplayComponents(texto('# 🎁 Recompensas de Boost\nDê um boost no servidor e receba prêmios para o seu mago. **Cai tudo sozinho na sua ficha**, sem precisar chamar a staff!'));
  NIVEIS.forEach((n, i) => c.addSeparatorComponents(linha()).addSectionComponents(comIcone(i, `## ${n.nome}\n-# ${n.frase}\n${linhas(n).join('\n')}`)));
  return mensagem(c.addSeparatorComponents(linha()).addTextDisplayComponents(texto([
    '### ✨ Como funciona',
    '• Cada boost paga o prêmio dele: quem dá **2 boosts** leva o do 1º **e** o do 2º.',
    '• Do 3º em diante, **cada boost novo** paga o prêmio do 3º de novo.',
    '• Use os spins com `/spintraco`, `/spinlinhagem` e `/spingrimorio`. Os ensopados ficam no `/inventario`.',
    '-# Ainda não tem ficha? Os prêmios ficam guardados até você criar a sua.',
  ].join('\n'))), [arte('banner.jpg'), ...NIVEIS.map((_, i) => arte(`nivel_${i + 1}.png`))]);
}

function agradecimento(userId, quantos, { premio, numero }) {
  const i = indiceDo(numero);
  const c = new ContainerBuilder().setAccentColor(COR).addSectionComponents(comIcone(i, [
    `## 🎉 ${quantos === 1 ? 'Novo boost' : `${quantos} boosts novos`}!`,
    `<@${userId}> deu ${quantos === 1 ? 'um boost' : `**${quantos} boosts**`} no servidor. Muito obrigado!`,
    ...linhas(premio),
    `-# Já está na ficha · ${numero} ${numero === 1 ? 'boost dado' : 'boosts dados'} ao todo`,
  ].join('\n')));
  return mensagem(c, [arte(`nivel_${i + 1}.png`)], [userId]);
}

// ---------------- Avisos do Discord ----------------
// O Discord pode juntar vários boosts da mesma pessoa em um aviso só, com a quantidade no texto. O bot não tem permissão de ler
// textos, então, quando o aviso está sozinho, a quantidade sai de quanto o total do servidor subiu.
async function processar(guild, avisos) {
  const novos = avisos.filter(m => !db.pagos[m.id]);
  if (!novos.length) return;
  const agora = (await guild.fetch()).premiumSubscriptionCount ?? 0;
  const subiu = db.total === null ? 0 : agora - db.total;
  for (const m of novos) {
    const quantos = Math.max(1, Number.parseInt(m.content, 10) || (novos.length === 1 ? subiu : 1));
    const pago = pagar(m.author.id, m.id, quantos);
    if (!pago) continue;
    console.log(`[boosts] ${m.author.tag}: ${quantos} boost(s), ${pago.numero} ao todo. Pago: ${fmt(pago.premio.moedas)} + spins e itens.`);
    try {
      const canal = await guild.client.channels.fetch(CANAL_AGRADECIMENTO);
      await canal.send(agradecimento(m.author.id, quantos, pago));
    } catch (err) {
      console.error('[boosts] Prêmio pago, mas não consegui agradecer no canal:', err.message);
    }
  }
  db.total = agora;
  salvar();
}

const ehAviso = m => AVISOS.includes(m.type);

// Ao ligar: paga os boosts que chegaram com o bot desligado
async function conferir(client) {
  const guild = (await client.channels.fetch(CANAL)).guild;
  db.ultimo ??= SnowflakeUtil.generate().toString(); // primeira vez: só vale daqui para a frente
  db.total ??= (await guild.fetch()).premiumSubscriptionCount ?? 0;
  salvar();
  if (!guild.systemChannelId) return console.warn('[boosts] O servidor está sem canal de mensagens de sistema: não dá para ver os boosts.');
  if (guild.systemChannelFlags.has('SuppressPremiumSubscriptions')) console.warn('[boosts] Os avisos de boost estão desligados no servidor: ninguém vai receber prêmio.');
  const canal = await client.channels.fetch(guild.systemChannelId);
  const avisos = [];
  let ate = db.ultimo;
  for (;;) {
    const lote = await canal.messages.fetch({ after: ate, limit: 100, cache: false });
    if (!lote.size) break;
    avisos.push(...lote.filter(ehAviso).values());
    ate = [...lote.keys()].reduce((a, b) => (BigInt(a) > BigInt(b) ? a : b));
    if (lote.size < 100) break;
  }
  await processar(guild, avisos.sort((a, b) => a.createdTimestamp - b.createdTimestamp));
  db.ultimo = ate; // só depois de pagar: se algo falhar, a próxima ligada confere de novo
  salvar();
}

function installBoosts(client) {
  let fila = Promise.resolve(); // um processamento de cada vez
  const enfileirar = tarefa => { fila = fila.then(tarefa).catch(err => console.error('[boosts]', err)); return fila; };
  let espera = [];
  client.once(Events.ClientReady, c => enfileirar(async () => {
    await emojisProntos; // senão o agradecimento sairia com os emojis comuns
    await conferir(c);
  }));
  client.on(Events.MessageCreate, m => {
    if (!m.guild || !ehAviso(m) || m.guild.channels.cache.get(CANAL) === undefined) return;
    espera.push(m);
    if (espera.length > 1) return;
    setTimeout(() => { const lote = espera; espera = []; enfileirar(() => processar(m.guild, lote)); }, ESPERA_MS);
  });
  // Boost que acabou: baixa o total guardado, para a próxima conta sair certa
  client.on(Events.GuildUpdate, (_, g) => {
    if (db.total === null || g.channels.cache.get(CANAL) === undefined || (g.premiumSubscriptionCount ?? 0) >= db.total) return;
    db.total = g.premiumSubscriptionCount ?? 0;
    salvar();
  });
}

module.exports = { CANAL, CANAL_AGRADECIMENTO, NIVEIS, installBoosts, painel, agradecimento, pagar, processar, conferir };
