// Mira dos ataques: o formato de cada golpe, quais casas ele pega e quem está nelas.
// Formatos: 'single' (uma casa), 'line' (reta a partir de quem usa), 'cone' (abre a partir de quem usa),
// 'burst' (explosão em volta da casa mirada) e 'around' (em volta de quem usa, sem mirar).
const { enemiesOf, enemySummons, footprint, needsTarget } = require('./battle');
const { getMods } = require('./effects');
const { distance, cellsOf } = require('./grid');
const terreno = require('./terreno');

// Escolhidos pela descrição e pelo GIF de cada magia. Quem não está aqui: respingo (`splash`) e área no alvo viram
// 'burst', área em volta vira 'around' e o resto pega uma casa só.
const LINE = [
  'lamina_negra', 'corte_da_escuridao', 'corte_dimensional', 'rugido_da_quimera', 'foice_da_morte', 'foice_giratoria_da_morte',
  'lanca_de_fios_escarlate', 'raio_do_castigo_divino', 'luz_de_avior', 'lanca_real_prateada', 'lanca_espiral_impetuosa',
  'lanca_espiral_flamejante', 'ceranos', 'apocalypra_astrauza', 'navio_da_fenix_do_trovao', 'ponte_de_sincelo', 'agulha_de_gelo',
  'quartile_hasta', 'raio_refletido', 'raio_de_reflexao_grande', 'projetil_de_agua_benta', 'lanca_de_agua',
  'foice_da_lua_crescente', 'presa_de_tornado', 'corte_negro', 'estocada_do_touro',
];
const CONE = [
  'esferas_do_tempo', 'corte_selvagem', 'corte_da_insanidade', 'chicote_de_luz_do_julgamento', 'bala_de_prata', 'rajada_de_fumaca',
  'casa_da_nuvem_de_veneno', 'chamas_espirais', 'chamas_espiral_profundas', 'danca_das_belas_laminas',
  'projeteis_de_agua_condensada', 'lindworm_de_quatro_cabecas', 'quartile_flagellum', 'divisor_negro',
];

function shapeOf(ability) {
  if (ability.area) return { kind: ability.area.atTarget ? 'burst' : 'around', radius: ability.area.radius };
  if (ability.bomb) return { kind: 'burst', radius: ability.bomb.radius }; // Rajada Explosiva: a área que vai explodir
  if (LINE.includes(ability.id)) return { kind: 'line' };
  if (CONE.includes(ability.id)) return { kind: 'cone' };
  if (ability.splash) return { kind: 'burst', radius: ability.splash.radius };
  return { kind: 'single' };
}

// Golpe em área (cone, explosão ou em volta): a Esquiva comum não escapa dele. Linha e um alvo só, escapa.
const isWide = ability => ['cone', 'burst', 'around'].includes(shapeOf(ability).kind);

const SHAPE_NAMES = { single: 'um alvo', line: 'em linha', cone: 'em cone', burst: 'em explosão', around: 'em volta de você' };

// Golpes que agem no inimigo são mirados; o resto (curas, buffs) é usado direto
// Armadilhas de cinzas (`trap`) também usam a mira, para escolher a casa onde ficam escondidas
const needsAim = ability => !!ability.trap || ((ability.type === 'attack' || !!ability.usesAttack) && (needsTarget(ability) || !!ability.area));

// Até onde a mira vai (a Escuridão encurta a visão)
// (no alto de uma árvore, telhado ou pedra, golpes de longe alcançam mais: terreno.js)
const reachOf = (me, ability) => {
  const base = ability.range ?? ability.targetRange ?? 1;
  return Math.min(base + terreno.alcanceExtra(me, base), getMods(me).visionCap);
};

const key = c => `${c.col},${c.row}`;
const inBounds = (battle, c) => c.col >= 0 && c.col < battle.cols && c.row >= 0 && c.row < battle.rows;

const allCells = battle => Array.from({ length: battle.cols * battle.rows }, (_, i) => ({ col: i % battle.cols, row: Math.floor(i / battle.cols) }));

