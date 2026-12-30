// Terreno da batalha: as ESTRUTURAS que a arte do cenário mostra (árvores, casas, água...) e as MARCAS que as magias
// deixam no chão (poça, chamas, gelo...). Guia das regras em docs/terreno.md. Números provisórios (revisão geral depois).
//
// Estado em `battle.terreno` (criado na primeira consulta):
//   base    { 'col,row': letra }   estruturas do cenário que ainda estão de pé (letras em terrenoMapas.js)
//   marcas  { 'col,row': { tipo, turns, dono } }   marcas de magia; os turnos contam no fim do turno de quem lançou
// `player.alto`: o jogador subiu numa árvore, telhado ou pedra (ação bônus Subir).
const fx = require('./effects');
const { distance, samePos, cellsOf, DIRECTIONS } = require('./grid');
const { idDoCanal } = require('./cenarios');
const MAPAS = require('./terrenoMapas');

// Estruturas do cenário. `bloqueia`: ninguém anda ali (quem está no alto anda de telhado em telhado). `parede`: segura
// magias em linha e cone. `subir`: dá para subir com a ação bônus. `quebra`: magias fortes derrubam (`sobra`: o que fica).
const ESTRUTURAS = {
  A: { id: 'arvore', nome: 'Árvore', emoji: '🌳', cobertura: 0.1, subir: true, inflamavel: true, quebra: true },
  G: { id: 'mato', nome: 'Mato alto', emoji: '🌾', esconde: true, inflamavel: true, quebra: true },
  C: { id: 'casa', nome: 'Construção', emoji: '🏠', bloqueia: true, parede: true, subir: true, quebra: true, sobra: 'escombros' },
  P: { id: 'pedra', nome: 'Pedra', emoji: '🪨', bloqueia: true, parede: true, subir: true, quebra: true, sobra: 'escombros' },
  M: { id: 'moveis', nome: 'Móveis', emoji: '📦', cobertura: 0.08, inflamavel: true, quebra: true },
  W: { id: 'agua', nome: 'Água', emoji: '🌊', custo: 2, agua: true, efeito: { effect: 'encharcado', turns: 2 } },
  L: { id: 'lava', nome: 'Lava', emoji: '🌋', efeito: { effect: 'queimadura', turns: 2 } },
  I: { id: 'gelo', nome: 'Gelo', emoji: '❄️', escorrega: true },
  S: { id: 'areia', nome: 'Areia movediça', emoji: '🏜️', efeito: { effect: 'lentidao', turns: 1 } },
  X: { id: 'abismo', nome: 'Abismo', emoji: '🕳️', bloqueia: true, queda: true },
};

// Marcas de magia no chão. Quem entra na casa, ou começa o turno nela, recebe o `efeito`.
const MARCAS = {
  poca: { nome: 'Poça', emoji: '💧', icone: 'encharcado', cor: '#3fa9ff', agua: true, efeito: { effect: 'encharcado', turns: 2 }, texto: 'O chão ficou encharcado' },
  chamas: { nome: 'Chamas', emoji: '🔥', icone: 'queimadura', cor: '#ff6a2b', efeito: { effect: 'queimadura', turns: 2 }, texto: 'O chão pegou fogo' },
  gelo: { nome: 'Gelo', emoji: '🧊', icone: 'congelado', cor: '#9fe8ff', escorrega: true, texto: 'O chão congelou' },
  emaranhado: { nome: 'Emaranhado', emoji: '🌿', icone: 'preso', cor: '#5fd46a', inflamavel: true, efeito: { effect: 'preso', turns: 1 }, texto: 'Raízes e vinhas cobriram o chão' },
  espinhos: { nome: 'Espinhos', emoji: '🌵', icone: 'sangramento', cor: '#d04a4a', efeito: { effect: 'sangramento', turns: 2 }, texto: 'Espinhos ficaram fincados no chão' },
  nevoa: { nome: 'Névoa', emoji: '🌫️', icone: 'cegueira', cor: '#d8dee8', esconde: true, texto: 'Uma névoa cobriu a área' },
  veneno: { nome: 'Gás venenoso', emoji: '☠️', icone: 'envenenado', cor: '#b46cff', efeito: { effect: 'envenenado', turns: 2 }, texto: 'Um gás venenoso ficou no ar' },
  carregado: { nome: 'Chão carregado', emoji: '⚡', cor: '#ffe14a', dano: 0.04, texto: 'O chão ficou carregado' },
  escombros: { nome: 'Escombros', emoji: '🪨', cor: '#9a8f80', custo: 2, texto: 'Pedras e escombros cobriram o chão' },
};

