// A BORDA das missões: liga o interpretador puro (regras.js) ao Discord e às fichas.
// Aqui moram o estado gravado, as mensagens nos canais, a IA do NPC, o juiz e o pagamento. Regras do jogo ficam em regras.js.
//
// Regras de ouro desta camada:
//  - Fila por cena: dois cliques ao mesmo tempo nunca se atropelam. O estado é RELIDO dentro da fila.
//  - O estado é gravado ANTES de postar (reiniciar o bot no meio nunca repete mensagem nem paga em dobro).
//  - O juiz de IA roda FORA da fila; ao entrar na fila a etapa é conferida de novo.
//  - Pagamento idempotente: `cena.pagos[userId]` só vira true depois de a ficha ser salva. `pagarPendentes` termina o que um restart cortou.
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder, SectionBuilder, ThumbnailBuilder, MediaGalleryBuilder, MessageFlags,
} = require('discord.js');
const store = require('./store');
const R = require('./regras');
const ia = require('./ia');
const { ETAPA_FIM } = require('./tipos');
const { getProfile, save: salvarFichas } = require('../combat/profiles');
const { addXp } = require('../combat/progression');
const { getItem, addItem, hasItem } = require('../combat/items');
const { getParty } = require('../combat/parties');
const { inAnyBattle } = require('../combat/battle');
const { fmt } = require('../combat/economy');
const { say, fail } = require('../combat/ui');
const { ondeFica } = require('../viagem/lugares');
const Origem = require('./origem');
const { squadOf } = require('../merits/members');
const meritos = require('../merits/store');
const ranks = require('../merits/ranks');

const COR = 0xb8893a; // missões: dourado velho (a cor da história)
const PAUSA_MS = 900; // respiro entre as mensagens de uma mesma transição
const dorme = ms => new Promise(r => setTimeout(r, ms));

let cliente = null;
const filas = new Map();
const timers = new Map(); // cena -> timeout do prazo da votação

// ---------------- Ambiente do interpretador ----------------

R.configurarAmbiente({
  nomeDaPersona: id => store.persona(id)?.nome ?? id,
  nomeDoItem: id => getItem(id)?.name ?? id,
  estaNoLocal: (local, canal) => local?.modo === 'QUALQUER' || local?.channelId === canal,
});

// ---------------- Fila por cena ----------------

function naCena(id, fn) {
  const anterior = filas.get(id) ?? Promise.resolve();
  const proxima = anterior.then(fn, fn);
  filas.set(id, proxima.catch(() => {}));
  return proxima;
}

// ---------------- Mensagens ----------------

const texto = c => new TextDisplayBuilder().setContent(c);
const botao = (id, label, estilo = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(String(label).slice(0, 80)).setStyle(estilo);
const comBotoes = (c, botoes) => {
  if (!botoes.length) return c;
  c.addSeparatorComponents(new SeparatorBuilder());
  for (let i = 0; i < botoes.length; i += 5) c.addActionRowComponents(new ActionRowBuilder().addComponents(botoes.slice(i, i + 5)));
  return c;
};
const payload = c => ({ components: [c], flags: MessageFlags.IsComponentsV2 });
// Para editar uma resposta já enviada: a flag "só você vê" não pode ir junto
const edicao = p => ({ components: p.components, flags: MessageFlags.IsComponentsV2 });

const cartao = (titulo, corpo, botoes = []) => payload(comBotoes(new ContainerBuilder().setAccentColor(COR).addTextDisplayComponents(texto(`### ${titulo}\n${corpo}`)), botoes));

// A fala de um NPC: nome e título em cima, retrato à direita (se tiver)
// `destaque`: imagem inteira e grande em cima, quando ele aparece; nas outras falas ela vai pequena, ao lado
function cartaoDoNpc(persona, fala, { destaque = false } = {}) {
  const c = new ContainerBuilder().setAccentColor(COR);
  const corpo = `**${persona.nome}**\n${persona.titulo ? `-# ${persona.titulo}\n` : ''}${fala}`;
  if (persona.imagemUrl && destaque) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(i => i.setURL(persona.imagemUrl))).addTextDisplayComponents(texto(corpo));
  else if (persona.imagemUrl) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(texto(corpo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(persona.imagemUrl)));
  else c.addTextDisplayComponents(texto(corpo));
  return payload(c);
}

