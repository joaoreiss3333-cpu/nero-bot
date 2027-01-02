// Viagens pelo mapa (/viajar). Na ficha: `lugar` (onde está), `viagem` ({ de, para, modo, saiu, chega, grupo? }, só durante o caminho;
// `grupo`: ids de quem viaja junto)
// e `acessos` (o que libera os reinos). Os cargos do Discord só espelham a ficha: se algum falhar, `sincronizar` arruma depois.
const { getProfile, allProfiles, save } = require('../combat/profiles');
const { getAbility } = require('../combat/abilities');
const { grimoireTree } = require('../combat/characters');
const { addItem, hasItem } = require('../combat/items');
const { say } = require('../combat/ui');
const { deStaff } = require('../nomes');
const { LUGARES, INICIAL, ACESSOS, VASSOURA, MAGIAS, getLugar, iconeTexto, segundos, textoTempo } = require('./lugares');

const MOTIVO = 'Viagem pelo mapa';
const CARGOS = Object.values(LUGARES).flatMap(l => [l.em, l.caminhoCargo]);

const lugarDe = profile => getLugar(profile.lugar) ?? LUGARES[INICIAL];
const temAcesso = (profile, id) => !id || (profile.acessos ?? []).includes(id);

// Dá (ou tira) o que libera um reino. Depois, chame save().
function darAcesso(profile, id, ter = true) {
  if (!ACESSOS[id]) return false;
  const lista = new Set(profile.acessos ?? []);
  if (ter) lista.add(id); else lista.delete(id);
  profile.acessos = [...lista];
  return true;
}

// Jeitos de viajar do jogador: [{ id, nome, emoji, tempo, vagas, texto }], a pé primeiro e depois do mais lento ao mais rápido
function modosDe(profile) {
  const modos = [{ id: 'pe', nome: 'A pé', emoji: '👣', tempo: 1, vagas: 1, texto: 'partiu a pé' }];
  if (hasItem(profile, VASSOURA.item)) modos.push({ id: 'vassoura', ...VASSOURA });
  // Só valem as magias do grimório e do espírito de agora (trocar de grimório perde o transporte antigo)
  const minhas = new Set(grimoireTree(profile).map(a => a.id));
  for (const [id, m] of Object.entries(MAGIAS)) {
    if (!profile.learned.includes(id) || !minhas.has(id)) continue;
    const nome = m.nome ?? getAbility(id).name;
    modos.push({ id, nome, emoji: m.emoji, tempo: m.tempo, vagas: m.vagas, texto: `partiu usando **${nome}**` });
  }
  return modos.sort((a, b) => b.tempo - a.tempo);
}

// Por que a pessoa não pode partir agora (texto) ou null
function bloqueio(userId, profile) {
  if (profile.viagem) return 'Você já está viajando.';
  if (require('../combat/battle').inAnyBattle(userId)) return 'Você está no meio de uma batalha. Termine antes de viajar.';
  if (require('../dungeon/run').ocupado(userId)) return 'Você está num grupo de masmorra. Termine a expedição (ou saia da sala de espera) antes de viajar.';
  return null;
}

// Por que alguém não pode ir junto de `de` para `para` ("já está viajando", serve para "você" e para o nome da pessoa) ou null
function impede(userId, de, para) {
  const profile = allProfiles()[userId];
  if (!profile?.name) return 'não tem ficha';
  if (profile.viagem) return 'já está viajando';
  if (lugarDe(profile) !== de) return `não está em ${de.nome}`;
  if (require('../combat/battle').inAnyBattle(userId)) return 'está no meio de uma batalha';
  if (require('../dungeon/run').ocupado(userId)) return 'está num grupo de masmorra';
  if (!temAcesso(profile, para.requer)) return `precisa de: ${ACESSOS[para.requer].nome}`;
  return null;
}

