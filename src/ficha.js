// Criação de ficha passo a passo (/ficha): boas-vindas -> nome -> idade -> aparência -> história -> revisão,
// e depois de confirmar, o sorteio da linhagem e do traço, um de cada vez.
// Tudo acontece numa única mensagem (container) que vai se atualizando; só quem abriu a ficha
// consegue clicar nos botões. O rascunho fica em memória até confirmar.
// A linhagem e o traço são sorteados e salvos já na confirmação (não dá para cancelar, ser recusado e tentar outra
// vez); os botões seguintes só mostram o que saiu.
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
const { treeHint } = require('./web/links');
const C = require('./combat/config');
const { rollLineage, getLineage, crestPath } = require('./combat/lineages');
const { rollTrait, getTrait, iconPath } = require('./combat/traits');
const { lineageText } = require('./combat/lineageView');
const { traitText } = require('./combat/traitView');
const { renderLineage, renderTrait, rarityHex, isAnimating, lockAnimation, releaseAnimation, BUSY_TEXT } = require('./combat/ceremony');

const PORTRAIT_DIR = path.join(__dirname, '..', 'data', 'portraits');
const BANNER_DIR = path.join(__dirname, '..', 'assets', 'ficha'); // sem o arquivo, a mensagem sai sem a faixa
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const PORTRAIT_MAX_SIDE = 768;
const NAME_MIN = 2, NAME_MAX = 32, AGE_MIN = 1, AGE_MAX = 999;
const STORY_MIN = 20, STORY_MAX = 1500, STORY_PREVIEW = 400;

const drafts = new Map(); // userId -> { name, age, portrait: Buffer|null, useAvatar: boolean, story }