async function postar(cena, p) {
  try {
    const canal = await cliente.channels.fetch(cena.canal);
    return await canal.send(p);
  } catch (err) {
    console.error(`[missões] Não consegui postar no canal ${cena.canal}:`, err.message);
    return null;
  }
}

// Botões da etapa que espera o grupo
function botoesDaEtapa(cena, etapa) {
  switch (etapa?.tipo) {
    case 'CONVERSA': return etapa.npcs.map(n => botao(`ms:fal:${cena.id}:${n.personaId}`, `💬 Falar com ${store.persona(n.personaId)?.nome ?? n.personaId}`, ButtonStyle.Primary));
    case 'ENTREGA': return [botao(`ms:ent:${cena.id}`, '📦 Entregar', ButtonStyle.Success)];
    case 'COMBATE': return [botao(`ms:luta:${cena.id}`, '⚔️ Enfrentar', ButtonStyle.Danger)];
    case 'DECISAO': return etapa.opcoes.map((o, i) => botao(`ms:vot:${cena.id}:${i}`, o.rotulo, ButtonStyle.Primary));
    default: return [];
  }
}

// ---------------- Carregar ----------------

function carregar(cenaId) {
  const cena = store.cena(cenaId);
  if (!cena) return null;
  const missao = store.versao(cena.missaoId, cena.versao);
  if (!missao) return null;
  return { cena, missao, etapa: missao.etapas[cena.estado.etapa] ?? null };
}

const nomeDe = userId => getProfile(userId).name ?? 'Aventureiro';

// ---------------- Aplicar efeitos ----------------

// Grava o estado e posta os efeitos na ordem. CONCLUIR e FALHAR terminam a cena.
async function aplicar(cena, missao, transicao, canal) {
  if (canal) cena.canal = canal;
  cena.estado = transicao.estado;
  store.salvar(); // grava ANTES de postar
  agendarPrazo(cena, missao);
  let primeira = true;
  for (const ef of transicao.efeitos) {
    if (!primeira && ['NARRAR', 'PASSO', 'FALAR'].includes(ef.tipo)) await dorme(PAUSA_MS);
    primeira = false;
    switch (ef.tipo) {
      case 'NARRAR':
        await postar(cena, cartao(ef.titulo, ef.texto));
        break;
      case 'PASSO': {
        const etapa = missao.etapas[cena.estado.etapa];
        await postar(cena, cartao(`📍 ${ef.titulo}`, ef.texto, botoesDaEtapa(cena, etapa)));
        break;
      }
      case 'FALAR': {
        const persona = store.persona(ef.personaId);
        if (!persona) { if (ef.fixa) await postar(cena, cartao('Entrega', ef.fixa)); break; } // NPC apagado: ao menos o texto aparece
        const fala = ef.fixa ? { texto: ef.fixa } : await ia.falaDaPersona(persona, '(o grupo acabou de fazer uma escolha)', { direcao: ef.direcao, conversationKey: ia.chaveDeCena(cena.id, persona.id) });
        await postar(cena, cartaoDoNpc(persona, fala.texto));
        break;
      }
      case 'CONCLUIR':
        await concluir(cena, missao);
        break;
      case 'FALHAR':
        await falhar(cena, ef.motivo);
        break;
      default:
    }
  }
}

function encerrar(cena, status) {
  cena.status = status;
  cena.fimEm = Date.now();
  clearTimeout(timers.get(cena.id));
  timers.delete(cena.id);
  store.salvar();
}

async function falhar(cena, motivo) {
  encerrar(cena, 'FALHOU');
  const nome = store.missao(cena.missaoId)?.nome ?? 'A missão';
  await postar(cena, cartao('❌ Missão fracassada', `**${nome}**\n${motivo}\n-# Quando quiserem, tentem de novo pelo \`/missoes\`.`));
}

// ---------------- Pagamento ----------------