// O que cada magia faz no terreno. Só as que fazem sentido pelo texto delas; as outras não mexem no chão.
//   marca      deixa essa marca nas casas que pegou (`chance`: só em parte delas)
//   quebra     derruba as estruturas das casas que pegou
//   limpa      apaga as marcas (true) ou só as da lista
//   seca       apaga poças e gelo
//   queimaPlantas  derruba árvores, mato e emaranhados
//   atravessa  não é segurada por paredes (linha e cone)
// Além disso, o elemento da magia (`element`) reage com o chão: fogo queima plantas e evapora água, gelo congela a água,
// água apaga o fogo, vento espalha névoa e chamas, relâmpago corre pela água.
const MAGIAS = {
  // Água
  esferas_de_agua_do_dragao_do_mar: { marca: 'poca' },
  martelo_do_deus_do_mar: { marca: 'poca', quebra: true },
  serpente_marinha: { marca: 'poca' },
  projeteis_de_agua_condensada: { marca: 'poca' },
  // Fogo
  arremesso_caotico_da_prisao_da_morte: { marca: 'chamas', chance: 0.4 },
  bola_de_fogo_explosiva: { marca: 'chamas' },
  bola_de_fogo_explosiva_gigantesca: { marca: 'chamas', quebra: true },
  chamas_espirais: { marca: 'chamas' },
  chamas_espiral_profundas: { marca: 'chamas' },
  leo_rugiens: { marca: 'chamas' },
  purgatorio_de_calidus_brachium: { marca: 'chamas' },
  salamandra_sopro_da_salamandra: { marca: 'chamas' },
  salamandra_onda_de_calor: { seca: true },
  // Gelo
  agulha_de_gelo: { marca: 'gelo' },
  execucao_glacial: { marca: 'gelo' },
  bloco_de_gelo_de_jotunn: { marca: 'gelo' },
  ponte_de_sincelo: { marca: 'gelo' },
  // Plantas, raízes, fios
  descida_da_arvore_magica: { marca: 'emaranhado' },
  paraiso_de_rosa_azul: { marca: 'emaranhado' },
  rede_de_fios: { marca: 'emaranhado' },
  ferroes_do_porco_espinho_demoniaco: { marca: 'espinhos' },
  lanca_de_fios_escarlate: { marca: 'espinhos' },
  // Névoa, fumaça, pétalas
  tempestade_magica_de_petalas: { marca: 'nevoa' },
  rajada_de_fumaca: { marca: 'nevoa' },
  maos_espectrais_seladoras: { marca: 'nevoa' },
  usar_bola_fumaca: { marca: 'nevoa' },
  // Veneno
  casa_da_nuvem_de_veneno: { marca: 'veneno', queimaPlantas: true },
  // Relâmpago
  apocalypra_astrauza: { marca: 'carregado' },
  ceranos: { marca: 'carregado' },
  navio_da_fenix_do_trovao: { marca: 'carregado', quebra: true },
  salim_crescente: { marca: 'carregado' },
  // Pedra e gravidade
  arremesso_de_rocha: { marca: 'escombros' },
  triade_das_trevas: { marca: 'escombros' },
  chuva_de_pedras: { marca: 'escombros' },
  singularidade_da_gravidade: { quebra: true, limpa: true },
  archangel_destruction: { quebra: true, limpa: true },
  // Golpes que partem estruturas
  lanca_espiral_flamejante: { quebra: true },
  foice_da_morte: { quebra: true },
  refrao_de_reflexao_grande: { quebra: true },
  beast_magic_whale: { quebra: true },
  chuva_prateada: { quebra: true },
  luz_de_avior: { quebra: true },
  raio_do_castigo_divino: { quebra: true },
  estocada_do_touro: { quebra: true },
  presa_de_tornado: { quebra: true },
  corte_negro: { quebra: true, limpa: true },
  divisor_negro: { limpa: true },
  flechas_do_julgamento: { limpa: ['nevoa'] },
  // Atravessam paredes
  corte_dimensional: { atravessa: true },
  myriad_black: { atravessa: true },
  esferas_do_tempo: { atravessa: true },
};

