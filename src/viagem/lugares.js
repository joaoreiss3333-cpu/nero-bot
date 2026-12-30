// Os lugares do mapa para o /viajar. Cada um tem dois cargos no Discord: "Em X" (abre os canais do lugar) e "Caminho X"
// (abre só o canal do caminho, enquanto a pessoa viaja). As permissões dos canais saem daqui: ferramentas/permissoes-viagem.js.
//   pos: posição no mapa [x, y] (y cresce para o sul). A distância entre dois lugares dá o tempo (TEMPO, abaixo).
//   categoria: todos os canais dela são do lugar. canais: só esses (lugares que dividem a categoria Mundo Aberto).
//   entrada: canal onde a chegada é anunciada. cenario: começo do id em combat/cenarios.js (para saber de que lugar é um canal).
//   requer: chave de ACESSOS que a pessoa precisa ter para partir para lá.
const { CANAIS } = require('../combat/cenarios');

const LUGARES = {
  capital: { nome: 'Capital Clover', emoji: '🏰', pos: [0, 0], em: '1585056517152051370', caminhoCargo: '1585056592271773891', caminho: '1585053120633765978', categoria: '1579120696347459715', entrada: '1579951655271796876', cenario: 'reino' },
  floresta: { nome: 'Floresta', emoji: '🌲', pos: [-1, 1], em: '1585056620352643092', caminhoCargo: '1585056657598185562', caminho: '1585053746067669053', canais: ['1579945453321986158'], cenario: 'aberto_floresta' },
  riacho: { nome: 'Riacho', emoji: '🏞️', pos: [-1.5, 0], em: '1585056652904632481', caminhoCargo: '1585056714183672000', caminho: '1585053799679000698', canais: ['1579945496821239838'], cenario: 'aberto_riacho' },
  campo: { nome: 'Campo', emoji: '🌾', pos: [1, 1], em: '1585056748501336165', caminhoCargo: '1585056790016692324', caminho: '1585053835615797369', canais: ['1579945543575142502'], cenario: 'aberto_campo' },
  mina: { nome: 'Mina', emoji: '⛏️', pos: [1.5, -1.5], em: '1585056813769035879', caminhoCargo: '1585056835847721155', caminho: '1585053904314302514', canais: ['1579948722274574366'], cenario: 'aberto_mina' },
  montanha: { nome: 'Montanha', emoji: '⛰️', pos: [0.5, -2], em: '1585056853736292433', caminhoCargo: '1585056883939745943', caminho: '1585053969019838574', canais: ['1579945585291559126'], cenario: 'aberto_montanha' },
  lago: { nome: 'Lago', emoji: '💧', pos: [-1.5, -1], em: '1585056906790043759', caminhoCargo: '1585056928994955399', caminho: '1585054014012391677', canais: ['1579948623553372250'], cenario: 'aberto_lago' },
  penhasco: { nome: 'Penhasco', emoji: '🧗', pos: [-2, -2], em: '1585056959910907986', caminhoCargo: '1585056983223115776', caminho: '1585054062229987329', canais: ['1579948963166159060'], cenario: 'aberto_penhasco' },
  praia: { nome: 'Praia', emoji: '🏖️', pos: [-1.5, 3], em: '1585057009882112050', caminhoCargo: '1585057041859485786', caminho: '1585054101463375902', canais: ['1579945611241717821'], cenario: 'aberto_praia' },
  deserto: { nome: 'Deserto', emoji: '🌵', pos: [3, 1], em: '1585057066412810401', caminhoCargo: '1585057090320470116', caminho: '1585054154869575821', canais: ['1579945718943056045'], cenario: 'aberto_deserto' },
  caverna: { nome: 'Caverna', emoji: '🦇', pos: [1.5, -2.5], em: '1585057112982163646', caminhoCargo: '1585057132439412876', caminho: '1585054223941247148', canais: ['1579946257827373237'], cenario: 'aberto_caverna' },
  spade: { nome: 'Reino Spade', emoji: '⚔️', pos: [0, -5], em: '1585057155776647208', caminhoCargo: '1585057177192636416', caminho: '1585054300537622619', categoria: '1583247310345732167', entrada: '1583247429900312596', cenario: 'spade', requer: 'zona_mana' },
  heart: { nome: 'Reino Heart', emoji: '💖', pos: [3, 4.5], em: '1585057200894779433', caminhoCargo: '1585057224663765062', caminho: '1585054342912807153', categoria: '1583246959714508940', entrada: '1583247156691599420', cenario: 'heart', requer: 'passaporte_heart' },
  diamond: { nome: 'Reino Diamond', emoji: '💎', pos: [5, -0.5], em: '1585057244872187934', caminhoCargo: '1585057263901737101', caminho: '1585054398713823475', categoria: '1583246537926901921', entrada: '1583246789698387988', cenario: 'diamond', requer: 'pele_mana' },
  gravidade: { nome: 'Rochas de Gravidade', emoji: '🗿', pos: [-1.5, -4], em: '1585057291625828423', caminhoCargo: '1585057354020298884', caminho: '1585054708870025441', categoria: '1585028107922833558', entrada: '1585028389268623421', cenario: 'gravidade' },
  vulcao: { nome: 'Vulcão Ultime', emoji: '🌋', pos: [-3.5, -3], em: '1585057371896418396', caminhoCargo: '1585057392197112050', caminho: '1585054744261435452', categoria: '1584781087182295171', entrada: '1584781253171748904', cenario: 'vulcao' },
  templo: { nome: 'Templo Subaquático', emoji: '🌊', pos: [-0.5, 4.5], em: '1585057411121815562', caminhoCargo: '1585057432290336879', caminho: '1585054783474237550', categoria: '1582119972539338822', entrada: '1582120099161186517', cenario: 'templo' },
  bruxas: { nome: 'Floresta das Bruxas', emoji: '🌳', pos: [2.5, 2.5], em: '1585057449663275048', caminhoCargo: '1585057467245797562', caminho: '1585054815468388503', categoria: '1582132845680394310', entrada: '1582132900751741031', cenario: 'bruxas' },
  hage: { nome: 'Vilarejo de Hage', emoji: '⛪', pos: [-3, 1.5], em: '1585057488104071208', caminhoCargo: '1585057507464839168', caminho: '1585054882560479494', categoria: '1582066055738564768', entrada: '1582066125540167811', cenario: 'hage' },
  raque: { nome: 'Vilarejo de Raque', emoji: '🏝️', pos: [-0.5, 3.5], em: '1585057534207590432', caminhoCargo: '1585057553719496714', caminho: '1585054913291882807', categoria: '1582080124919218226', entrada: '1582080173992575116', cenario: 'raque' },
  kiten: { nome: 'Vilarejo de Kiten', emoji: '🧱', pos: [3, -0.5], em: '1585057577153204264', caminhoCargo: '1585057597319422043', caminho: '1585054943105261619', categoria: '1582080322806222878', entrada: '1582080399671304223', cenario: 'kiten' },
};
for (const [id, l] of Object.entries(LUGARES)) Object.assign(l, { id, entrada: l.entrada ?? l.canais[0] });