function pagarUm(cena, missao, userId) {
  const profile = getProfile(userId);
  const r = R.recompensaFinal(missao, cena.estado);
  const linhas = [];
  if (r.xp) {
    const up = addXp(profile, r.xp);
    linhas.push(`✨ **${r.xp}** de XP`);
    if (up.to > up.from) linhas.push(`⬆️ Subiu para o **nível ${up.to}**! (+${up.gainedPoints} pontos de atributo${up.gainedSkillPoints ? `, +${up.gainedSkillPoints} de habilidade` : ''})`);
  }
  if (r.moeda) { profile.money = (profile.money ?? 0) + r.moeda; linhas.push(`**${fmt(r.moeda)}**`); }
  const juntos = {};
  for (const i of r.itens) juntos[i.itemId] = (juntos[i.itemId] ?? 0) + i.qtd;
  for (const [id, qtd] of Object.entries(juntos)) {
    const item = getItem(id);
    if (!item) continue;
    const antes = profile.inventory?.[id] ?? 0;
    const depois = addItem(profile, id, qtd) ?? antes;
    linhas.push(`${item.emoji} **${item.name}** ×${depois - antes}${depois - antes < qtd ? ' (a mochila não aguentou o resto)' : ''}`);
  }
  salvarFichas();
  cena.pagos[userId] = true; // só depois de a ficha estar salva
  store.salvar();
  return linhas;
}

// Estrelas pessoais: missão do MURAL dá as mesmas estrelas a cada participante, para o rank de Cavaleiro Mágico (merits/ranks.js).
// Não dependem de temporada. O código impede pagar a mesma pessoa duas vezes (a repetível vale a cada conclusão).
// Devolve { linhas, falhou }.
function darEstrelasPessoais(cena, missao, estrelas) {
  const linhas = [];
  let falhou = false;
  if (Origem.origemDe(missao.meta).tipo !== 'MURAL') return { linhas, falhou };
  const code = missao.meta.repetivel ? `missao-${cena.missaoId}-${cena.id}` : `missao-${cena.missaoId}`;
  for (const user of cena.membros) {
    const antes = ranks.rankOf(user);
    const r = meritos.recordPersonal({ user, amount: estrelas, code, squad: cena.esquadrao, reason: `${missao.meta.nome} (rank ${missao.meta.rank})` }, cliente?.user?.id ?? null);
    if (r.error) { console.error(`[missões] estrelas de ${user} na cena ${cena.id}: ${r.error}`); falhou = true; }
    if (!r.entry) continue;
    linhas.push(`⭐ **${nomeDe(user)}** ganhou **${estrelas}** (total: ${meritos.personalStars(user)})`);
    const agora = ranks.rankOf(user);
    if (agora !== antes) linhas.push(`🎖️ **${agora.name}**: ${nomeDe(user)} subiu de rank!`);
  }
  return { linhas, falhou };
}

// Estrelas do Esquadrão: vão uma vez só para o esquadrão de quem aceitou a missão. O código do registro impede dar em dobro:
// missão comum vale uma vez por esquadrão; a repetível vale a cada vez que é concluída. Devolve o texto do cartão (ou null).
function darEstrelas(cena, missao) {
  const { estrelas } = R.recompensaFinal(missao, cena.estado);
  if (!estrelas || cena.estrelasResolvidas) return null;
  const pessoais = darEstrelasPessoais(cena, missao, estrelas);
  let linha;
  if (!cena.esquadrao) linha = '-# ⭐ Sem estrelas: quem aceitou a missão não está em um esquadrão.';
  else if (!meritos.activeSeason()) linha = '-# ⭐ Sem estrelas: não há temporada ativa.';
  else {
    const code = missao.meta.repetivel ? `missao-${cena.missaoId}-${cena.id}` : `missao-${cena.missaoId}`;
    const jaDeu = meritos.entries({ squad: cena.esquadrao }).some(e => e.op === 'adicionar' && e.code === code && !meritos.correctionOf(e.id));
    const nome = meritos.getSquad(cena.esquadrao)?.name ?? cena.esquadrao;
    if (jaDeu) linha = `-# ⭐ ${nome} já tinha ganhado as estrelas desta missão.`;
    else {
      const r = meritos.record({ op: 'adicionar', squad: cena.esquadrao, amount: estrelas, code, reason: `Missão concluída: ${missao.meta.nome} (rank ${missao.meta.rank})`, participants: cena.membros }, cliente?.user?.id ?? null);
      if (r.error) {
        console.error(`[missões] estrelas da cena ${cena.id}: ${r.error}`);
        return ['-# ⭐ Não consegui registrar as estrelas do esquadrão agora: avise a staff.', ...pessoais.linhas].join('\n'); // fica em aberto: tenta de novo quando o bot reiniciar
      }
      linha = `⭐ **${nome}** ganhou **${estrelas}** ${estrelas === 1 ? 'estrela' : 'estrelas'}!`;
    }
  }
  if (pessoais.falhou) return [linha, '-# ⭐ Não consegui registrar as estrelas de alguém: avise a staff.', ...pessoais.linhas].join('\n'); // idem
  cena.estrelasResolvidas = true;
  store.salvar();
  return [linha, ...pessoais.linhas].join('\n');
}