const NUMEROS = {
  marcaTurnos: 3,      // quanto tempo uma marca de magia fica (turnos de quem lançou)
  verAte: 2,           // quem está no mato alto ou na névoa só é mirado de até tantas casas
  choque: 0.05,        // relâmpago na água: fração da vida máxima de quem está na água
  batida: 0.05,        // empurrado contra parede, pedra ou árvore
  beirada: 0.1,        // empurrado contra a beirada do abismo
  queda: 0.04,         // quem estava no alto e caiu
  alcanceNoAlto: 1,    // casas a mais de alcance para quem está no alto (golpes de longe)
};

// Magias que trocam o cenário (Mundo do Glamour, Unopening Red Room): enquanto valem, o terreno some
const CENARIOS_DE_MAGIA = ['mundo_do_glamour', 'unopening_red_room'];

const key = ({ col, row }) => `${col},${row}`;
const dentro = (battle, { col, row }) => col >= 0 && row >= 0 && col < battle.cols && row < battle.rows;

// Letra do mapa do cenário para a casa (col, row) de uma batalha de qualquer tamanho. A arte é cortada para caber no
// mapa (como no drawCover): a conta leva a casa para o ponto da imagem e dali para a grade 20×12 onde as letras estão.
const IMG = 1024 / 1536; // altura / largura das artes dos cenários
function letraEm(mapa, battle, col, row) {
  const visivel = aspecto => (aspecto < IMG ? { w: 1, h: aspecto / IMG } : { w: IMG / aspecto, h: 1 });
  const v = visivel(battle.rows / battle.cols), v0 = visivel(12 / 20);
  const x = 0.5 + ((col + 0.5) / battle.cols - 0.5) * v.w / v0.w;
  const y = 0.5 + ((row + 0.5) / battle.rows - 0.5) * v.h / v0.h;
  const c = Math.min(19, Math.max(0, Math.floor(x * 20))), r = Math.min(11, Math.max(0, Math.floor(y * 12)));
  return mapa[r][c];
}

function estado(battle) {
  if (battle.terreno) return battle.terreno;
  const st = { base: {}, marcas: {} };
  battle.terreno = st;
  const mapa = !battle.dungeon && MAPAS[idDoCanal(battle.channelId)];
  if (!mapa) return st;
  for (let col = 0; col < battle.cols; col++) {
    for (let row = 0; row < battle.rows; row++) {
      const letra = letraEm(mapa, battle, col, row);
      if (ESTRUTURAS[letra]) st.base[key({ col, row })] = letra;
    }
  }
  return st;
}

// O terreno vale agora? (não na masmorra, nem enquanto uma magia troca o cenário)
const ligado = battle => !!battle?.cols && !battle.players?.some(p => p.hp > 0 && CENARIOS_DE_MAGIA.some(id => fx.hasActive(p, id)));

const baseEm = (battle, pos) => (ligado(battle) ? ESTRUTURAS[estado(battle).base[key(pos)]] ?? null : null);
const marcaEm = (battle, pos) => {
  if (!ligado(battle)) return null;
  const m = estado(battle).marcas[key(pos)];
  return m ? { ...MARCAS[m.tipo], ...m } : null;
};

// Água congelada por uma marca de gelo vira chão de gelo (sem custo nem Encharcado)
const congelada = (battle, pos) => marcaEm(battle, pos)?.tipo === 'gelo';

// `quem` no alto anda por cima das estruturas em que dá para subir
const bloqueado = (battle, pos, quem = null) => cellsOf(pos).some(c => {
  const b = baseEm(battle, c);
  return !!b?.bloqueia && !(quem?.alto && b.subir);
});

// Movimentos que entrar na casa custa
function custo(battle, pos, quem = null) {
  if (pos.size > 1) return Math.max(...cellsOf(pos).map(c => custo(battle, c, quem)));
  if (quem?.alto && baseEm(battle, pos)?.subir) return 1;
  const b = baseEm(battle, pos), m = marcaEm(battle, pos);
  return Math.max(b && !(b.agua && congelada(battle, pos)) ? b.custo ?? 1 : 1, m?.custo ?? 1);
}