const INICIAL = 'capital'; // onde começa quem ainda não viajou

// Tempo A PÉ em segundos: base + distância × porCasa, entre min e max, arredondado de `passo` em `passo`.
// Os outros jeitos de viajar multiplicam esse tempo (VASSOURA e MAGIAS), e nenhuma viagem dura menos que `minimo`.
const TEMPO = { base: 40, porCasa: 32, min: 60, max: 300, passo: 10, minimo: 20 };

// O que cada reino pede. Fica em `profile.acessos` (lista). Passaporte, Pele de Mana e Zona de Mana ainda não têm sistema:
// quando tiverem, é só chamar viagem.darAcesso(profile, id). Até lá a staff libera com /viajaradm acesso.
const ACESSOS = {
  passaporte_heart: { nome: 'Passaporte do Reino Heart', falta: 'É preciso ter o **Passaporte do Reino Heart**.' },
  pele_mana: { nome: 'Pele de Mana', falta: 'É preciso dominar a **Pele de Mana**.' },
  zona_mana: { nome: 'Zona de Mana', falta: 'É preciso dominar a **Zona de Mana**.' },
};

const VASSOURA = { item: 'vassoura_magica', nome: 'Vassoura Mágica', emoji: '🧹', tempo: 0.65, texto: 'montou na **Vassoura Mágica**' };
// Magias de transporte: `tempo` é a fração do tempo a pé. Só entram aqui as que levam alguém de um lugar a outro na descrição.
const MAGIAS = {
  nuvem_de_petala: { emoji: '🌸', tempo: 0.55 },
  berco_do_dragao_do_mar: { emoji: '🫧', tempo: 0.5 },
  salamandra_estagio_medio: { emoji: '🐉', nome: 'Voar na Salamandra', tempo: 0.45 },
  carruagem_de_aco: { emoji: '🐎', tempo: 0.45 },
  bolha_onirica_do_viajante: { emoji: '🫧', tempo: 0.4 },
  arca_do_vento_celestial: { emoji: '⛵', tempo: 0.4 },
  locomotiva_do_vigario: { emoji: '🚂', tempo: 0.4 },
  fallen_angel_gate: { emoji: '🌀', tempo: 0.3 },
};

const getLugar = id => LUGARES[id] ?? null;

// De que lugar do mapa é um canal (null: fora do mapa, como as bases dos esquadrões)
function lugarDoCanal(canalId) {
  const direto = Object.values(LUGARES).find(l => l.canais?.includes(String(canalId)));
  if (direto) return direto;
  const cenario = CANAIS.find(([, c]) => c === String(canalId))?.[0];
  return (cenario && Object.values(LUGARES).find(l => cenario.startsWith(`${l.cenario}_`))) ?? null;
}

// Menção de canal com o nome do lugar: quem está longe não enxerga o canal, e a menção sozinha não diria nada
function ondeFica(canalId) {
  const l = lugarDoCanal(canalId);
  return l ? `<#${canalId}> (${l.nome})` : `<#${canalId}>`;
}

// Segundos de viagem de um lugar a outro, com o multiplicador do jeito de viajar
function segundos(de, para, mult = 1) {
  const [a, b] = [LUGARES[de].pos, LUGARES[para].pos];
  const arred = s => Math.round(s / TEMPO.passo) * TEMPO.passo;
  const aPe = Math.min(TEMPO.max, Math.max(TEMPO.min, arred(TEMPO.base + Math.hypot(a[0] - b[0], a[1] - b[1]) * TEMPO.porCasa)));
  return Math.max(TEMPO.minimo, arred(aPe * mult));
}

function textoTempo(s) {
  const m = Math.floor(s / 60), r = s % 60;
  return [m && `${m} min`, r && `${r} s`].filter(Boolean).join(' ');
}

module.exports = { LUGARES, INICIAL, TEMPO, ACESSOS, VASSOURA, MAGIAS, getLugar, lugarDoCanal, ondeFica, segundos, textoTempo };
