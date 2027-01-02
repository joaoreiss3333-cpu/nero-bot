// Criação de ficha passo a passo (/ficha): boas-vindas -> nome -> idade -> sorteio da linhagem -> sorteio do traço
// -> aparência (com a prévia da peça de combate) -> história (opcional) -> revisão -> envio.
// Tudo acontece numa única mensagem (container) que vai se atualizando; só quem abriu a ficha
// consegue clicar nos botões. O rascunho fica em memória até enviar.
// A linhagem e o traço são salvos assim que sorteados (recomeçar ou ser recusado não sorteia outra vez).
// A ficha enviada fica em `profile.fichaPending` e vai para o canal avaliar-ficha; só quando a staff aprova é que
// ela ganha `profile.name` (o que libera os comandos: fichaGate.js).
const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags, AttachmentBuilder,
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ChannelType, PermissionFlagsBits,
} = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { EMBED_COLOR } = require('./combat/config');
const { getProfile, save } = require('./combat/profiles');
const { profileAttachment } = require('./combat/profileView');
const { renderTokenPreview } = require('./combat/image');
const { treeHint } = require('./web/links');
const C = require('./combat/config');
const { rollLineage, getLineage, crestPath } = require('./combat/lineages');
const { rollTrait, getTrait, iconPath } = require('./combat/traits');
const { lineageText } = require('./combat/lineageView');
const { traitText } = require('./combat/traitView');
const { refreshMember } = require('./registro');
const { temCargo } = require('./nomes');
const { renderLineage, renderTrait, rarityHex, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('./combat/ceremony');

const PORTRAIT_DIR = path.join(__dirname, '..', 'data', 'portraits');
const BANNER_DIR = path.join(__dirname, '..', 'assets', 'ficha'); // sem o arquivo, a mensagem sai sem a faixa
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const PORTRAIT_MAX_SIDE = 768;
const NAME_MIN = 2, NAME_MAX = 32, AGE_MIN = 15, AGE_MAX = 18;
const validAge = age => age >= AGE_MIN && age <= AGE_MAX; // ficha recusada com idade fora disso pergunta a idade de novo
const STORY_MIN = 20, STORY_MIN_WORDS = 5, STORY_MAX = 1500, STORY_PREVIEW = 400;
const REASON_MIN = 5;
const quote = text => `> ${text.replace(/\n/g, '\n> ')}`;

// userId -> { name, age, sawLineage, sawTrait, portrait: Buffer|null, preview: Buffer|null (ainda não confirmada), story: null|'' (pulada)|texto }
const drafts = new Map();
const newDraft = () => ({ name: null, age: null, sawLineage: false, sawTrait: false, portrait: null, preview: null, story: null });

const portraitFile = userId => path.join(PORTRAIT_DIR, `${userId}.png`);
const button = (action, userId, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(`fc:${action}:${userId}`).setLabel(label).setEmoji(emoji).setStyle(style);

// Em qual passo o rascunho está: o primeiro item que ainda falta
const stepOf = d => (!d.name ? 'name' : !d.age ? 'age' : !d.sawLineage ? 'lineage' : !d.sawTrait ? 'trait'
  : !d.portrait ? 'look' : d.story === null ? 'story' : 'review');

// A história é opcional; se escrita, barra o que claramente não é texto. A coerência quem julga é a staff.
function storyProblem(story) {
  const words = story.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (story.length < STORY_MIN || words.length < STORY_MIN_WORDS) {
    return `A história está curta demais: escreva pelo menos ${STORY_MIN_WORDS} palavras, ou deixe em branco.`;
  }
  const semVogal = words.filter(w => w.length > 2 && !/[aeiouyáàâãéêíóôõúü]/.test(w)).length;
  if (/(\p{L})\1{4,}/iu.test(story) || semVogal > words.length * 0.2 || new Set(words).size < words.length * 0.35) {
    return 'Isso não parece uma história. Escreva frases de verdade sobre o seu personagem, ou deixe em branco.';
  }
  return null;
}

// Baixa a imagem do link, confere se é imagem de verdade e reduz. Retorna { png } ou { error }.
async function fetchPortrait(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return { error: 'Isso não parece um link. Cole o endereço da imagem (começando com https://).' }; }
  if (!/^https?:$/.test(parsed.protocol)) return { error: 'O link precisa começar com http:// ou https://.' };
  try {
    const res = await fetch(parsed, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return { error: `Não consegui baixar a imagem (erro ${res.status}). Confira o link.` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) return { error: 'A imagem é grande demais (máximo 8 MB).' };
    const img = await loadImage(buf);
    const scale = Math.min(1, PORTRAIT_MAX_SIDE / Math.max(img.width, img.height));
    const canvas = createCanvas(Math.round(img.width * scale), Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return { png: canvas.toBuffer('image/png') };
  } catch {
    return { error: 'Esse link não é uma imagem que eu consiga abrir. Use o link direto da imagem (png, jpg, webp).' };
  }
}

// ---------- Telas ----------

const STEPS = ['Nome', 'Idade', 'Linhagem', 'Traço', 'Aparência', 'História'];
// "●●○○○○  Passo 3 de 6 · Aparência"
const progress = n => `-# ${STEPS.map((_, i) => (i < n ? '🔶' : '🔸')).join('')}  Passo ${n} de ${STEPS.length} · **${STEPS[n - 1]}**`;

const block = content => new TextDisplayBuilder().setContent(content);
const picture = url => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

// Uma tela: faixa ilustrada, texto, imagem (opcional), mais texto e botões
function screen({ banner, color = EMBED_COLOR, top, image, bottom, buttons = [], files = [] }) {
  const container = new ContainerBuilder().setAccentColor(color);
  const attached = [...files];
  const file = banner && path.join(BANNER_DIR, `${banner}.jpg`);
  if (file && fs.existsSync(file)) {
    attached.push(new AttachmentBuilder(file, { name: `${banner}.jpg` }));
    container.addMediaGalleryComponents(picture(`attachment://${banner}.jpg`));
  }
  container.addTextDisplayComponents(block(top));
  if (image) container.addMediaGalleryComponents(picture(image));
  if (bottom) container.addSeparatorComponents(divider()).addTextDisplayComponents(block(bottom));
  // Máximo de 5 botões por linha
  for (let i = 0; i < buttons.length; i += 5) container.addActionRowComponents(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  return { components: [container], flags: MessageFlags.IsComponentsV2, files: attached, attachments: [] };
}

// O que já foi preenchido, numa linha só
const soFar = (d, profile) => [d.name && `✏️ **${d.name}**`, d.age && `🎂 ${d.age} anos`,
  d.sawLineage && `🧬 ${getLineage(profile.lineage)?.name}`, d.sawTrait && `✨ ${getTrait(profile.trait)?.name}`,
  d.portrait && '🖼️ aparência'].filter(Boolean).join('  ·  ');

const welcome = user => screen({
  banner: 'boas_vindas',
  top: [
    '# 📜 Bem-vindo ao Reino de Clover',
    `<@${user.id}>, todo cavaleiro mágico começa com um registro. Aqui você cria o seu personagem, **um passo de cada vez**:`,
    '',
    '✏️ **Nome** e 🎂 **idade**: quem ele é',
    '🧬 **Linhagem** e ✨ **traço**: o destino sorteia na hora',
    '🖼️ **Aparência**: como ele é, com a prévia da peça no combate',
    '📖 **História**: de onde ele veio (opcional)',
  ].join('\n'),
  buttons: [button('start', user.id, 'Começar', '📜', ButtonStyle.Success)],
});

const lineageIntro = (userId, name) => screen({
  banner: 'linhagem',
  top: [
    progress(3),
    `## 🧬 O sangue de ${name}`,
    'Antes de continuar, a árvore genealógica vai revelar de onde vem a magia dele.',
    'A **linhagem** dá um aumento em alguns atributos, vantagens próprias e afinidade com certos grimórios.',
    '-# Ela já está escrita no seu sangue: só muda com um spin de linhagem.',
  ].join('\n'),
  buttons: [button('lineage', userId, 'Girar minha linhagem', '🧬', ButtonStyle.Primary)],
});

const traitIntro = (userId, name) => screen({
  banner: 'traco',
  top: [
    progress(4),
    `## ✨ A essência de ${name}`,
    'O sangue diz de onde ele veio. O **traço** diz quem ele é: um talento só dele, que soma com a linhagem.',
    '-# Só muda com um spin de traço.',
  ].join('\n'),
  buttons: [button('trait', userId, 'Girar meu traço', '✨', ButtonStyle.Primary)],
});

// A tela do passo atual (ou a revisão) do rascunho
function view(user, d) {
  const id = user.id;
  const step = stepOf(d);
  if (step === 'lineage') return lineageIntro(id, d.name);
  if (step === 'trait') return traitIntro(id, d.name);

  const profile = getProfile(id);
  const done = soFar(d, profile);
  const question = (n, title, lines, buttons, banner) => screen({
    banner,
    top: [progress(n), `## ${title}`, ...lines].join('\n'),
    bottom: done ? `-# Até agora: ${done}` : null,
    buttons,
  });

  if (step === 'name') return question(1, '✏️ Como o reino vai te chamar?', [
    'O **nome** é como o seu personagem aparece nas batalhas, no perfil e nas expedições.',
  ], [button('askName', id, 'Informar nome', '✏️', ButtonStyle.Primary)], 'nome');
  if (step === 'age') return question(2, `🎂 Quantos anos ${d.name} tem?`, [
    `De **${AGE_MIN} a ${AGE_MAX} anos**, só o número. Ele aparece na ficha e na história do personagem.`,
  ], [button('askAge', id, 'Informar idade', '🎂', ButtonStyle.Primary)], 'idade');
  if (step === 'look') return question(5, `🖼️ Como ${d.name} se parece?`, [
    'Envie o **link direto de uma imagem** (png, jpg ou webp). Antes de valer, você vê como fica a peça no combate.',
    '-# Sem link? Mande a imagem em qualquer canal, toque nela e copie o link.',
  ], [button('askLook', id, 'Enviar link da imagem', '🖼️', ButtonStyle.Primary)], 'aparencia');
  if (step === 'story') return question(6, `📖 De onde veio ${d.name}?`, [
    'Conte a origem e o passado dele. É **opcional**, mas o que for escrito precisa fazer sentido: a staff vai ler.',
    '-# Ideias: onde nasceu, quem o criou, o que sonha em ser, o que já perdeu.',
  ], [button('askStory', id, 'Escrever história', '📖', ButtonStyle.Primary), button('skipStory', id, 'Pular', '⏭️')], 'historia');

  const story = d.story.length > STORY_PREVIEW ? `${d.story.slice(0, STORY_PREVIEW)}…` : d.story;
  return screen({
    files: [new AttachmentBuilder(d.portrait, { name: 'aparencia.png' })],
    top: [
      '## 🔎 Confira o seu registro',
      ...(d.reason ? [`⚠️ **A staff pediu para arrumar:**\n${quote(d.reason)}`] : []),
      `✏️ **Nome:** ${d.name}`,
      `🎂 **Idade:** ${d.age} anos`,
      `🧬 **Linhagem:** ${getLineage(profile.lineage)?.name}  ·  ✨ **Traço:** ${getTrait(profile.trait)?.name}`,
      `📖 **História:** ${story || '*(sem história)*'}`,
    ].join('\n'),
    image: 'attachment://aparencia.png',
    bottom: '⚠️ Ao enviar, a ficha vai para a **staff avaliar**.',
    buttons: [
      button('confirm', id, 'Enviar para avaliação', '✅', ButtonStyle.Success),
      button('askName', id, 'Nome', '✏️'), button('askAge', id, 'Idade', '🎂'),
      button('askLook', id, 'Aparência', '🖼️'), button('askStory', id, 'História', '📖'),
    ],
  });
}

// A prévia: como a imagem escolhida vira a peça no mapa de batalha
async function lookPreview(userId, d) {
  return screen({
    files: [
      new AttachmentBuilder(await renderTokenPreview(d.preview, d.name), { name: 'combate.jpg' }),
    ],
    top: [progress(5), `## ⚔️ Assim ${d.name} aparece no combate`, 'É essa a peça que os outros veem no mapa. Vai usar essa imagem?'].join('\n'),
    image: 'attachment://combate.jpg',
    buttons: [
      button('lookOk', userId, 'Usar essa', '✅', ButtonStyle.Success),
      button('askLook', userId, 'Escolher outra', '🖼️'),
      ...(d.portrait ? [button('lookBack', userId, 'Voltar sem trocar', '↩️')] : []),
    ],
  });
}

// ---------- Sorteios (linhagem e traço) ----------

const lineageResult = (userId, name, l, profile, image, files) => screen({
  color: rarityHex(l.rarity),
  files,
  top: `${progress(3)}\n# 🧬 Linhagem ${l.name}\n**${name}** carrega o sangue **${l.name}**!`,
  image,
  bottom: lineageText(l, profile),
  buttons: [button('next', userId, 'Continuar', '➡️', ButtonStyle.Success)],
});

const traitResult = (userId, name, t, image, files) => screen({
  color: rarityHex(t.rarity),
  files,
  top: `${progress(4)}\n# ✨ Traço ${t.name}\n**${name}** despertou o traço **${t.name}**!`,
  image,
  bottom: traitText(t),
  buttons: [button('next', userId, 'Continuar', '➡️', ButtonStyle.Success)],
});

const sentScreen = (name, l, t) => screen({
  banner: 'registro',
  top: [
    '## 📨 Ficha enviada!',
    `O registro de **${name}** (🧬 ${l.name} · ✨ ${t.name}) está na mesa da staff.`,
    'Você será avisado aqui quando ela for **aprovada** ou **recusada**. Os outros comandos liberam depois da aprovação.',
  ].join('\n'),
});

// A roleta girando e depois o resultado. `still`: a imagem parada, caso a animação falhe.
async function reveal(interaction, { title, render, result, still }) {
  const userId = interaction.user.id;
  if (isAnimating(userId)) return interaction.reply({ content: BUSY_TEXT, ephemeral: true });
  lockAnimation(userId);
  try {
    await interaction.deferUpdate();
    const { gif, png } = await render();
    await interaction.editReply(screen({ top: title, image: 'attachment://sorteio.gif', files: [new AttachmentBuilder(gif, { name: 'sorteio.gif' })] }));
    await sleep(C.CEREMONY_SPIN_MS);
    await interaction.editReply(result('attachment://resultado.png', [new AttachmentBuilder(png, { name: 'resultado.png' })]));
  } catch (err) {
    console.error('Falha no sorteio da ficha:', err);
    // O sorteio já está salvo: mostra o resultado com a imagem parada
    const files = still ? [new AttachmentBuilder(still, { name: 'resultado.png' })] : [];
    await interaction.editReply(result(still ? 'attachment://resultado.png' : null, files)).catch(() => {});
  } finally {
    releaseAnimation(userId);
  }
}

// ---------- Avaliação da staff ----------

// O canal da staff, achado pelo nome (pode ter emoji em volta e letras enfeitadas, como 𝒜valiar-𝔉icha: o NFKC as torna comuns)
const reviewChannel = guild => guild?.channels.cache.find(c => c.type === ChannelType.GuildText && /avaliar[-_ ・|]*fichas?/i.test(c.name.normalize('NFKC')));

// A mensagem que a staff vê. Sem `status`, vai com os botões; com ele, mostra o que foi decidido.
async function reviewPayload(client, userId, pending, status) {
  const profile = getProfile(userId);
  const l = getLineage(profile.lineage), t = getTrait(profile.trait);
  const files = [];
  let image;
  if (pending.hasPortrait && fs.existsSync(portraitFile(userId))) {
    files.push(new AttachmentBuilder(portraitFile(userId), { name: 'aparencia.png' }));
    image = 'attachment://aparencia.png';
  } else image = (await client.users.fetch(userId)).displayAvatarURL({ extension: 'png', size: 512 });
  const payload = screen({
    files,
    top: [
      '## 📜 Ficha para avaliar',
      `**Jogador:** <@${userId}>`,
      `✏️ **Nome:** ${pending.name}`,
      `🎂 **Idade:** ${pending.age} anos`,
      `🧬 **Linhagem:** ${l?.name ?? '—'}  ·  ✨ **Traço:** ${t?.name ?? '—'}`,
      `📖 **História:**\n${pending.story || '*(sem história)*'}`,
    ].join('\n'),
    image,
    bottom: status ?? '-# Aprovar libera os comandos para o jogador. Recusar deixa ele corrigir e enviar de novo (linhagem e traço continuam os mesmos).',
    buttons: status ? [] : [
      new ButtonBuilder().setCustomId(`fr:ok:${userId}:${pending.stamp}`).setLabel('Aprovar').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`fr:no:${userId}:${pending.stamp}`).setLabel('Recusar').setEmoji('✖️').setStyle(ButtonStyle.Danger),
    ],
  });
  return { ...payload, allowedMentions: { parse: [] } };
}

async function sendToReview(interaction, channel, userId) {
  const pending = getProfile(userId).fichaPending;
  const { attachments, ...payload } = await reviewPayload(interaction.client, userId, pending);
  const message = await channel.send(payload);
  Object.assign(pending, { reviewChannelId: channel.id, messageId: message.id });
  save();
}

// Avisa o jogador no canal onde ele fez a ficha (ou no privado, se não der ou se ele não enxergar mais esse canal)
async function notifyPlayer(interaction, userId, channelId, payload) {
  const { attachments, ...message } = payload;
  const send = async target => target.send({ ...message, allowedMentions: { users: [userId] } });
  try {
    const channel = await interaction.client.channels.fetch(channelId);
    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    if (member && !channel.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel)) throw new Error('o jogador não enxerga esse canal');
    await send(channel);
  } catch (err) {
    console.error('Não foi possível avisar no canal da ficha:', err.message);
    await interaction.client.users.fetch(userId).then(send).catch(e => console.error('Nem no privado:', e.message));
  }
}

// Quem avalia fichas: quem tem Gerenciar Servidor e quem tem o cargo "Staff"
const canReview = interaction => !!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) || temCargo(interaction.member, 'Staff');

// Botões e formulário do canal avaliar-ficha: fr:<ok|no|why>:<jogador>:<envio>
async function handleReview(interaction) {
  const [, action, userId, stamp] = interaction.customId.split(':');
  const reply = content => interaction.reply({ content, ephemeral: true });
  if (!canReview(interaction)) return reply('Só a staff avalia fichas.');
  const profile = getProfile(userId);
  const pending = profile.fichaPending;
  if (!pending || pending.stamp !== stamp || pending.status !== 'avaliando') return reply('Essa ficha já foi avaliada (ou não existe mais).');

  if (action === 'no') {
    return interaction.showModal(new ModalBuilder().setCustomId(`fr:why:${userId}:${stamp}`).setTitle('Recusar ficha')
      .addComponents(new ActionRowBuilder().addComponents(
        input('value', 'Motivo (o jogador vai ver)', 'O que precisa mudar', TextInputStyle.Paragraph).setMinLength(REASON_MIN).setMaxLength(500))));
  }

  if (action === 'why') {
    const reason = interaction.fields.getTextInputValue('value').trim();
    if (reason.length < REASON_MIN) return reply('Escreva o motivo da recusa, para o jogador saber o que arrumar.');
    Object.assign(pending, { status: 'recusada', reason });
    save();
    await interaction.deferUpdate();
    await interaction.editReply(await reviewPayload(interaction.client, userId, pending, `✖️ **Recusada** por <@${interaction.user.id}>: ${reason}`));
    return notifyPlayer(interaction, userId, pending.channelId, screen({
      top: [
        '## ✖️ Sua ficha foi recusada',
        `<@${userId}>, a staff pediu ajustes:\n${quote(reason)}`,
        'Use `/ficha` para corrigir e enviar de novo. A sua linhagem e o seu traço continuam os mesmos.',
      ].join('\n'),
    }));
  }

  // aprovada: a ficha passa a valer
  const approved = { ...pending };
  Object.assign(profile, { name: pending.name, age: pending.age });
  if (pending.story) profile.story = pending.story; else delete profile.story;
  if (pending.hasPortrait) profile.portraitUrl = portraitFile(userId); // caminho do arquivo salvo; o /perfil carrega direto
  else delete profile.portraitUrl; // sem imagem própria: o perfil usa o avatar do Discord
  delete profile.fichaPending;
  save();
  await interaction.deferUpdate();
  await interaction.editReply(await reviewPayload(interaction.client, userId, approved, `✅ **Aprovada** por <@${interaction.user.id}>`));
  refreshMember(interaction.guild, userId); // tira o "Sem Registro" e põe o "Registrado" (src/registro.js)

  const user = await interaction.client.users.fetch(userId);
  const member = await interaction.guild.members.fetch(userId).catch(() => null);
  return notifyPlayer(interaction, userId, approved.channelId, screen({
    top: `## ✅ Ficha aprovada!\n<@${userId}>, bem-vindo ao Reino de Clover, **${profile.name}**!`,
    image: 'attachment://perfil.png',
    files: [await profileAttachment(user, member)],
    bottom: [
      '### Próximos passos',
      '🗺️ `/viajar`: você começa na Capital Clover e só vê os canais do lugar onde está',
      '📊 `/distribuir`: gaste os seus pontos de atributo',
      `🏛️ \`/cerimonia\`: no nível ${C.CEREMONY_MIN_LEVEL}, receba o seu grimório e o seu trevo`,
      `📖 Depois, compre magias com pontos de habilidade ${treeHint()}`,
    ].join('\n'),
  }));
}

// Comando /ficha: abre o rascunho e a tela de boas-vindas. Recusada: volta preenchida. Em avaliação: só avisa.
async function startFicha(interaction) {
  const userId = interaction.user.id;
  const pending = getProfile(userId).fichaPending;
  if (pending?.status === 'avaliando') {
    await interaction.deferReply({ ephemeral: true });
    // Se a mensagem da staff sumiu (apagada, canal refeito), manda de novo para ninguém ficar preso
    const found = await interaction.client.channels.fetch(pending.reviewChannelId ?? '0')
      .then(c => c.messages.fetch(pending.messageId)).then(() => true, () => false);
    const channel = !found && reviewChannel(interaction.guild);
    if (channel) await sendToReview(interaction, channel, userId).catch(err => console.error('Reenvio da ficha:', err.message));
    return interaction.editReply('⏳ A sua ficha está **em avaliação** pela staff. Você é avisado quando sair o resultado.');
  }

  const draft = newDraft();
  const profile = getProfile(userId);
  draft.sawLineage = !!getLineage(profile.lineage); // já sorteados: a roleta não aparece de novo
  draft.sawTrait = !!getTrait(profile.trait);
  if (pending) { // recusada: começa do que já tinha
    Object.assign(draft, { name: pending.name, age: validAge(pending.age) ? pending.age : null, story: pending.story, reason: pending.reason });
    if (pending.hasPortrait && fs.existsSync(portraitFile(userId))) draft.portrait = fs.readFileSync(portraitFile(userId));
  }
  drafts.set(userId, draft);
  const { attachments, ...payload } = pending ? view(interaction.user, draft) : welcome(interaction.user);
  return interaction.reply(payload);
}

// `value` só é aplicado se existir: valor vazio quebra o formulário quando há tamanho mínimo
const withValue = (input, value) => (value ? input.setValue(value) : input);
const input = (id, label, placeholder, style = TextInputStyle.Short) =>
  new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(true);
const modal = (action, userId, title, textInput) =>
  new ModalBuilder().setCustomId(`fc:${action}:${userId}`).setTitle(title).addComponents(new ActionRowBuilder().addComponents(textInput));

async function handleFicha(interaction) {
  const [, action, ownerId] = interaction.customId.split(':');
  const reply = content => interaction.reply({ content, ephemeral: true });
  if (interaction.user.id !== ownerId) return reply('Essa ficha é de outra pessoa. Use `/ficha` para criar a sua.');

  const draft = drafts.get(ownerId);
  if (!draft) return reply('Essa criação de ficha expirou. Use `/ficha` para começar de novo.');

  switch (action) {
    case 'start':
      return interaction.update(view(interaction.user, draft));
    case 'askName':
      return interaction.showModal(modal('name', ownerId, 'Nome do personagem',
        withValue(input('value', 'Nome', 'Ex: Asta').setMinLength(NAME_MIN).setMaxLength(NAME_MAX), draft.name)));
    case 'askAge':
      return interaction.showModal(modal('age', ownerId, 'Idade do personagem',
        withValue(input('value', `Idade (de ${AGE_MIN} a ${AGE_MAX}, só o número)`, 'Ex: 17').setMinLength(2).setMaxLength(2), draft.age && String(draft.age))));
    case 'askLook':
      return interaction.showModal(modal('look', ownerId, 'Aparência do personagem',
        input('value', 'Link da imagem', 'https://...', TextInputStyle.Paragraph).setMaxLength(1000)));

    case 'askStory':
      return interaction.showModal(modal('story', ownerId, 'História do personagem',
        withValue(input('value', 'História (opcional)', 'Origem, família, passado...', TextInputStyle.Paragraph)
          .setRequired(false).setMaxLength(STORY_MAX), draft.storyTry ?? draft.story)));

    case 'story': {
      const story = interaction.fields.getTextInputValue('value').trim();
      const problem = story && storyProblem(story);
      if (problem) { draft.storyTry = story; return reply(problem); } // o formulário volta com o que foi digitado
      delete draft.storyTry;
      draft.story = story;
      return interaction.update(view(interaction.user, draft));
    }
    case 'skipStory':
      draft.story = '';
      return interaction.update(view(interaction.user, draft));

    case 'next':
      return interaction.update(view(interaction.user, draft));

    case 'lineage':
    case 'trait': {
      if (!draft.name || !draft.age) return interaction.update(view(interaction.user, draft));
      const profile = getProfile(ownerId);
      if (profile.name) { drafts.delete(ownerId); return reply('Você já criou a sua ficha.'); }
      if (isAnimating(ownerId)) return reply(BUSY_TEXT);
      const isLineage = action === 'lineage';
      // Sorteado uma vez só e salvo na hora
      if (isLineage && !getLineage(profile.lineage)) { profile.lineage = rollLineage().id; save(); }
      if (!isLineage && !getTrait(profile.trait)) { profile.trait = rollTrait().id; save(); }
      if (isLineage) {
        draft.sawLineage = true;
        const l = getLineage(profile.lineage);
        return reveal(interaction, {
          title: `${progress(3)}\n## 🧬 A árvore genealógica de ${draft.name} se acende...`,
          render: () => renderLineage(l),
          result: (image, files) => lineageResult(ownerId, draft.name, l, profile, image, files),
          still: crestPath(l.id),
        });
      }
      draft.sawTrait = true;
      const t = getTrait(profile.trait);
      return reveal(interaction, {
        title: `${progress(4)}\n## ✨ A mana de ${draft.name} se agita...`,
        render: () => renderTrait(t),
        result: (image, files) => traitResult(ownerId, draft.name, t, image, files),
        still: iconPath(t.id),
      });
    }

    case 'name': {
      const name = interaction.fields.getTextInputValue('value').trim().replace(/\s+/g, ' ');
      if (name.length < NAME_MIN) return reply(`O nome precisa ter pelo menos ${NAME_MIN} letras.`);
      draft.name = name;
      return interaction.update(view(interaction.user, draft));
    }
    case 'age': {
      const raw = interaction.fields.getTextInputValue('value').trim();
      const age = /^\d{2}$/.test(raw) ? Number(raw) : NaN;
      if (!validAge(age)) return reply(`Idade inválida. Digite só o número (de ${AGE_MIN} a ${AGE_MAX}).`);
      draft.age = age;
      return interaction.update(view(interaction.user, draft));
    }
    case 'look': {
      await interaction.deferUpdate(); // baixar a imagem pode passar de 3s
      const result = await fetchPortrait(interaction.fields.getTextInputValue('value').trim());
      if (result.error) return interaction.followUp({ content: `❌ ${result.error}`, ephemeral: true });
      draft.preview = result.png;
      return interaction.editReply(await lookPreview(ownerId, draft));
    }
    case 'lookOk':
      if (draft.preview) { draft.portrait = draft.preview; draft.preview = null; }
      return interaction.update(view(interaction.user, draft));
    case 'lookBack':
      draft.preview = null;
      return interaction.update(view(interaction.user, draft));

    case 'confirm': {
      if (stepOf(draft) !== 'review') return reply('Ainda faltam informações na ficha.');
      // Segurança: duas criações abertas ao mesmo tempo não podem sobrescrever uma ficha já pronta ou já enviada
      const profile = getProfile(ownerId);
      if (profile.name) { drafts.delete(ownerId); return reply('Você já criou a sua ficha e ela não pode ser refeita.'); }
      if (profile.fichaPending?.status === 'avaliando') { drafts.delete(ownerId); return reply('A sua ficha já está em avaliação.'); }
      const channel = reviewChannel(interaction.guild);
      if (!channel) return reply('❌ Não achei o canal **avaliar-ficha**. Avise a staff; o que você preencheu continua aqui.');
      if (draft.sending) return interaction.deferUpdate(); // clique duplo
      draft.sending = true;
      await interaction.deferUpdate();

      const before = profile.fichaPending;
      fs.mkdirSync(PORTRAIT_DIR, { recursive: true });
      fs.writeFileSync(portraitFile(ownerId), draft.portrait);
      profile.fichaPending = {
        name: draft.name, age: draft.age, story: draft.story, hasPortrait: true,
        channelId: interaction.channelId, status: 'avaliando', stamp: Date.now().toString(36),
      };
      save();
      try {
        await sendToReview(interaction, channel, ownerId);
      } catch (err) {
        console.error('Não foi possível mandar a ficha para a staff:', err.message);
        if (before) profile.fichaPending = before; else delete profile.fichaPending;
        save();
        draft.sending = false;
        return interaction.followUp({ content: '❌ Não consegui mandar a ficha para o **avaliar-ficha** (o bot precisa de permissão para ver e escrever lá). Avise a staff e tente de novo.', ephemeral: true });
      }
      drafts.delete(ownerId);
      return interaction.editReply(sentScreen(draft.name, getLineage(profile.lineage), getTrait(profile.trait)));
    }
  }
}

module.exports = { startFicha, handleFicha, handleReview };
