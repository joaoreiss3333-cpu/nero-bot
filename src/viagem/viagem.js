// Viagens pelo mapa (/viajar). Na ficha: `lugar` (onde está), `viagem` ({ de, para, modo, saiu, chega }, só durante o caminho)
// `acessos` (o que libera os reinos) e `visitaCt` (o CT de outro esquadrão onde a staff pôs a pessoa). Os cargos do Discord só espelham a ficha: se algum falhar, `sincronizar` arruma depois.
const { getProfile, allProfiles, save } = require('../combat/profiles');
const { getAbility } = require('../combat/abilities');
const { grimoireTree } = require('../combat/characters');
const { addItem, hasItem } = require('../combat/items');
const { say } = require('../combat/ui');
const merits = require('../merits/store');
const { squadOf } = require('../merits/members');
const { deStaff } = require('../nomes');
const { LUGARES, INICIAL, ACESSOS, VASSOURA, MAGIAS, getLugar, segundos, textoTempo } = require('./lugares');

const MOTIVO = 'Viagem pelo mapa';
const CARGOS = Object.values(LUGARES).flatMap(l => [l.em, l.caminhoCargo]);

const lugarDe = profile => getLugar(profile.lugar) ?? LUGARES[INICIAL];
const temAcesso = (profile, id) => !id || (profile.acessos ?? []).includes(id);

// CT é só para o esquadrão dono: quem não é dele nem vê o lugar no /viajar. `member`: com os cargos de agora.
const podeVer = (member, lugar) => !lugar.esquadrao || squadOf(member)?.id === lugar.esquadrao;

// Dá (ou tira) o que libera um reino. Depois, chame save().
function darAcesso(profile, id, ter = true) {
  if (!ACESSOS[id]) return false;
  const lista = new Set(profile.acessos ?? []);
  if (ter) lista.add(id); else lista.delete(id);
  profile.acessos = [...lista];
  return true;
}