const portraitFile = userId => path.join(PORTRAIT_DIR, `${userId}.png`);
const button = (action, userId, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(`fc:${action}:${userId}`).setLabel(label).setEmoji(emoji).setStyle(style);

// Em qual passo o rascunho está: o primeiro item que ainda falta
const stepOf = d => (!d.name ? 'name' : !d.age ? 'age' : (!d.portrait && !d.useAvatar) ? 'look' : !d.story ? 'story' : 'review');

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

const STEPS = ['Nome', 'Idade', 'Aparência', 'História', 'Linhagem', 'Traço'];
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
const soFar = d => [d.name && `✏️ **${d.name}**`, d.age && `🎂 ${d.age} anos`, (d.portrait || d.useAvatar) && '🖼️ aparência', d.story && '📖 história']
  .filter(Boolean).join('  ·  ');

const welcome = user => screen({
  banner: 'boas_vindas',
  top: [
    '# 📜 Bem-vindo ao Reino de Clover',
    `<@${user.id}>, todo cavaleiro mágico começa com um registro. Aqui você cria o seu personagem, **um passo de cada vez**:`,
    '',
    '✏️ **Nome** e 🎂 **idade**: quem ele é',
    '🖼️ **Aparência** e 📖 **história**: como ele é e de onde veio',
    '🧬 **Linhagem** e ✨ **traço**: o destino sorteia na hora',
  ].join('\n'),
  buttons: [button('start', user.id, 'Começar', '📜', ButtonStyle.Success), button('cancel', user.id, 'Cancelar', '✖️')],
});

// A tela do passo de preenchimento (ou a revisão) do rascunho
function view(user, d) {
  const id = user.id;
  const step = stepOf(d);
  const cancel = button('cancel', id, 'Cancelar', '✖️');
  const done = soFar(d);
  const question = (n, title, lines, buttons) => screen({
    banner: 'registro',
    top: [progress(n), `## ${title}`, ...lines].join('\n'),
    bottom: done ? `-# Até agora: ${done}` : null,
    buttons: [...buttons, cancel],
  });

  if (step === 'name') return question(1, '✏️ Como o reino vai te chamar?', [
    'O **nome** é como o seu personagem aparece nas batalhas, no perfil e nas expedições.',
  ], [button('askName', id, 'Informar nome', '✏️', ButtonStyle.Primary)]);
  if (step === 'age') return question(2, `🎂 Quantos anos ${d.name} tem?`, [
    'É só o número. Ele aparece na ficha e na história do personagem.',
  ], [button('askAge', id, 'Informar idade', '🎂', ButtonStyle.Primary)]);
  if (step === 'look') return question(3, `🖼️ Como ${d.name} se parece?`, [
    'Envie o **link direto de uma imagem** (png, jpg ou webp) ou use o seu avatar do Discord.',
    '-# Essa imagem vira o retrato no perfil e a peça no mapa das batalhas.',
  ], [button('askLook', id, 'Enviar link da imagem', '🖼️', ButtonStyle.Primary), button('avatar', id, 'Usar meu avatar', '👤')]);
  if (step === 'story') return question(4, `📖 De onde veio ${d.name}?`, [
    `Conte a origem e o passado dele, de **${STORY_MIN}** a **${STORY_MAX}** caracteres.`,
    '-# Ideias: onde nasceu, quem o criou, o que sonha em ser, o que já perdeu.',
  ], [button('askStory', id, 'Escrever história', '📖', ButtonStyle.Primary)]);

  const files = [];
  let url;
  if (d.portrait) { files.push(new AttachmentBuilder(d.portrait, { name: 'aparencia.png' })); url = 'attachment://aparencia.png'; }
  else url = user.displayAvatarURL({ extension: 'png', size: 512 });
  return screen({
    files,
    top: [
      '## 🔎 Confira o seu registro',
      `✏️ **Nome:** ${d.name}`,
      `🎂 **Idade:** ${d.age} anos`,
      `📖 **História:** ${d.story.length > STORY_PREVIEW ? `${d.story.slice(0, STORY_PREVIEW)}…` : d.story}`,
    ].join('\n'),
    image: url,
    bottom: '⚠️ Ao enviar, a ficha vai para a **staff avaliar**. Na primeira vez, o destino já sorteia a sua **linhagem** e o seu **traço**.',
    buttons: [
      button('confirm', id, 'Enviar para avaliação', '✅', ButtonStyle.Success),
      button('askName', id, 'Nome', '✏️'), button('askAge', id, 'Idade', '🎂'),
      button('askLook', id, 'Aparência', '🖼️'), button('askStory', id, 'História', '📖'),
      cancel,
    ],
  });
}

// ---------- Sorteios (linhagem e traço) ----------

const lineageIntro = (userId, name) => screen({
  banner: 'linhagem',
  top: [
    progress(5),
    `## 🧬 O sangue de ${name}`,
    'Ficha registrada! Agora a árvore genealógica vai revelar de onde vem a magia dele.',
    'A **linhagem** dá um aumento em alguns atributos, vantagens próprias e afinidade com certos grimórios.',
    '-# Ela já está escrita no seu sangue: só muda com um spin de linhagem.',
  ].join('\n'),
  buttons: [button('lineage', userId, 'Revelar minha linhagem', '🧬', ButtonStyle.Primary)],
});

const lineageResult = (userId, name, l, profile, image, files) => screen({
  color: rarityHex(l.rarity),
  files,
  top: `${progress(5)}\n# 🧬 Linhagem ${l.name}\n**${name}** carrega o sangue **${l.name}**!`,
  image,
  bottom: lineageText(l, profile),
  buttons: [button('traitIntro', userId, 'Continuar', '➡️', ButtonStyle.Success)],
});

const traitIntro = (userId, name) => screen({
  banner: 'traco',
  top: [
    progress(6),
    `## ✨ A essência de ${name}`,
    'O sangue diz de onde ele veio. O **traço** diz quem ele é: um talento só dele, que soma com a linhagem.',
    '-# Só muda com um spin de traço.',
  ].join('\n'),
  buttons: [button('trait', userId, 'Revelar meu traço', '✨', ButtonStyle.Primary)],
});

const traitResult = (userId, name, t, image, files) => screen({
  color: rarityHex(t.rarity),
  files,
  top: `${progress(6)}\n# ✨ Traço ${t.name}\n**${name}** despertou o traço **${t.name}**!`,
  image,
  bottom: traitText(t),
  buttons: [button('finish', userId, 'Concluir', '📜', ButtonStyle.Success)],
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

// O canal da staff, achado pelo nome (pode ter emoji ou outro enfeite em volta)
const reviewChannel = guild => guild?.channels.cache.find(c => c.type === ChannelType.GuildText && /avaliar[-_ ・|]*fichas?/i.test(c.name));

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
      `📖 **História:**\n${pending.story}`,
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

// Avisa o jogador no canal onde ele fez a ficha (ou no privado, se não der)
async function notifyPlayer(interaction, userId, channelId, payload) {
  const { attachments, ...message } = payload;
  const send = async target => target.send({ ...message, allowedMentions: { users: [userId] } });
  try {
    await send(await interaction.client.channels.fetch(channelId));
  } catch (err) {
    console.error('Não foi possível avisar no canal da ficha:', err.message);
    await interaction.client.users.fetch(userId).then(send).catch(e => console.error('Nem no privado:', e.message));
  }
}

// Botões e formulário do canal avaliar-ficha: fr:<ok|no|why>:<jogador>:<envio>
async function handleReview(interaction) {
  const [, action, userId, stamp] = interaction.customId.split(':');
  const reply = content => interaction.reply({ content, ephemeral: true });
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reply('Só a staff avalia fichas.');
  const profile = getProfile(userId);
  const pending = profile.fichaPending;
  if (!pending || pending.stamp !== stamp || pending.status !== 'avaliando') return reply('Essa ficha já foi avaliada (ou não existe mais).');

  if (action === 'no') {
    return interaction.showModal(new ModalBuilder().setCustomId(`fr:why:${userId}:${stamp}`).setTitle('Recusar ficha')
      .addComponents(new ActionRowBuilder().addComponents(
        input('value', 'Motivo (o jogador vai ver)', 'O que precisa mudar', TextInputStyle.Paragraph).setRequired(false).setMaxLength(500))));
  }

  if (action === 'why') {
    const reason = interaction.fields.getTextInputValue('value').trim();
    Object.assign(pending, { status: 'recusada', reason });
    save();
    await interaction.deferUpdate();
    await interaction.editReply(await reviewPayload(interaction.client, userId, pending, `✖️ **Recusada** por <@${interaction.user.id}>${reason ? `: ${reason}` : ''}`));
    return notifyPlayer(interaction, userId, pending.channelId, screen({
      top: [
        '## ✖️ Sua ficha foi recusada',
        `<@${userId}>, a staff pediu ajustes${reason ? `:\n> ${reason.replace(/\n/g, '\n> ')}` : '.'}`,
        'Use `/ficha` para corrigir e enviar de novo. A sua linhagem e o seu traço continuam os mesmos.',
      ].join('\n'),
    }));
  }

  // aprovada: a ficha passa a valer
  const approved = { ...pending };
  Object.assign(profile, { name: pending.name, age: pending.age, story: pending.story });
  if (pending.hasPortrait) profile.portraitUrl = portraitFile(userId); // caminho do arquivo salvo; o /perfil carrega direto
  else delete profile.portraitUrl; // sem imagem própria: o perfil usa o avatar do Discord
  delete profile.fichaPending;
  save();
  await interaction.deferUpdate();
  await interaction.editReply(await reviewPayload(interaction.client, userId, approved, `✅ **Aprovada** por <@${interaction.user.id}>`));

  const user = await interaction.client.users.fetch(userId);
  const member = await interaction.guild.members.fetch(userId).catch(() => null);
  return notifyPlayer(interaction, userId, approved.channelId, screen({
    top: `## ✅ Ficha aprovada!\n<@${userId}>, bem-vindo ao Reino de Clover, **${profile.name}**!`,
    image: 'attachment://perfil.png',
    files: [await profileAttachment(user, member)],
    bottom: [
      '### Próximos passos',
      '📊 `/distribuir`: gaste os seus pontos de atributo',
      `🏛️ \`/cerimonia\`: no nível ${C.CEREMONY_MIN_LEVEL}, receba o seu grimório e o seu trevo`,
      `🌳 Depois, compre magias com pontos de habilidade ${treeHint()}`,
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

  const draft = { name: null, age: null, portrait: null, useAvatar: false, story: null };
  if (pending) { // recusada: começa do que já tinha
    Object.assign(draft, { name: pending.name, age: pending.age, story: pending.story });
    if (pending.hasPortrait && fs.existsSync(portraitFile(userId))) draft.portrait = fs.readFileSync(portraitFile(userId));
    else draft.useAvatar = true;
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

  // Depois de confirmada, os botões só mostram o que já foi salvo na ficha (não precisam do rascunho)
  if (['lineage', 'traitIntro', 'trait', 'finish'].includes(action)) return afterConfirm(interaction, action);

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
        withValue(input('value', 'Idade (só o número)', 'Ex: 17').setMinLength(1).setMaxLength(3), draft.age && String(draft.age))));
    case 'askLook':
      return interaction.showModal(modal('look', ownerId, 'Aparência do personagem',
        input('value', 'Link da imagem', 'https://...', TextInputStyle.Paragraph).setMaxLength(1000)));

    case 'askStory':
      return interaction.showModal(modal('story', ownerId, 'História do personagem',
        withValue(input('value', 'História', 'Origem, família, passado...', TextInputStyle.Paragraph).setMinLength(STORY_MIN).setMaxLength(STORY_MAX), draft.story)));

    case 'story': {
      const story = interaction.fields.getTextInputValue('value').trim();
      if (story.length < STORY_MIN) return reply(`A história precisa ter pelo menos ${STORY_MIN} caracteres.`);
      draft.story = story;
      return interaction.update(view(interaction.user, draft));
    }
    case 'name': {
      const name = interaction.fields.getTextInputValue('value').trim().replace(/\s+/g, ' ');
      if (name.length < NAME_MIN) return reply(`O nome precisa ter pelo menos ${NAME_MIN} letras.`);
      draft.name = name;
      return interaction.update(view(interaction.user, draft));
    }
    case 'age': {
      const raw = interaction.fields.getTextInputValue('value').trim();
      const age = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
      if (!(age >= AGE_MIN && age <= AGE_MAX)) return reply(`Idade inválida. Digite só o número (de ${AGE_MIN} a ${AGE_MAX}).`);
      draft.age = age;
      return interaction.update(view(interaction.user, draft));
    }
    case 'look': {
      await interaction.deferUpdate(); // baixar a imagem pode passar de 3s
      const result = await fetchPortrait(interaction.fields.getTextInputValue('value').trim());
      if (result.error) return interaction.followUp({ content: `❌ ${result.error}`, ephemeral: true });
      draft.portrait = result.png;
      draft.useAvatar = false;
      return interaction.editReply(view(interaction.user, draft));
    }
    case 'avatar':
      draft.portrait = null;
      draft.useAvatar = true;
      return interaction.update(view(interaction.user, draft));

    case 'cancel': {
      drafts.delete(ownerId);
      return interaction.update(screen({ top: '# 📜 Criação de Ficha\nCriação cancelada. Use `/ficha` quando quiser recomeçar.' }));
    }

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
      if (draft.portrait) {
        fs.mkdirSync(PORTRAIT_DIR, { recursive: true });
        fs.writeFileSync(portraitFile(ownerId), draft.portrait);
      } else fs.rmSync(portraitFile(ownerId), { force: true });
      // Sorteados agora, e só uma vez (reenvio depois de recusa mantém os mesmos)
      if (!getLineage(profile.lineage)) profile.lineage = rollLineage().id;
      if (!getTrait(profile.trait)) profile.trait = rollTrait().id;
      profile.fichaPending = {
        name: draft.name, age: draft.age, story: draft.story, hasPortrait: !!draft.portrait,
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
      return interaction.editReply(before
        ? sentScreen(draft.name, getLineage(profile.lineage), getTrait(profile.trait))
        : lineageIntro(ownerId, draft.name));
    }
  }
}

// Linhagem, traço e o fim da criação
async function afterConfirm(interaction, action) {
  const userId = interaction.user.id;
  const profile = getProfile(userId);
  const l = getLineage(profile.lineage), t = getTrait(profile.trait);
  const name = profile.name ?? profile.fichaPending?.name; // a staff pode ter aprovado enquanto o jogador via o sorteio
  if (!name || !l || !t) return interaction.reply({ content: 'Essa ficha não existe mais. Use `/ficha` para começar de novo.', ephemeral: true });

  if (action === 'lineage') {
    return reveal(interaction, {
      title: `${progress(5)}\n## 🧬 A árvore genealógica de ${name} se acende...`,
      render: () => renderLineage(l),
      result: (image, files) => lineageResult(userId, name, l, profile, image, files),
      still: crestPath(l.id),
    });
  }
  if (action === 'traitIntro') return interaction.update(traitIntro(userId, name));
  if (action === 'trait') {
    return reveal(interaction, {
      title: `${progress(6)}\n## ✨ A mana de ${name} se agita...`,
      render: () => renderTrait(t),
      result: (image, files) => traitResult(userId, name, t, image, files),
      still: iconPath(t.id),
    });
  }
  if (profile.name) return interaction.update(screen({ banner: 'registro', top: `## ✅ Ficha aprovada!\nO registro de **${name}** já vale. Use \`/perfil\` para ver.` }));
  return interaction.update(sentScreen(name, l, t));
}

module.exports = { startFicha, handleFicha, handleReview };