async function concluir(cena, missao) {
  encerrar(cena, 'CONCLUIDA');
  const blocos = [`**${missao.meta.nome}**`];
  for (const uid of cena.membros) {
    if (cena.pagos[uid]) continue;
    blocos.push(`**${nomeDe(uid)}**\n${pagarUm(cena, missao, uid).join('\n') || '—'}`);
    store.marcarConcluida(uid, cena.missaoId);
    require('./eventos').registrar(uid, 'missao', { chave: `missao:${cena.id}:${uid}` }); // missões diárias/semanais
  }
  const estrelas = darEstrelas(cena, missao);
  if (estrelas) blocos.push(estrelas);
  store.salvar();
  const c = new ContainerBuilder().setAccentColor(COR).addTextDisplayComponents(texto('### 🏆 Missão concluída'));
  for (const b of blocos) c.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(texto(b));
  await postar(cena, payload(c));
}

// Termina o que um restart cortou: cenas concluídas com alguém sem pagar
async function pagarPendentes() {
  for (const cena of store.todasAsCenas()) {
    if (cena.status !== 'CONCLUIDA') continue;
    const pendentes = cena.membros.filter(u => !cena.pagos?.[u]);
    const c = carregar(cena.id);
    if (!c) continue;
    darEstrelas(c.cena, c.missao);
    if (!pendentes.length) continue;
    c.cena.pagos ??= {};
    for (const uid of pendentes) { pagarUm(c.cena, c.missao, uid); store.marcarConcluida(uid, cena.missaoId); }
    console.log(`[missões] Pagamento pendente concluído: ${cena.id}.`);
  }
}

// ---------------- Prazo da votação ----------------

function agendarPrazo(cena, missao) {
  clearTimeout(timers.get(cena.id));
  timers.delete(cena.id);
  const e = cena.estado;
  if (cena.status !== 'ATIVA' || e.prazoAte === null || missao.etapas[e.etapa]?.tipo !== 'DECISAO') return;
  const espera = Math.max(1000, e.prazoAte - Date.now() + 500);
  timers.set(cena.id, setTimeout(() => fecharPrazo(cena.id).catch(err => console.error('[missões] prazo da votação:', err)), espera));
}

function fecharPrazo(cenaId) {
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA') return;
    const t = R.fecharDecisaoPorPrazo(c.missao, c.cena.estado, c.cena.membros, Date.now());
    if (t) await aplicar(c.cena, c.missao, t);
  });
}

// ---------------- Aceitar, entrar, abandonar ----------------

// Por que `userId` não pode pegar a missão (texto) ou null
function bloqueio(userId, missaoId) {
  const pub = store.publicada(missaoId);
  if (!pub) return 'Essa missão não está disponível.';
  const profile = getProfile(userId);
  const meta = pub.json.meta;
  if (store.cenaAtivaDaMissao(userId, missaoId)) return 'Você já está nessa missão.';
  if (meta.nivelMinimo && profile.level < meta.nivelMinimo) return `Pede o nível ${meta.nivelMinimo} (você está no ${profile.level}).`;
  if (meta.nivelMaximo && profile.level > meta.nivelMaximo) return `É para quem está até o nível ${meta.nivelMaximo}.`;
  const h = store.historicoDe(userId, missaoId);
  if (h.concluidas) {
    if (!meta.repetivel) return 'Você já completou essa missão.';
    const falta = h.ultimaEm + meta.repetivel.cooldownHoras * 3_600_000 - Date.now();
    if (falta > 0) return `Dá para repetir <t:${Math.ceil((Date.now() + falta) / 1000)}:R>.`;
  }
  if (meta.categoria === 'EVENTO' && !store.extras().eventosAbertos?.[missaoId]) return 'Esse evento não está aberto.';
  return null;
}

