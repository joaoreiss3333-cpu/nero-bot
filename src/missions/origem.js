// Onde uma missão se pega ("origem"). Três jeitos, escolhidos no Estúdio (meta.origem):
//   LIVRE  (ou sem origem): aparece na aba História/Eventos do /missoes, em qualquer canal.
//   NPC    { canalId, npcId }: só no canal marcado, com `/procurar`; o NPC é quem oferece (ex.: o padre do vilarejo).
//   MURAL  { esquadrao? }: no mural do CT do esquadrão (canal registrado com /missaoadm mural), só para integrantes dele.
//          `esquadrao` vazio = o mural de qualquer esquadrão tem essa missão; com id = só daquele esquadrão.
// Aqui só há regras puras (sem Discord): o runtime e o /procurar chamam estas funções.
const { SQUADS } = require('../merits/store');

const TIPOS = ['LIVRE', 'NPC', 'MURAL'];
const CANAL = /^\d{15,25}$/;

const origemDe = meta => (TIPOS.includes(meta?.origem?.tipo) ? meta.origem : { tipo: 'LIVRE' });

// Erros do bloco meta.origem (lista de textos). `existePersona(id)` vem do catálogo.
function validar(origem, existePersona) {
  if (origem === undefined) return [];
  if (!origem || typeof origem !== 'object' || !TIPOS.includes(origem.tipo)) return [`meta.origem.tipo deve ser ${TIPOS.join(', ')}.`];
  const erros = [];
  if (origem.tipo === 'NPC') {
    if (!CANAL.test(String(origem.canalId ?? ''))) erros.push('meta.origem: escolha o canal onde o NPC oferece a missão.');
    if (!origem.npcId || !existePersona(origem.npcId)) erros.push('meta.origem: escolha o NPC que oferece a missão (crie em "NPCs").');
  }
  if (origem.tipo === 'MURAL' && origem.esquadrao && !SQUADS.some(s => s.id === origem.esquadrao)) erros.push('meta.origem.esquadrao: esquadrão desconhecido.');
  return erros;
}

// Patente: quem pode pegar missão de rank alto. A staff ainda vai definir os ranks dos Cavaleiros Mágicos (ver docs/missoes.md),
// então por enquanto qualquer integrante pega qualquer rank. Quando houver patentes, a regra entra SÓ aqui.
// `squad` = { id, name, role } (de merits/members.squadOf).
function patentePodeRank(squad, rankDaMissao) { // eslint-disable-line no-unused-vars
  return true;
}

// Por que a pessoa não pode pegar a missão DAQUI (texto) ou null.
//   canalId: canal onde ela está; squad: esquadrão dela ({id,name,role} ou null); murais: { esquadraoId: canalId }
function bloqueioDeOrigem(meta, { canalId, squad, murais }) {
  const o = origemDe(meta);
  if (o.tipo === 'NPC') return canalId === o.canalId ? null : 'Essa missão se pega com o NPC, no lugar dele (use `/procurar` lá).';
  if (o.tipo === 'MURAL') {
    if (!squad) return 'Missão de mural: só para integrantes de um esquadrão.';
    if (o.esquadrao && o.esquadrao !== squad.id) return 'Essa missão é de outro esquadrão.';
    if (murais?.[squad.id] !== canalId) return 'Essa missão se pega no mural do CT do seu esquadrão (use `/procurar` lá).';
    if (!patentePodeRank(squad, meta.rank)) return 'Sua patente ainda não dá acesso a missões desse rank.';
  }
  return null;
}

module.exports = { TIPOS, origemDe, validar, patentePodeRank, bloqueioDeOrigem };