// Jeitos de viajar do jogador: [{ id, nome, emoji, tempo, texto }], a pé primeiro e depois do mais lento ao mais rápido
function modosDe(profile) {
  const modos = [{ id: 'pe', nome: 'A pé', emoji: '👣', tempo: 1, texto: 'partiu a pé' }];
  if (hasItem(profile, VASSOURA.item)) modos.push({ id: 'vassoura', ...VASSOURA });
  // Só valem as magias do grimório e do espírito de agora (trocar de grimório perde o transporte antigo)
  const minhas = new Set(grimoireTree(profile).map(a => a.id));
  for (const [id, m] of Object.entries(MAGIAS)) {
    if (!profile.learned.includes(id) || !minhas.has(id)) continue;
    const nome = m.nome ?? getAbility(id).name;
    modos.push({ id, nome, emoji: m.emoji, tempo: m.tempo, texto: `partiu usando **${nome}**` });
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

// Quem saiu do esquadrão (ou trocou) estando no CT dele, ou a caminho de lá, volta para a capital. Muda só a ficha; devolve
// o CT de onde a pessoa saiu, ou null. Quem a staff levou com /viajaradm mover (`visitaCt`) fica.
const voltas = new Map(); // userId -> timer: no meio de uma batalha, tenta de novo depois
function sairDoCt(member, profile) {
  const ct = getLugar(profile.viagem?.para ?? profile.lugar);
  if (!ct?.esquadrao) return null;
  const cargo = merits.squadConfig(ct.esquadrao).roleId;
  if (!cargo || !member.guild.roles.cache.has(cargo)) return null; // esquadrão sem cargo ligado: não dá para saber quem saiu
  if (member.roles.cache.has(cargo)) {
    if (profile.visitaCt) { delete profile.visitaCt; save(); } // entrou no esquadrão: não é mais visita
    return null;
  }
  if (profile.visitaCt === ct.id) return null;
  if (require('../combat/battle').inAnyBattle(member.id)) {
    clearTimeout(voltas.get(member.id));
    voltas.set(member.id, setTimeout(() => {
      voltas.delete(member.id);
      sincronizar(member.guild, member.id).catch(err => console.error('[viagem] Saída do CT:', err.message));
    }, 60_000));
    return null;
  }
  profile.lugar = INICIAL;
  delete profile.viagem;
  save();
  agendar(member.guild.client, member.id); // sem viagem: só desliga o relógio da chegada
  return ct;
}

// Deixa os cargos de lugar iguais à ficha: o do caminho durante a viagem, o do lugar no resto do tempo, nenhum sem ficha.
// Põe o novo antes de tirar o antigo, para a pessoa nunca ficar sem canal nenhum. Retorna true se mudou algo.
// Troca um cargo por vez: em lista, o discord.js regrava todos os cargos pela memória e pode apagar um que acabou de entrar.
async function sincronizarMembro(member) {
  if (member.user.bot) return false;
  const profile = allProfiles()[member.id];
  const ct = profile?.name ? sairDoCt(member, profile) : null;
  const quer = !profile?.name ? null : profile.viagem ? getLugar(profile.viagem.para)?.caminhoCargo : lugarDe(profile).em;
  const existe = id => member.guild.roles.cache.has(id);
  const tirar = CARGOS.filter(id => id !== quer && member.roles.cache.has(id));
  const por = quer && existe(quer) && !member.roles.cache.has(quer);
  if (por && deStaff(member.guild.roles.cache.get(quer))) throw new Error(`o cargo de lugar ${quer} tem permissão de staff, e o bot não entrega cargo assim`);
  if (por) await member.roles.add(quer, MOTIVO);
  for (const id of tirar) await member.roles.remove(id, MOTIVO);
  if (ct) {
    const capital = LUGARES[INICIAL];
    await avisar(member.guild.client, capital.entrada, member.id, `${capital.emoji} <@${member.id}> voltou para **${capital.nome}**: o **${ct.nome}** é só para quem é do esquadrão.`, true);
  }
  return !!(por || tirar.length);
}

async function sincronizar(guild, userId) {
  const member = await guild.members.fetch({ user: userId, force: true });
  return sincronizarMembro(member);
}

// O servidor do jogo: o que tem os cargos do mapa
const servidor = client => client.guilds.cache.find(g => g.roles.cache.has(LUGARES[INICIAL].em)) ?? null;

async function avisar(client, canalId, userId, texto, marcar) {
  try {
    const canal = await client.channels.fetch(canalId);
    await canal.send({ ...say(texto), allowedMentions: { users: marcar ? [userId] : [] } });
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

// Começa a viagem. Retorna { error } ou { lugar, modo, chega }.
async function partir(guild, userId, destinoId, modoId) {
  // CT: confere o esquadrão pelos cargos de agora. Antes de tudo, porque daqui até gravar a viagem não pode haver espera
  // (dois cliques juntos começariam duas viagens).
  const destino = getLugar(destinoId);
  if (destino?.esquadrao && !podeVer(await guild.members.fetch({ user: userId, force: true }).catch(() => null), destino)) {
    return { error: `🔒 O **${destino.nome}** é só para quem é do esquadrão.` };
  }
  const profile = getProfile(userId);
  const erro = bloqueio(userId, profile);
  if (erro) return { error: erro };
  const de = lugarDe(profile), para = getLugar(destinoId);
  if (!para) return { error: 'Esse lugar não existe no mapa.' };
  if (para === de) return { error: `Você já está em **${para.nome}**.` };
  if (!temAcesso(profile, para.requer)) return { error: `🔒 ${ACESSOS[para.requer].falta}` };
  const modo = modosDe(profile).find(m => m.id === modoId);
  if (!modo) return { error: 'Você não tem mais esse jeito de viajar.' };

  const s = segundos(de.id, para.id, modo.tempo);
  const agora = Date.now();
  // Grava antes de falar com o Discord: um segundo clique já encontra a viagem começada
  profile.lugar = de.id;
  profile.viagem = { de: de.id, para: para.id, modo: modo.id, saiu: agora, chega: agora + s * 1000 };
  save();
  try {
    await sincronizar(guild, userId);
  } catch (err) {
    console.error('[viagem] Troca de cargos na partida:', err.message);
    delete profile.viagem;
    save();
    await sincronizar(guild, userId).catch(() => {});
    return { error: 'Não consegui trocar os seus cargos no Discord, então você continua onde estava. Tente de novo ou avise a staff.' };
  }
  agendar(guild.client, userId);
  const chega = Math.floor(profile.viagem.chega / 1000);
  await avisar(guild.client, para.caminho, userId, [
    `## 👣 A caminho: ${para.nome}`,
    `<@${userId}> saiu de **${de.nome}** e ${modo.texto}. Chega <t:${chega}:R>.\n-# Aproveite o caminho para interpretar a viagem. O canal muda sozinho na chegada.`,
  ], true);
  return { lugar: para, modo, chega };
}

// Fim do caminho: a pessoa passa a estar no destino
async function chegar(client, userId) {
  const profile = allProfiles()[userId];
  const v = profile?.viagem;
  if (!v) return;
  if (v.chega > Date.now()) return agendar(client, userId);
  const para = getLugar(v.para) ?? LUGARES[INICIAL];
  profile.lugar = para.id;
  delete profile.viagem;
  delete profile.visitaCt;
  save();
  const guild = servidor(client);
  if (!guild) return;
  await sincronizar(guild, userId).catch(err => console.error('[viagem] Troca de cargos na chegada:', err.message));
  if (lugarDe(profile) !== para) return; // era um CT e a pessoa saiu do esquadrão no caminho: já voltou para a capital
  await avisar(client, para.entrada, userId, `${para.emoji} <@${userId}> chegou: **${para.nome}**.`, true);
}

// Staff: põe alguém direto num lugar, cancelando a viagem em andamento
async function mover(guild, userId, lugarId) {
  const profile = getProfile(userId);
  const lugar = getLugar(lugarId);
  profile.lugar = lugar.id;
  delete profile.viagem;
  if (lugar.esquadrao) profile.visitaCt = lugar.id; else delete profile.visitaCt; // quem é do esquadrão perde a marca em sairDoCt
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
  lugarDe, temAcesso, podeVer, darAcesso, modosDe, bloqueio, sincronizar, sincronizarMembro, partir, chegar, mover, iniciar, darVassouras, textoTempo,
};