// Quem entra junto: a party do líder (quem puder), senão só a pessoa
// `permitidos` (opcional): quem passa na regra do lugar onde a missão se pega (mural do esquadrão)
function grupoDe(userId, missaoId, permitidos = null) {
  const party = getParty(userId);
  if (!party) return { ids: [userId] };
  if (party.leaderId !== userId) return { erro: 'Só o líder da party aceita missões: o grupo todo entra junto. Peça a ele, ou saia da party.' };
  const ids = party.members.filter(id => !bloqueio(id, missaoId) && (!permitidos || permitidos.has(id)));
  return { ids, ficaramDeFora: party.members.filter(id => !ids.includes(id)) };
}

async function aceitar(interaction, missaoId) {
  const motivo = bloqueio(interaction.user.id, missaoId);
  if (motivo) return interaction.reply(fail(motivo));
  const pub = store.publicada(missaoId);
  // Onde se pega: NPC no canal certo, ou mural do esquadrão (só integrantes dele, cada um com a sua missão)
  const murais = store.extras().murais ?? {};
  const meta = pub.json.meta;
  const motivoDoLugar = Origem.bloqueioDeOrigem(meta, { canalId: interaction.channelId, userId: interaction.user.id, squad: squadOf(interaction.member), murais });
  if (motivoDoLugar) return interaction.reply(fail(motivoDoLugar));
  let permitidos = null;
  if (Origem.origemDe(meta).tipo === 'MURAL') {
    permitidos = new Set([interaction.user.id]);
    for (const id of getParty(interaction.user.id)?.members ?? []) {
      const m = await interaction.guild?.members.fetch(id).catch(() => null);
      const s = squadOf(m);
      if (s && !Origem.bloqueioDeOrigem(meta, { canalId: interaction.channelId, userId: id, squad: s, murais })) permitidos.add(id);
    }
  }
  const g = grupoDe(interaction.user.id, missaoId, permitidos);
  if (g.erro) return interaction.reply(fail(g.erro));
  await interaction.deferReply();
  const { estado, efeitos } = R.comecar(pub.json, pub.versao, Date.now(), interaction.user.id);
  const cena = store.criarCena({ missaoId, versao: pub.versao, estado, membros: g.ids, canal: interaction.channelId, esquadrao: squadOf(interaction.member)?.id ?? null });
  const nomes = g.ids.map(id => `**${nomeDe(id)}**`).join(', ');
  const fora = g.ficaramDeFora?.length ? `\n-# Ficaram de fora (não cumprem os requisitos ou já estão nela): ${g.ficaramDeFora.map(id => `<@${id}>`).join(', ')}.` : '';
  await interaction.editReply(cartao('📜 Missão aceita', `**${pub.json.meta.nome}** · rank ${pub.json.meta.rank}\n${nomes} ${g.ids.length > 1 ? 'aceitaram' : 'aceitou'} esta missão.${fora}`));
  return naCena(cena.id, async () => {
    const c = carregar(cena.id);
    await aplicar(c.cena, c.missao, { estado: c.cena.estado, efeitos }, interaction.channelId);
  });
}

// Alguém que entrou na party depois pode entrar na cena do líder
async function entrarNaCena(interaction, cenaId) {
  const c = carregar(cenaId);
  const uid = interaction.user.id;
  if (!c || c.cena.status !== 'ATIVA') return interaction.reply(fail('Essa missão já terminou.'));
  if (c.cena.membros.includes(uid)) return interaction.reply(fail('Você já está nessa missão.'));
  const party = getParty(uid);
  if (!party || !party.members.includes(c.cena.estado.dono)) return interaction.reply(fail('Só quem está na party de quem aceitou a missão entra nela.'));
  const motivo = bloqueio(uid, c.cena.missaoId);
  if (motivo) return interaction.reply(fail(motivo));
  const o = Origem.origemDe(c.missao.meta);
  if (o.tipo === 'MURAL') {
    const s = squadOf(interaction.member);
    if (!s || (o.esquadrao && o.esquadrao !== s.id)) return interaction.reply(fail('Essa é uma missão de mural: só integrantes do esquadrão entram.'));
    const semPatente = Origem.bloqueioDePatente(uid, c.missao.meta.rank);
    if (semPatente) return interaction.reply(fail(semPatente));
  }
  await naCena(cenaId, async () => { const f = carregar(cenaId); f.cena.membros.push(uid); store.salvar(); });
  return interaction.reply(say(`✅ Você entrou na missão **${c.missao.meta.nome}**. Ela segue de onde o grupo está.`, { ephemeral: true }));
}