// Por que não dá para dar esse passo (ou null)
function motivoPasso(battle, player, dest) {
  if (dest.size > 1) return cellsOf(dest).map(c => motivoPasso(battle, player, c)).find(Boolean) ?? null;
  const b = baseEm(battle, dest);
  if (b?.queda) return 'Ali é um abismo: não dá para andar.';
  if (bloqueado(battle, dest, player)) return `Tem ${b.id === 'pedra' ? 'uma pedra' : 'uma construção'} no caminho. Para ficar em cima dela, use **Subir** (ação bônus) colado nela.`;
  const preco = custo(battle, dest, player);
  if (preco > battle.turn.movesLeft) return `Entrar em **${(marcaEm(battle, dest)?.custo ? marcaEm(battle, dest) : b).nome}** gasta ${preco} movimentos, e você só tem ${battle.turn.movesLeft}.`;
  return null;
}

// Dano do terreno: nunca derruba (sobra 1 de vida), como as armadilhas
function ferir(player, fracao) {
  const dano = Math.max(0, Math.min(player.hp - 1, Math.max(1, Math.round(player.maxHp * fracao))));
  player.hp -= dano;
  return dano;
}

// Efeitos da casa em quem está nela (ao entrar ou no começo do turno). O dano por turno acompanha o tamanho da vida.
function efeitosDaCasa(battle, player) {
  const lines = [];
  // Inimigo grande: vale a primeira casa dele que faz alguma coisa
  const casas = cellsOf(player.pos);
  const b = casas.filter(c => !(baseEm(battle, c)?.agua && congelada(battle, c))).map(c => baseEm(battle, c)).find(x => x?.efeito);
  const m = casas.map(c => marcaEm(battle, c)).find(x => x?.efeito || x?.dano);
  const fontes = [];
  if (b && !player.alto) fontes.push([b, b.efeito]);
  if (m?.efeito && !player.alto) fontes.push([m, m.efeito]);
  for (const [origem, e] of fontes) {
    const power = fx.getEffect(e.effect)?.dot ? Math.max(1, Math.round(player.maxHp * 0.01)) : undefined;
    const line = fx.applyEffect(player, e.effect, { ...e, power });
    if (line) lines.push(`${origem.emoji} ${origem.nome}: ${line}`);
  }
  if (m?.dano && !player.alto) lines.push(`${m.emoji} ${player.name} pisou no **${m.nome}** e sofreu **${ferir(player, m.dano)}** de dano.`);
  return lines;
}

// O jogador acabou de entrar em player.pos (andando, `dir`; ou empurrado). Retorna as linhas do log.
function aoEntrar(battle, player, dir = null) {
  if (!ligado(battle)) return [];
  const b = baseEm(battle, player.pos);
  const lines = [];
  if (player.alto && !b?.subir) { player.alto = false; lines.push(`🧗 ${player.name} desceu.`); }
  lines.push(...efeitosDaCasa(battle, player));
  // Gelo: escorrega mais uma casa na mesma direção, de graça, se a próxima estiver livre
  const liso = b?.escorrega || marcaEm(battle, player.pos)?.escorrega;
  if (liso && dir && !player.alto && !player.pos.size) { // inimigo grande é pesado: não escorrega
    const { dc, dr } = DIRECTIONS[dir];
    const next = { col: player.pos.col + dc, row: player.pos.row + dr };
    const { isOccupied } = require('./battle');
    if (dentro(battle, next) && !bloqueado(battle, next) && !isOccupied(battle, next, player)) {
      player.pos = next;
      lines.push(`⛸️ ${player.name} escorregou no gelo e foi parar uma casa adiante.`);
      lines.push(...efeitosDaCasa(battle, player));
    }
  }
  return lines;
}

// Começo do turno: quem está numa casa com efeito recebe de novo (a poça encharca, as chamas queimam...)
const inicioDoTurno = (battle, player) => (ligado(battle) && player.pos ? efeitosDaCasa(battle, player) : []);

// Fim do turno de `player`: as marcas dele (e as de quem já caiu) perdem um turno
function fimDoTurno(battle, player) {
  const st = estado(battle);
  for (const [k, m] of Object.entries(st.marcas)) {
    const dono = battle.players.find(p => p.id === m.dono);
    if (dono && dono !== player && dono.hp > 0) continue;
    if (--m.turns <= 0) delete st.marcas[k];
  }
  return [];
}

// Esquiva a mais pela cobertura da casa (árvore, móveis). Vale para getMods.
function modsDe(player) {
  const battle = require('./battle').battleOf(player);
  if (!battle || !player.pos) return {};
  const b = baseEm(battle, player.pos);
  return b?.cobertura ? { dodgeDelta: b.cobertura } : {};
}

