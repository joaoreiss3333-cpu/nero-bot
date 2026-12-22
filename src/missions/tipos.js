// Estúdio de Missões: formas e constantes. Uma missão é um JSON (um "grafo" de etapas) que o interpretador (regras.js) joga.
// Este arquivo só tem constantes e o estado vazio: nenhum require de execução, para qualquer módulo poder importá-lo.
//
// Missão = { meta, inicio, etapas: { id: etapa }, recompensa }
// Etapas: NARRACAO, CONVERSA (livre | ouvir | objetivo), IR_ATE, ENTREGA, COMBATE, DECISAO.
// Destinos: id de outra etapa, 'CONCLUIR' ou 'FALHAR'.

const CATEGORIAS = ['HISTORIA', 'EVENTO']; // HISTORIA = aba História do /missoes; EVENTO = a staff oferece quando quiser
const RANKS = ['D', 'C', 'B', 'A', 'S'];

// Faixa de recompensa por rank (provisória: balanceamento fica para a revisão geral). Fora da faixa = só um aviso no editor.
const FAIXA_DO_RANK = {
  D: { xp: [20, 300], moeda: [10, 150] },
  C: { xp: [100, 900], moeda: [50, 400] },
  B: { xp: [300, 2500], moeda: [150, 1000] },
  A: { xp: [800, 6000], moeda: [400, 2500] },
  S: { xp: [2000, 15000], moeda: [1000, 6000] },
};
const RANKS_COM_ESTRELAS = ['C', 'B', 'A', 'S']; // só estes podem dar Estrelas do Esquadrão (recompensa.estrelas, opcional)
const TETO = { xp: 50000, moeda: 50000 }; // acima disso é erro (provavelmente um zero a mais)

const CONCLUIR = 'CONCLUIR';
const FALHAR = 'FALHAR';
const ETAPA_FIM = '#fim'; // o '#' nunca passa no formato de id de etapa
const ID_DE_ETAPA = /^[a-z0-9_]{1,32}$/;
const ID_DE_MISSAO = /^[a-z0-9_]{3,40}$/;
const ID_DE_PECA = /^[a-z0-9_]{2,32}$/; // NPC e inimigo

const TIPOS_DE_ETAPA = ['NARRACAO', 'CONVERSA', 'IR_ATE', 'ENTREGA', 'COMBATE', 'DECISAO'];
const DESFECHOS_DA_FALA = ['abertura', 'cumpriu', 'naoCumpriu', 'violou'];

// Limites da conversa (a conversa é curta e não falha a missão: ver validador.js)
const LIMITES = {
  nome: [3, 80], descricao: [10, 600], texto: [1, 1500], rotulo: [1, 60],
  falas: [1, 6], npcs: [1, 4], destinos: [1, 6], itens: [1, 6], opcoes: [2, 4], inimigos: [1, 4], corposMax: 8,
  prazoDecisaoMin: [1, 30], prazoViagemMin: [1, 600], tentativas: [1, 4],
  mensagensPorEtapa: 6, mensagensPorNpc: 4,
};

// Estado da CENA (o que a missão guarda enquanto o grupo joga). Toda escrita vai para a cena inteira.
// Campo novo precisa entrar aqui E em lerEstado (que descarta o que não conhece).
function estadoVazio(versao) {
  return {
    versao, etapa: '', activeNpc: null, falas: {}, ouvidos: [], tentativas: {}, convencidos: [], perdidos: [], dicas: [],
    chegadas: [], prazoAte: null, percurso: [], pendentes: [], dono: null, votos: {}, escolhas: [], bolsa: {},
  };
}

const CAMPOS_DO_ESTADO = Object.keys(estadoVazio(1));

// Lê um estado gravado (qualquer versão): campo que falta vira vazio, campo desconhecido é descartado.
function lerEstado(bruto) {
  const base = estadoVazio(Number(bruto?.versao) || 1);
  if (!bruto || typeof bruto !== 'object') return base;
  for (const k of CAMPOS_DO_ESTADO) if (bruto[k] !== undefined && bruto[k] !== null) base[k] = bruto[k];
  if (bruto.prazoAte === null) base.prazoAte = null;
  if (bruto.activeNpc === null) base.activeNpc = null;
  if (bruto.dono === null) base.dono = null;
  return base;
}

module.exports = {
  CATEGORIAS, RANKS, RANKS_COM_ESTRELAS, FAIXA_DO_RANK, TETO, CONCLUIR, FALHAR, ETAPA_FIM, ID_DE_ETAPA, ID_DE_MISSAO, ID_DE_PECA,
  TIPOS_DE_ETAPA, DESFECHOS_DA_FALA, LIMITES, estadoVazio, lerEstado,
};