async function abandonar(interaction, cenaId) {
  const uid = interaction.user.id;
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA' || !c.cena.membros.includes(uid)) return interaction.reply(fail('Essa missão não está mais com você.'));
    c.cena.membros = c.cena.membros.filter(id => id !== uid);
    if (c.cena.estado.dono === uid) c.cena.estado.dono = c.cena.membros[0] ?? null;
    if (!c.cena.membros.length) encerrar(c.cena, 'ABANDONADA');
    store.salvar();
    return interaction.reply(say(`🚪 Você abandonou **${c.missao.meta.nome}**. ${c.cena.membros.length ? 'O grupo continua.' : 'Dá para pegá-la de novo pelo `/missoes`.'}`, { ephemeral: true }));
  });
}

// ---------------- Conversa ----------------

const mensagemDeAbertura = nome => `${nome} se aproxima e puxa conversa.`;

// Fala do NPC (IA ou reserva) a partir do plano que o interpretador devolveu
async function falaDoPlano(cena, plano, mensagem, opcoes = {}) {
  const persona = store.persona(plano.personaId);
  if (!persona) return null;
  const f = await ia.falaDaPersona(persona, mensagem, {
    direcao: plano.direcao, fallbackIndex: plano.fallbackIndex, reserva: plano.reserva, semIa: opcoes.semIa, conversationKey: ia.chaveDeCena(cena.id, persona.id),
  });
  return cartaoDoNpc(persona, f.texto, { destaque: opcoes.destaque });
}

async function abrirConversa(interaction, cenaId, personaId) {
  const uid = interaction.user.id;
  await interaction.deferUpdate().catch(() => {});
  const erro = m => interaction.followUp(fail(m)).catch(() => {});
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA') return erro('Essa missão já terminou.');
    if (!c.cena.membros.includes(uid)) return erro('Você não está nessa missão.');
    const chave = R.chaveDoNpc(personaId);
    const ab = R.abrirConversa(c.missao, c.cena.estado, chave, interaction.channelId);
    if (!ab.ok) return erro(ab.motivo);
    const objetivo = c.etapa?.modo === 'objetivo';
    const r = R.aoFalar(c.missao, ab.estado, chave, Date.now(), objetivo ? { abertura: true } : {});
    if (!r) return erro('Essa conversa não está disponível.');
    const fala = await falaDoPlano(c.cena, r.plano, mensagemDeAbertura(nomeDe(uid)), { destaque: true });
    if (fala) await postar({ canal: interaction.channelId }, fala);
    await aplicar(c.cena, c.missao, r.transicao, interaction.channelId);
  });
}

// /falar: o jogador diz algo ao NPC da conversa aberta neste canal
function conversaAbertaAqui(userId, canal) {
  for (const cena of store.cenasAtivasDe(userId)) {
    const c = carregar(cena.id);
    if (c?.etapa?.tipo === 'CONVERSA' && cena.estado.activeNpc && (c.etapa.local?.modo === 'QUALQUER' || c.etapa.local?.channelId === canal)) return c;
  }
  return null;
}

async function falar(interaction, fala) {
  const uid = interaction.user.id;
  const pre = conversaAbertaAqui(uid, interaction.channelId);
  if (!pre) return interaction.reply(fail('Não há conversa aberta aqui. Clique em **Falar com…** no painel da missão primeiro.'));
  const chave = pre.cena.estado.activeNpc;
  await interaction.deferReply();
  const nome = nomeDe(uid);
  await interaction.editReply(say(`**${nome}**\n> ${fala.replace(/\n/g, '\n> ')}`));

  // O juiz roda FORA da fila (é lento); ao entrar na fila a etapa é conferida de novo
  const d = R.desafioEmJogo(pre.missao, pre.cena.estado, chave);
  const veredito = d ? await ia.julgar({ desafio: d.desafio, nomeDoNpc: d.nomeDoNpc, contexto: d.contexto, fala: `${nome}: ${fala}` }) : undefined;
  if (veredito) console.log(`[missões] juiz (${veredito.fonte}) cena ${pre.cena.id}: cumpriu=${veredito.cumpriu} violou=${veredito.violouProibido} — ${veredito.motivo}`);

  return naCena(pre.cena.id, async () => {
    const c = carregar(pre.cena.id);
    if (!c || c.cena.status !== 'ATIVA' || c.cena.estado.etapa !== pre.cena.estado.etapa || c.cena.estado.activeNpc !== chave) return;
    const r = R.aoFalar(c.missao, c.cena.estado, chave, Date.now(), d ? { veredito } : {});
    if (!r) return;
    const cartaoNpc = await falaDoPlano(c.cena, r.plano, `${nome}: ${fala}`);
    if (cartaoNpc) await postar({ canal: interaction.channelId }, cartaoNpc);
    await aplicar(c.cena, c.missao, r.transicao, interaction.channelId);
  });
}