// Texto curto da situação do jogador no terreno, para o painel
function statusDe(player) {
  const battle = require('./battle').battleOf(player);
  if (!battle || !player.pos || !ligado(battle)) return '';
  const b = baseEm(battle, player.pos), m = marcaEm(battle, player.pos);
  if (player.alto) return `🧗 No alto (${b?.nome ?? 'estrutura'}: +${NUMEROS.alcanceNoAlto} de alcance)`;
  if (b?.cobertura) return `${b.emoji} Coberto (${b.nome}: +${Math.round(b.cobertura * 100)}% de esquiva)`;
  if (b?.esconde || m?.esconde) return `${(m?.esconde ? m : b).emoji} Escondido (${(m?.esconde ? m : b).nome})`;
  return '';
}

// Alcance a mais para quem está no alto (só golpes que já são de longe)
const alcanceExtra = (player, alcance) => (player.alto && alcance > 1 ? NUMEROS.alcanceNoAlto : 0);

// `alvo` está escondido de `de`? (mato alto ou névoa, e longe)
function escondido(battle, alvo, de) {
  if (!alvo.pos || !de.pos || alvo.pos.size > 1) return false; // inimigo grande não cabe no esconderijo
  const b = baseEm(battle, alvo.pos), m = marcaEm(battle, alvo.pos);
  return !alvo.alto && !!(b?.esconde || m?.esconde) && distance(alvo.pos, de.pos) > NUMEROS.verAte;
}

// A linha de `a` até `b` passa livre? (paredes e pedras no meio seguram golpes em linha e cone)
function linhaLivre(battle, me, b, ability) {
  if (me.alto || MAGIAS[ability?.id]?.atravessa || !ligado(battle)) return true;
  const a = me.pos;
  const passos = Math.max(1, distance(a, b) * 4);
  for (let i = 1; i < passos; i++) {
    const t = i / passos;
    const c = { col: Math.round(a.col + (b.col - a.col) * t), row: Math.round(a.row + (b.row - a.row) * t) };
    if (samePos(c, a) || samePos(c, b)) continue;
    if (baseEm(battle, c)?.parede) return false;
  }
  return true;
}

// Empurrão: o que acontece se o próximo passo bate em algo. Retorna as linhas (o empurrão para ali) ou null.
function choque(battle, target, next) {
  if (next.size > 1) {
    const casa = cellsOf(next).find(c => { const b = baseEm(battle, c); return b?.queda || b?.parede; });
    return casa ? choque(battle, target, casa) : null;
  }
  const b = baseEm(battle, next);
  if (!b) return null;
  if (b.queda) return [`🕳️ ${target.name} quase caiu no abismo e se segurou na beirada: **${ferir(target, NUMEROS.beirada)}** de dano.`];
  if (b.parede && !target.alto) return [`💥 ${target.name} bateu em ${b.id === 'pedra' ? 'uma pedra' : 'uma construção'}: **${ferir(target, NUMEROS.batida)}** de dano.`];
  return null;
}

// Depois de um empurrão: quem estava no alto cai; a casa nova faz efeito (água, lava...)
function aposEmpurrao(battle, target) {
  if (!ligado(battle) || !target.pos) return [];
  const lines = [];
  if (target.alto) {
    target.alto = false;
    lines.push(`🧗 ${target.name} foi derrubado lá de cima: **${ferir(target, NUMEROS.queda)}** de dano.`);
  }
  if (bloqueado(battle, target.pos)) paraCasaLivre(battle, target); // caiu de um telhado ou pedra: vai para o chão ao lado
  lines.push(...efeitosDaCasa(battle, target));
  return lines;
}

// Ninguém fica em cima de algo que bloqueia sem estar no alto (posições postas direto pelo código: caçada, missões...)
function arrumar(battle) {
  if (!ligado(battle) || battle.phase !== 'combat') return;
  for (const p of battle.players.filter(q => q.hp > 0 && q.pos)) {
    if (p.alto && !baseEm(battle, p.pos)?.subir) p.alto = false;
    if (bloqueado(battle, p.pos, p)) paraCasaLivre(battle, p);
  }
}

// Leva `p` para a casa livre mais perto
function paraCasaLivre(battle, p) {
  const { isOccupied } = require('./battle');
  {
    let melhor = null;
    for (let col = 0; col < battle.cols; col++) {
      for (let row = 0; row < battle.rows; row++) {
        const c = p.size > 1 ? { col, row, size: p.size } : { col, row };
        if (cellsOf(c).some(x => !dentro(battle, x)) || bloqueado(battle, c) || isOccupied(battle, c, p)) continue;
        if (!melhor || distance(c, p.pos) < distance(melhor, p.pos)) melhor = c;
      }
    }
    if (melhor) p.pos = melhor;
  }
}