// Deixa os cargos de lugar iguais à ficha: o do caminho durante a viagem, o do lugar no resto do tempo, nenhum sem ficha.
// Põe o novo antes de tirar o antigo, para a pessoa nunca ficar sem canal nenhum. Retorna true se mudou algo.
// Troca um cargo por vez: em lista, o discord.js regrava todos os cargos pela memória e pode apagar um que acabou de entrar.
async function sincronizarMembro(member) {
  if (member.user.bot) return false;
  const profile = allProfiles()[member.id];
  const quer = !profile?.name ? null : profile.viagem ? getLugar(profile.viagem.para)?.caminhoCargo : lugarDe(profile).em;
  const existe = id => member.guild.roles.cache.has(id);
  const tirar = CARGOS.filter(id => id !== quer && member.roles.cache.has(id));
  const por = quer && existe(quer) && !member.roles.cache.has(quer);
  if (por && deStaff(member.guild.roles.cache.get(quer))) throw new Error(`o cargo de lugar ${quer} tem permissão de staff, e o bot não entrega cargo assim`);
  if (por) await member.roles.add(quer, MOTIVO);
  for (const id of tirar) await member.roles.remove(id, MOTIVO);
  return !!(por || tirar.length);
}

async function sincronizar(guild, userId) {
  const member = await guild.members.fetch({ user: userId, force: true });
  return sincronizarMembro(member);
}

// O servidor do jogo: o que tem os cargos do mapa
const servidor = client => client.guilds.cache.find(g => g.roles.cache.has(LUGARES[INICIAL].em)) ?? null;

const mencoes = ids => new Intl.ListFormat('pt-BR').format(ids.map(id => `<@${id}>`));

async function avisar(client, canalId, ids, texto) {
  try {
    const canal = await client.channels.fetch(canalId);
    await canal.send({ ...say(texto), allowedMentions: { users: ids } });
  } catch (err) {
    console.error('[viagem] Não consegui avisar no canal:', err.message);
  }
}

const relogios = new Map(); // userId -> timer da chegada
function agendar(client, userId) {
  clearTimeout(relogios.get(userId));
  const v = allProfiles()[userId]?.viagem;
  if (!v) return relogios.delete(userId);
  relogios.set(userId, setTimeout(() => {
    relogios.delete(userId);
    chegar(client, userId).catch(err => console.error('[viagem] Chegada:', err));
  }, Math.max(0, v.chega - Date.now())));
}

// Começa a viagem. `passageiros`: ids de quem aceitou ir junto. Quem não puder mais ir fica, e o resto parte.
// Retorna { error } ou { lugar, modo, chega, foram: [ids], ficaram: [{ id, motivo }] }.
async function partir(guild, userId, destinoId, modoId, passageiros = []) {
  const profile = getProfile(userId);
  const erro = bloqueio(userId, profile);
  if (erro) return { error: erro };
  const de = lugarDe(profile), para = getLugar(destinoId);
  if (!para) return { error: 'Esse lugar não existe no mapa.' };
  if (para === de) return { error: `Você já está em **${para.nome}**.` };
  if (!temAcesso(profile, para.requer)) return { error: `🔒 ${ACESSOS[para.requer].falta}` };
  const modo = modosDe(profile).find(m => m.id === modoId);
  if (!modo) return { error: 'Você não tem mais esse jeito de viajar.' };

  const ficaram = [];
  let foram = [...new Set(passageiros)].filter(id => {
    if (id === userId) return false;
    const motivo = impede(id, de, para);
    if (motivo) ficaram.push({ id, motivo });
    return !motivo;
  });
  if (foram.length + 1 > modo.vagas) return { error: `**${modo.nome}** leva no máximo ${modo.vagas} pessoa(s), contando você.` };

  const s = segundos(de.id, para.id, modo.tempo);
  const agora = Date.now();
  // Grava antes de falar com o Discord: um segundo clique já encontra a viagem começada
  const grupo = [userId, ...foram];
  for (const id of grupo) {
    const p = getProfile(id);
    p.lugar = de.id;
    p.viagem = { de: de.id, para: para.id, modo: modo.id, saiu: agora, chega: agora + s * 1000, ...(foram.length && { grupo }) };
  }
  save();
  const desfazer = async ids => {
    for (const id of ids) delete getProfile(id).viagem;
    save();
    for (const id of ids) await sincronizar(guild, id).catch(() => {});
  };
  try {
    await sincronizar(guild, userId);
  } catch (err) {
    console.error('[viagem] Troca de cargos na partida:', err.message);
    await desfazer(grupo);
    return { error: 'Não consegui trocar os seus cargos no Discord, então você continua onde estava. Tente de novo ou avise a staff.' };
  }
  // O cargo de um passageiro falhou: só ele fica
  await Promise.all(foram.map(id => sincronizar(guild, id).catch(async err => {
    console.error('[viagem] Troca de cargos de passageiro:', err.message);
    ficaram.push({ id, motivo: 'não teve os cargos trocados no Discord' });
    await desfazer([id]);
  })));
  foram = foram.filter(id => !ficaram.some(f => f.id === id));
  for (const id of [userId, ...foram]) agendar(guild.client, id);
  const chega = Math.floor((agora + s * 1000) / 1000);
  await avisar(guild.client, para.caminho, [userId, ...foram], [
    `## 👣 A caminho: ${para.nome}`,
    `<@${userId}> saiu de **${de.nome}** e ${modo.texto}${foram.length ? `, levando ${mencoes(foram)}` : ''}. Chega <t:${chega}:R>.\n-# Aproveite o caminho para interpretar a viagem. O canal muda sozinho na chegada.`,
  ]);
  return { lugar: para, modo, chega, foram, ficaram };
}

