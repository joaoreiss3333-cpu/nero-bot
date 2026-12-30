// Catálogo das missões DIÁRIAS e SEMANAIS. Só dados: o motor está em quests.js. Para criar uma nova, é só acrescentar uma linha.
//
//   q(id, emoji, nome, objetivo, metricas[], alvo, { material?, distinct?, need? })
//   metricas  nomes de evento do jogo (ver EVENTOS abaixo). Um evento alimenta a diária e a semanal ao mesmo tempo.
//   distinct  conta quantas métricas DIFERENTES da lista aconteceram (em vez de somar)
//   material  { item, qty }: cobra o item no RESGATE (fica fora da descrição pública)
//   need      pré-requisito para a missão entrar no sorteio: 'party' (quem está numa party)
//
// EVENTOS que o jogo emite hoje (src/missions/eventos.js): coletar, pescar, cacar (vitória na caçada), criar, venda, compra,
// comer, pvp (vitória em duelo de pelo menos 2 rodadas), masmorra (vitória),
// masmorra_grupo (vitória com 2 ou mais na expedição), missao (missão de história concluída),
// mat:<id do item> (quantidade coletada daquele material).
//
// Os NÚMEROS abaixo (alvos e recompensas) são PROVISÓRIOS: o balanceamento fica para a revisão geral.
const q = (id, emoji, nome, objetivo, metricas, alvo, extra = {}) => ({ id, emoji, nome, objetivo, metricas, alvo, ...extra });

const DIARIAS = [
  q('d_coletar', '🪵', 'Coletor do dia', 'Colete 5 vezes', ['coletar'], 5),
  q('d_pescar', '🎣', 'Pescador do dia', 'Pesque 4 vezes', ['pescar'], 4),
  q('d_cacar', '🐗', 'Caçador do dia', 'Vença 1 caçada', ['cacar'], 1),
  q('d_criar', '🔨', 'Artesão do dia', 'Fabrique 1 item', ['criar'], 1),
  q('d_vender', '💰', 'Mercador do dia', 'Venda itens 3 vezes', ['venda'], 3),
  q('d_comprar', '🛒', 'Cliente do dia', 'Compre 2 vezes nas lojas', ['compra'], 2),
  q('d_comer', '🍽️', 'Bem alimentado', 'Coma 2 vezes', ['comer'], 2),
  q('d_variado', '🧭', 'Faz-tudo', 'Faça 3 atividades diferentes (coletar, pescar, caçar, fabricar)', ['coletar', 'pescar', 'cacar', 'criar'], 3, { distinct: true }),
  q('d_duelo', '⚔️', 'Duelista do dia', 'Vença 1 duelo de 2 rodadas ou mais', ['pvp'], 1),
  q('d_masmorra', '🏛️', 'Explorador do dia', 'Vença 1 masmorra', ['masmorra'], 1),
  q('d_missao', '📜', 'Cumpridor do dia', 'Conclua 1 missão de história', ['missao'], 1),
];

const SEMANAIS = [
  q('w_coletar', '🪵', 'Grande coleta', 'Colete 30 vezes', ['coletar'], 30),
  q('w_pescar', '🎣', 'Pesca da semana', 'Pesque 20 vezes', ['pescar'], 20),
  q('w_cacar', '🐗', 'Caçada da semana', 'Vença 8 caçadas', ['cacar'], 8),
  q('w_criar', '🔨', 'Oficina da semana', 'Fabrique 8 itens', ['criar'], 8),
  q('w_vender', '💰', 'Feira da semana', 'Venda itens 15 vezes', ['venda'], 15),
  q('w_comprar', '🛒', 'Compras da semana', 'Compre 10 vezes nas lojas', ['compra'], 10),
  q('w_duelo', '⚔️', 'Arena da semana', 'Vença 5 duelos de 2 rodadas ou mais', ['pvp'], 5),
  q('w_masmorra', '🏛️', 'Masmorras da semana', 'Vença 3 masmorras', ['masmorra'], 3),
  q('w_missao', '📜', 'Histórias da semana', 'Conclua 3 missões de história', ['missao'], 3),
  q('w_variado', '🧭', 'Jack de todas as tarefas', 'Faça 5 atividades diferentes (coletar, pescar, caçar, fabricar, masmorra)', ['coletar', 'pescar', 'cacar', 'criar', 'masmorra'], 5, { distinct: true }),
  q('w_madeira', '🪵', 'Madeireiro', 'Entregue 15 madeiras', ['mat:madeira'], 15, { material: { item: 'madeira', qty: 15 } }),
  q('w_grupo', '🤝', 'Em boa companhia', 'Vença 3 masmorras com pelo menos mais 1 jogador', ['masmorra_grupo'], 3, { need: 'party' }),
];

// Quantas missões sorteadas por período, e a recompensa por missão (provisória).
// O XP cresce com o nível (nível × xpPorNivel), nunca abaixo de `xp`. As moedas são iguais em todo nível.
const SORTEIO = { diaria: 3, semanal: 3 };
const RECOMPENSA = { diaria: { xp: 40, xpPorNivel: 4, moeda: 20 }, semanal: { xp: 150, xpPorNivel: 15, moeda: 90 } };
const xpDaMissao = (tipo, nivel) => Math.max(RECOMPENSA[tipo].xp, RECOMPENSA[tipo].xpPorNivel * nivel);

// Anti-farm do duelo: duelo de 1 rodada não conta; o mesmo adversário vale no máximo 2 vezes por dia
const PVP = { rodadasMinimas: 2, mesmoParPorDia: 2 };

module.exports = { DIARIAS, SEMANAIS, SORTEIO, RECOMPENSA, xpDaMissao, PVP, q };