// Derruba a estrutura da casa. Quem estava em cima cai.
function derrubar(battle, pos, lines) {
  const st = estado(battle);
  const b = baseEm(battle, pos);
  if (!b) return;
  delete st.base[key(pos)];
  if (b.sobra) st.marcas[key(pos)] = { tipo: b.sobra, turns: Infinity, dono: null };
  for (const p of battle.players.filter(q => q.hp > 0 && q.alto && q.pos && samePos(q.pos, pos))) {
    p.alto = false; // a casa virou chão (ou escombros): ele fica nela
    lines.push(`🧗 ${p.name} caiu junto com a estrutura: **${ferir(p, NUMEROS.queda)}** de dano.`);
  }
}

// O que uma magia faz no chão das casas `cells` que pegou. Chamado depois que ela acontece. Retorna as linhas do log.
function aposMagia(battle, me, ability, cells) {
  if (!ligado(battle) || !cells?.length) return [];
  const st = estado(battle);
  const spec = MAGIAS[ability.id] ?? {};
  const el = ability.element;
  const lines = [];
  const resumo = new Map(); // texto -> casas
  const conta = texto => resumo.set(texto, (resumo.get(texto) ?? 0) + 1);
  const marcar = (pos, tipo, turns = NUMEROS.marcaTurnos) => { st.marcas[key(pos)] = { tipo, turns, dono: me.id }; };
  const queimadas = [];
  const queimar = pos => {
    const b = baseEm(battle, pos);
    if (b) { derrubar(battle, pos, lines); conta(`🔥 ${b.nome} pegou fogo`); }
    marcar(pos, 'chamas');
    queimadas.push(pos);
  };

  for (const pos of cells.filter(c => dentro(battle, c))) {
    const k = key(pos);
    let mexeu = false;
    const b = () => baseEm(battle, pos);
    const m = () => st.marcas[k]?.tipo;
    if (spec.limpa && m() && (spec.limpa === true || spec.limpa.includes(m()))) { delete st.marcas[k]; conta('🧹 Marcas no chão se desfizeram'); mexeu = true; }
    if (spec.quebra && b()?.quebra) { const nome = b().nome; derrubar(battle, pos, lines); conta(`💥 ${nome} foi ao chão`); mexeu = true; }
    if (spec.queimaPlantas) {
      if (['arvore', 'mato'].includes(b()?.id)) { const nome = b().nome; derrubar(battle, pos, lines); conta(`🥀 ${nome} apodreceu`); }
      if (m() === 'emaranhado') delete st.marcas[k];
    }
    if (spec.seca && ['poca', 'gelo'].includes(m())) { delete st.marcas[k]; conta('♨️ O calor secou o chão'); mexeu = true; }
    // O elemento da magia reage com o que já está ali
    if (el === 'fogo') {
      if (b()?.inflamavel || m() === 'emaranhado') { queimar(pos); mexeu = true; }
      else if (m() === 'poca') { marcar(pos, 'nevoa', 2); conta('💨 A água virou vapor'); mexeu = true; }
      else if (m() === 'gelo') { marcar(pos, 'poca'); conta('💧 O gelo derreteu'); mexeu = true; }
    }
    if (el === 'agua' && m() === 'chamas') { delete st.marcas[k]; conta('💨 A água apagou o fogo'); mexeu = true; }
    if (el === 'gelo' && (m() === 'poca' || (b()?.agua && !m()))) { marcar(pos, 'gelo'); conta('🧊 A água congelou'); mexeu = true; }
    if (el === 'vento' && ['nevoa', 'chamas'].includes(m())) { delete st.marcas[k]; conta('🌪️ O vento levou a névoa e as chamas'); mexeu = true; }
    // A marca da própria magia (não em cima de paredes, nem fogo em cima de água)
    const naAgua = b()?.agua || ['poca', 'gelo'].includes(m());
    if (spec.marca && !mexeu && !b()?.bloqueia && !(spec.marca === 'chamas' && naAgua)
      && (spec.chance === undefined || Math.random() < spec.chance)) {
      marcar(pos, spec.marca, spec.marca === 'escombros' ? Infinity : NUMEROS.marcaTurnos);
      conta(`${MARCAS[spec.marca].emoji} ${MARCAS[spec.marca].texto}`);
    }
  }
  // O fogo se espalha uma casa pelo mato alto em volta
  for (const pos of [...queimadas]) {
    for (const { dc, dr } of Object.values(DIRECTIONS)) {
      const viz = { col: pos.col + dc, row: pos.row + dr };
      if (dentro(battle, viz) && baseEm(battle, viz)?.id === 'mato') queimar(viz);
    }
  }
  for (const [texto, n] of resumo) lines.unshift(`${texto}${n > 1 ? ` (${n} casas)` : ''}.`);
  if (el === 'relampago') lines.push(...descarga(battle, me, cells));
  return lines;
}