// Fim do caminho: a pessoa, e quem viaja com ela, passa a estar no destino
async function chegar(client, userId) {
  const profile = allProfiles()[userId];
  const v = profile?.viagem;
  if (!v) return;
  if (v.chega > Date.now()) return agendar(client, userId);
  const para = getLugar(v.para) ?? LUGARES[INICIAL];
  // Do grupo, só quem ainda está nesta mesma viagem (a staff pode ter movido alguém no meio do caminho)
  const juntos = [...new Set([userId, ...(v.grupo ?? [])])].filter(id => {
    const o = allProfiles()[id]?.viagem;
    return o && o.saiu === v.saiu && o.para === v.para;
  });
  for (const id of juntos) {
    allProfiles()[id].lugar = para.id;
    delete allProfiles()[id].viagem;
  }
  save();
  const guild = servidor(client);
  if (!guild) return;
  await Promise.all(juntos.map(id => sincronizar(guild, id).catch(err => console.error('[viagem] Troca de cargos na chegada:', err.message))));
  await avisar(client, para.entrada, juntos, `${iconeTexto(para)} ${mencoes(juntos)} ${juntos.length > 1 ? 'chegaram' : 'chegou'}: **${para.nome}**.`);
}

// Staff: põe alguém direto num lugar, cancelando a viagem em andamento
async function mover(guild, userId, lugarId) {
  const profile = getProfile(userId);
  profile.lugar = getLugar(lugarId).id;
  delete profile.viagem;
  save();
  agendar(guild.client, userId);
  await sincronizar(guild, userId);
}

// Ao ligar o bot: retoma as viagens que estavam no meio (as vencidas chegam na hora)
function iniciar(client) {
  for (const [id, p] of Object.entries(allProfiles())) if (p.viagem) agendar(client, id);
}

// Vassoura de quem terminou o Exame de Admissão. Retorna os ids de quem ainda não tinha.
function darVassouras(ids) {
  const novos = ids.filter(id => {
    const profile = getProfile(id);
    if (hasItem(profile, VASSOURA.item)) return false;
    addItem(profile, VASSOURA.item, 1);
    return true;
  });
  if (novos.length) save();
  return novos;
}

module.exports = {
  lugarDe, temAcesso, darAcesso, modosDe, bloqueio, impede, mencoes, sincronizar, sincronizarMembro, partir, chegar, mover, iniciar, darVassouras, textoTempo,
};