// ---------------- Entrega, luta, voto, chegada ----------------

async function entregar(interaction, cenaId) {
  const uid = interaction.user.id;
  await interaction.deferUpdate().catch(() => {});
  const erro = m => interaction.followUp(fail(m)).catch(() => {});
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA' || c.etapa?.tipo !== 'ENTREGA') return erro('Essa entrega não está mais pedida.');
    if (!c.cena.membros.includes(uid)) return erro('Você não está nessa missão.');
    if (c.etapa.local?.modo === 'FIXO' && c.etapa.local.channelId !== interaction.channelId) return erro(`A entrega é em ${ondeFica(c.etapa.local.channelId)}.`);
    const plano = R.planoDaEntrega(c.etapa, c.cena.estado.bolsa);
    const profile = getProfile(uid);
    const falta = plano.daMochila.filter(i => !hasItem(profile, i.itemId, i.qtd));
    if (falta.length) return erro(`Faltam na sua mochila: ${falta.map(i => `${i.qtd}x ${getItem(i.itemId)?.name ?? i.itemId}`).join(', ')}.`);
    for (const i of plano.daMochila) addItem(profile, i.itemId, -i.qtd); // tira da mochila de quem clicou, na mesma fila da cena
    salvarFichas();
    const t = R.aoEntregar(c.missao, c.cena.estado, plano, Date.now());
    await aplicar(c.cena, c.missao, t, interaction.channelId);
  });
}

async function enfrentar(interaction, cenaId) {
  const uid = interaction.user.id;
  const c0 = carregar(cenaId);
  if (!c0 || c0.cena.status !== 'ATIVA' || c0.etapa?.tipo !== 'COMBATE') return interaction.reply(fail('Essa luta não está mais pedida.'));
  if (!c0.cena.membros.includes(uid)) return interaction.reply(fail('Você não está nessa missão.'));
  if (c0.etapa.local?.modo === 'FIXO' && c0.etapa.local.channelId !== interaction.channelId) return interaction.reply(fail(`A luta é em ${ondeFica(c0.etapa.local.channelId)}.`));
  if (inAnyBattle(uid)) return interaction.reply(fail('Você já está no meio de uma batalha.'));
  await interaction.deferReply();
  const combate = require('./combate');
  const r = await combate.iniciar(interaction, c0.cena, c0.etapa, { resolve: team => aoFimDoCombate(cenaId, team, interaction.channelId) });
  if (r.erro) return interaction.editReply(edicao(fail(r.erro)));
  c0.cena.canal = interaction.channelId;
  store.salvar();
}

function aoFimDoCombate(cenaId, team, canal) {
  if (team === null) return null; // fugiram ou a luta foi interrompida: a missão continua nesta etapa
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA' || c.etapa?.tipo !== 'COMBATE') return;
    const t = team === 0 ? R.aoVencerCombate(c.missao, c.cena.estado, Date.now()) : R.aoPerderCombate(c.missao, c.cena.estado, Date.now());
    if (t) await aplicar(c.cena, c.missao, t, canal);
  });
}

async function votar(interaction, cenaId, indice) {
  const uid = interaction.user.id;
  await interaction.deferUpdate().catch(() => {});
  const erro = m => interaction.followUp(fail(m)).catch(() => {});
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA' || c.etapa?.tipo !== 'DECISAO') return erro('Essa decisão já foi tomada.');
    const r = R.aoVotar(c.missao, c.cena.estado, uid, indice, c.cena.membros, Date.now());
    if (!r.ok) return erro(r.motivo);
    await aplicar(c.cena, c.missao, r.transicao, interaction.channelId);
  });
}