// Relâmpago que toca a água: a descarga corre por toda a água ligada e acerta os inimigos que estiverem nela
function descarga(battle, me, cells) {
  const molhada = pos => dentro(battle, pos) && ((baseEm(battle, pos)?.agua && !congelada(battle, pos)) || marcaEm(battle, pos)?.tipo === 'poca');
  const vistos = new Set();
  const fila = cells.filter(molhada);
  fila.forEach(c => vistos.add(key(c)));
  while (fila.length) {
    const c = fila.shift();
    for (const { dc, dr } of Object.values(DIRECTIONS)) {
      const n = { col: c.col + dc, row: c.row + dr };
      if (!vistos.has(key(n)) && molhada(n)) { vistos.add(key(n)); fila.push(n); }
    }
  }
  if (!vistos.size) return [];
  const lines = [];
  for (const p of battle.players.filter(q => q.team !== me.team && q.hp > 0 && q.pos && !q.alto && cellsOf(q.pos).some(c => vistos.has(key(c))) && fx.canReach(me, q))) {
    const dano = ferir(p, NUMEROS.choque * fx.vulnerability(p, 'relampago'));
    lines.push(`⚡ A descarga correu pela água: ${p.name} sofreu **${dano}** de dano.`);
  }
  return lines;
}

// Ação bônus Subir: aparece para todos quando o mapa tem onde subir
const SUBIR = {
  id: 'subir', name: 'Subir', type: 'bonus', energyCost: 0, emoji: '🧗', noAnnounce: true,
  description: 'Sobe na árvore em que você está, ou num telhado ou pedra colado em você. Lá de cima, golpes de longe alcançam 1 casa a mais e paredes não seguram seus golpes; um empurrão derruba.',
  canUse(battle, me) {
    if (me.alto) return 'Você já está no alto. Para descer, é só andar para uma casa comum.';
    if (fx.getMods(me).noMove) return 'Você está preso e não consegue subir.';
    return lugarParaSubir(battle, me) ? null : 'Não há onde subir aqui: fique numa árvore ou colado numa construção ou pedra.';
  },
  use(battle, me) {
    const lugar = lugarParaSubir(battle, me);
    me.pos = lugar;
    me.alto = true;
    return `🧗 ${me.name} subiu em ${baseEm(battle, lugar).nome.toLowerCase()} e agora está no alto.`;
  },
};

// Onde `me` pode subir: a própria casa (árvore) ou uma estrutura colada e livre
function lugarParaSubir(battle, me) {
  if (!ligado(battle) || !me.pos) return null;
  if (baseEm(battle, me.pos)?.subir) return me.pos;
  const { isOccupied } = require('./battle');
  for (const { dc, dr } of Object.values(DIRECTIONS)) {
    const c = { col: me.pos.col + dc, row: me.pos.row + dr };
    if (dentro(battle, c) && baseEm(battle, c)?.subir && !isOccupied(battle, c, me)) return c;
  }
  return null;
}

// O mapa tem alguma estrutura em que dá para subir? (aí a ação Subir aparece no menu)
const temOndeSubir = battle => ligado(battle) && Object.values(estado(battle).base).some(l => ESTRUTURAS[l].subir);

module.exports = {
  ESTRUTURAS, MARCAS, MAGIAS, NUMEROS, SUBIR, estado, ligado, baseEm, marcaEm, bloqueado, custo, motivoPasso, aoEntrar,
  inicioDoTurno, fimDoTurno, modsDe, statusDe, alcanceExtra, escondido, linhaLivre, choque, aposEmpurrao, arrumar, aposMagia,
  temOndeSubir, letraEm,
};