// As casas que o golpe pega, mirando em `cursor`
function cellsFor(battle, me, ability, cursor) {
  const shape = shapeOf(ability);
  if (shape.kind === 'single') return [cursor];
  if (shape.kind === 'burst') return allCells(battle).filter(c => distance(c, cursor) <= shape.radius);
  if (shape.kind === 'around') return allCells(battle).filter(c => distance(c, me.pos) <= shape.radius && distance(c, me.pos) > 0);
  // Linha e cone saem de quem usa na direção da mira e vão até o alcance do golpe
  const length = reachOf(me, ability);
  const dx = cursor.col - me.pos.col, dy = cursor.row - me.pos.row;
  const size = Math.hypot(dx, dy) || 1;
  return allCells(battle).filter(c => {
    const d = distance(c, me.pos);
    if (!d || d > length) return false;
    const x = c.col - me.pos.col, y = c.row - me.pos.row;
    const ahead = (x * dx + y * dy) / size;
    if (ahead <= 0) return false;
    if (shape.kind === 'line' ? Math.abs(x * dy - y * dx) / size >= 0.55 : ahead / Math.hypot(x, y) < 0.7) return false; // cone: até uns 45° para cada lado
    return terreno.linhaLivre(battle, me, c, ability); // paredes e pedras seguram o golpe
  });
}

// Quem está nas casas: inimigos e invocações inimigas (uma invocação grande vale se qualquer casa dela for pega).
// Quem está escondido no mato alto ou na névoa, longe, não é pego (terreno.js).
function hitsIn(battle, me, cells) {
  const set = new Set(cells.map(key));
  return {
    foes: enemiesOf(battle, me).filter(e => cellsOf(e.pos).some(c => set.has(key(c))) && !terreno.escondido(battle, e, me)),
    summons: enemySummons(battle, me).filter(s => footprint(s).some(c => set.has(key(c)))),
  };
}

// Dá para confirmar o golpe com essa mira?
function canConfirm(battle, me, ability, cursor, hits) {
  if (ability.trap) return !require('./armadilhas').motivoPlantar(battle, me, cursor); // casa vazia, sem outra armadilha
  if (ability.type === 'attack') return hits.foes.length + hits.summons.length > 0;
  if (ability.area) return hits.foes.length > 0 || (!!ability.damage && hits.summons.length > 0);
  return hits.foes.some(e => distance(e.pos, cursor) === 0); // as outras magias agem em quem está na casa mirada
}

// Mira inicial: no inimigo mais perto, ou o mais perto dele que o alcance permitir
function startCursor(battle, me, ability) {
  const reach = reachOf(me, ability);
  const targets = [...enemiesOf(battle, me).flatMap(e => cellsOf(e.pos)), ...enemySummons(battle, me).flatMap(footprint)]
    .sort((a, b) => distance(a, me.pos) - distance(b, me.pos));
  const goal = targets[0] ?? { col: me.pos.col + 1, row: me.pos.row };
  const options = allCells(battle).filter(c => { const d = distance(c, me.pos); return d >= 1 && d <= reach; });
  options.sort((a, b) => distance(a, goal) - distance(b, goal) || distance(b, me.pos) - distance(a, me.pos));
  return options[0] ?? { ...me.pos };
}

const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

// A casa para onde a seta leva a mira, ou null. A mira pula por cima de quem usa.
function moveCursor(battle, me, ability, cursor, dir) {
  const [dc, dr] = STEPS[dir];
  let next = { col: cursor.col + dc, row: cursor.row + dr };
  if (next.col === me.pos.col && next.row === me.pos.row) next = { col: next.col + dc, row: next.row + dr };
  return inBounds(battle, next) && distance(next, me.pos) <= reachOf(me, ability) ? next : null;
}

module.exports = { shapeOf, isWide, SHAPE_NAMES, needsAim, reachOf, cellsFor, hitsIn, canConfirm, startCursor, moveCursor };
