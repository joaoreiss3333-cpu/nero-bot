// De onde cada NPC é (para separar a lista do Estúdio por local). Sai sozinho da descrição do NPC:
//   1) frase de origem no título ou na personalidade ("nasceu em Hage", "do vilarejo de Sosshi");
//   2) um lugar citado no título ou na personalidade; 3) frase de origem em "o que sabe";
//   4) os canais onde ele aparece nas missões; 5) um lugar citado em "o que sabe". Nada disso = sem local.
const { CANAIS } = require('../combat/cenarios');

// nivel: o lugar mais específico ganha ("Hage, no Reino do Trevo" é Hage). canais: começo do id em cenarios.js.
const LUGARES = [
  { nome: 'Vilarejo de Hage', nivel: 1, busca: 'hage', canais: ['hage'] },
  { nome: 'Vilarejo de Raque', nivel: 1, busca: 'raque|ryacho', canais: ['raque'] },
  { nome: 'Kiten', nivel: 1, busca: 'kiten', canais: ['kiten'] },
  { nome: 'Vilarejo de Tolon', nivel: 1, busca: 'tolon', canais: ['spade_tolon'] },
  { nome: 'Reino do Trevo', nivel: 3, busca: 'reino d[oe] (?:trevo|clover)|clover|capital real|capital do reino', canais: ['reino'] },
  { nome: 'Reino de Spade', nivel: 2, busca: 'spade|reino de espadas?', canais: ['spade'] },
  { nome: 'Reino de Heart', nivel: 2, busca: 'heart|reino d[eo] (?:copas|coracao)', canais: ['heart'] },
  { nome: 'Reino de Diamond', nivel: 2, busca: 'diamond|reino d[eo] (?:ouros|diamantes?)', canais: ['diamond'] },
  { nome: 'Floresta das Bruxas', nivel: 2, busca: 'floresta das bruxas', canais: ['bruxas'] },
  { nome: 'Templo Subaquático', nivel: 2, busca: 'templo (?:subaquatico|submarino)', canais: ['templo'] },
  { nome: 'Vulcão Ultime', nivel: 2, busca: 'vulcao ultime', canais: ['vulcao'] },
  { nome: 'Zona da Rocha de Gravidade', nivel: 2, busca: 'rochas? de gravidade', canais: ['gravidade'] },
  { nome: 'Touros Negros', nivel: 2, busca: 'touros negros', canais: ['touros'] },
  { nome: 'Alvorecer Dourado', nivel: 2, busca: 'alvorecer dourado', canais: ['alvorecer'] },
  { nome: 'Águias de Prata', nivel: 2, busca: 'aguias de prata', canais: ['aguias'] },
  { nome: 'Leões Carmesins', nivel: 2, busca: 'leoes carmesins', canais: ['leoes'] },
  { nome: 'Rosa Azul', nivel: 2, busca: 'rosa azul', canais: ['rosa'] },
  { nome: 'Louva-a-Deus Verdes', nivel: 2, busca: 'louva-a-deus', canais: ['louva'] },
  { nome: 'Pavões Corais', nivel: 2, busca: 'pavoes corais', canais: ['pavoes'] },
  { nome: 'Orcas Púrpuras', nivel: 2, busca: 'orcas purpuras', canais: ['orcas'] },
  { nome: 'Cervo Ciano', nivel: 2, busca: 'cervo ciano', canais: ['cervo'] },
  { nome: 'Mundo aberto', nivel: 4, busca: null, canais: ['aberto'] },
];
const ORDEM = LUGARES.map(l => l.nome);

const semAcento = t => String(t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '');
// "nasceu/mora/veio/morador/órfão ... em|de" logo antes do lugar, sem passar de uma pontuação
const ORIGEM = '\\b(?:nasc\\w+|cresc\\w+|cri(?:ad[oa]|ou-se)|mora\\w*|viv[ei]\\w*|ve[im]\\w*|natural|origin\\w+|orf[ao]\\w*|habitante|e(?= d[eoa] )|era(?= d[eoa] )|vilarejo|vila|aldeia|povoado)\\b[^.,;!?\\n]{0,40}?\\b(?:de|do|da|dos|das|em|no|na|nos|nas|vilarejo|vila|aldeia|povoado)\\s+(?:o |a )?';

// O lugar conhecido citado no texto: o mais específico e, no empate, o que aparece primeiro
function lugarCitado(texto, prefixo = '') {
  const t = semAcento(texto);
  return LUGARES.filter(l => l.busca)
    .map(l => ({ l, pos: t.search(new RegExp(`${prefixo}\\b(?:${l.busca})\\b`, 'i')) }))
    .filter(a => a.pos >= 0)
    .sort((a, b) => a.l.nivel - b.l.nivel || a.pos - b.pos)[0]?.l.nome ?? null;
}

// Vilarejo que não está na lista: "vilarejo de Sosshi" vira "Vilarejo de Sosshi" (o nome precisa de letra maiúscula)
function vilarejoNovo(texto) {
  const m = /(?:^|[^\p{L}])(?:[Vv]ilarejo|[Vv]ila|[Aa]ldeia|[Pp]ovoado)\s+(?:d[eoa]s?\s+)?(?!Reino|Igreja)(\p{Lu}[\p{L}'-]+(?:\s\p{Lu}[\p{L}'-]+)*)/u.exec(String(texto ?? ''));
  return m && !lugarCitado(m[1]) ? `Vilarejo de ${m[1]}` : null;
}

const ehVilarejo = nome => LUGARES.some(l => l.nome === nome && l.nivel === 1);
const origemNoTexto = texto => {
  const conhecido = lugarCitado(texto, ORIGEM);
  if (ehVilarejo(conhecido)) return conhecido;
  // Só achou o reino (ou nada): se o texto também cita um vilarejo, ele é mais exato
  const citado = lugarCitado(texto);
  return vilarejoNovo(texto) ?? (conhecido && ehVilarejo(citado) ? citado : conhecido);
};

function lugarDoCanal(canalId, canal) {
  const id = CANAIS.find(([, c]) => c === String(canalId))?.[0];
  const achado = id && LUGARES.filter(l => l.canais.some(p => id === p || id.startsWith(`${p}_`))).sort((a, b) => a.nivel - b.nivel)[0];
  if (achado) return achado.nome;
  if (!canal) return `Canal ${canalId}`;
  return lugarCitado(`${canal.nome.replace(/[-_]/g, ' ')} ${canal.categoria}`) ?? (canal.categoria || canal.nome);
}

// canaisDele: ids dos canais das missões dele; canais: os canais do Discord ({ id, nome, categoria })
function lugaresDoNpc(p, canaisDele = [], canais = []) {
  const descricao = [p.titulo, p.personalidade].filter(Boolean).join('\n');
  const um = origemNoTexto(descricao) ?? lugarCitado(descricao) ?? origemNoTexto(p.oQueSabe);
  if (um) return [um];
  if (canaisDele.length) return [...new Set(canaisDele.map(id => lugarDoCanal(id, canais.find(c => c.id === id))))];
  const citado = lugarCitado(p.oQueSabe);
  return citado ? [citado] : [];
}

module.exports = { ORDEM, lugaresDoNpc };