// Qualquer mensagem num canal vale como "cheguei" para quem tem uma viagem pedindo aquele canal
async function aoMensagem(message) {
  if (!message.guildId || message.author.bot || message.webhookId || message.system) return;
  const uid = message.author.id;
  for (const cena of store.cenasAtivasDe(uid)) {
    if (cena.estado.etapa === ETAPA_FIM) continue;
    const c = carregar(cena.id);
    if (c?.etapa?.tipo !== 'IR_ATE') continue;
    const pode = c.etapa.destinos.some(d => d.local.channelId === message.channelId) || (cena.estado.prazoAte !== null && Date.now() > cena.estado.prazoAte);
    if (!pode) continue;
    await naCena(cena.id, async () => {
      const f = carregar(cena.id);
      if (!f || f.cena.status !== 'ATIVA' || f.etapa?.tipo !== 'IR_ATE') return;
      const t = R.aoChegar(f.missao, f.cena.estado, message.channelId, Date.now());
      if (t) await aplicar(f.cena, f.missao, t, message.channelId);
    });
  }
}

// Repostar o painel da etapa atual (as mensagens antigas ficaram longe)
async function repostar(interaction, cenaId) {
  const c = carregar(cenaId);
  if (!c || c.cena.status !== 'ATIVA' || !c.cena.membros.includes(interaction.user.id)) return interaction.reply(fail('Essa missão não está mais com você.'));
  await interaction.deferUpdate().catch(() => {});
  c.cena.canal = interaction.channelId;
  store.salvar();
  const etapa = c.etapa;
  if (!etapa) return null;
  return postar(c.cena, cartao('📍 Onde estamos', R.instrucaoDaEtapa(etapa), botoesDaEtapa(c.cena, etapa)));
}

// ---------------- Botões (prefixo ms:) ----------------

async function handleMissionButton(interaction) {
  const [, acao, a, b] = interaction.customId.split(':');
  if (acao === 'fal') return abrirConversa(interaction, a, b);
  if (acao === 'ent') return entregar(interaction, a);
  if (acao === 'luta') return enfrentar(interaction, a);
  if (acao === 'vot') return votar(interaction, a, Number(b));
  if (acao === 'rep') return repostar(interaction, a);
  return require('./hub').handleHubComponent(interaction); // abas, aceitar, abandonar, entrar...
}

// Staff: conclui (paga normal) ou falha a cena de alguém
function forcar(cenaId, como) {
  return naCena(cenaId, async () => {
    const c = carregar(cenaId);
    if (!c || c.cena.status !== 'ATIVA') return false;
    c.cena.estado.etapa = ETAPA_FIM;
    if (como === 'concluir') await concluir(c.cena, c.missao);
    else await falhar(c.cena, 'A staff encerrou esta missão.');
    return true;
  });
}

// Staff: tira o jogador (ou todos) das missões em andamento, sem pagar nem avisar no canal. Devolve quantas missões saíram.
async function resetar(userId, missaoId) {
  const cenas = store.todasAsCenas().filter(c => c.status === 'ATIVA' && (!missaoId || c.missaoId === missaoId) && (!userId || c.membros.includes(userId)));
  for (const { id } of cenas) {
    await naCena(id, async () => {
      const c = store.cena(id);
      if (!c || c.status !== 'ATIVA') return;
      if (userId) {
        c.membros = c.membros.filter(m => m !== userId);
        if (c.estado.dono === userId) c.estado.dono = c.membros[0] ?? null;
        if (!c.membros.length) encerrar(c, 'ABANDONADA');
      } else encerrar(c, 'ABANDONADA');
      store.salvar();
    });
  }
  return cenas.length;
}

// ---------------- Boot ----------------

function iniciar(client) {
  cliente = client;
  require('./quests').limpar(); // diárias e semanais: registra as abas no /missoes, as escutas dos eventos e limpa o que ficou velho
  pagarPendentes().catch(err => console.error('[missões] pagar pendentes:', err));
  for (const cena of store.todasAsCenas()) {
    if (cena.status !== 'ATIVA') continue;
    const c = carregar(cena.id);
    if (c) agendarPrazo(c.cena, c.missao);
  }
  const n = store.limpar();
  if (n) console.log(`[missões] ${n} cena(s) antiga(s) limpa(s).`);
}

module.exports = {
  iniciar, edicao, forcar, resetar, aoFimDoCombate, pagarPendentes, aceitar, entrarNaCena, abandonar, falar, aoMensagem, handleMissionButton, aplicar, bloqueio, carregar, naCena, cartao, botao, payload, COR,
};
