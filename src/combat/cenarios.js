// Cenários de luta: cada canal de RP tem o seu chão (assets/cenarios/<id>.jpg), usado quando a batalha acontece ali.
// Sem o arquivo, a batalha usa o chão padrão. A masmorra e as magias de cenário (Glamour, Red Room) valem mais que este.
// As descrições para gerar a arte ficam em ferramentas/gerar-cenarios.js.
const fs = require('fs');
const path = require('path');

// [id do cenário, id do canal]
const CANAIS = [
  // Reino do Trevo
  ['reino_castelo', '1579950721971781705'], ['reino_praca', '1579951655271796876'],
  ['reino_arena', '1579952293418369094'], ['reino_enfermaria', '1579952023808385125'], ['reino_biblioteca', '1579952100547502242'],
  ['reino_mercado_negro', '1579951768689709086'], ['reino_feira', '1579951702491136130'], ['reino_loja', '1579951915901390980'],
  ['reino_taverna', '1579951809039171794'], ['reino_ferreiro', '1579951845630017767'],
  // Mundo aberto
  ['aberto_floresta', '1579945453321986158'], ['aberto_riacho', '1579945496821239838'], ['aberto_campo', '1579945543575142502'],
  ['aberto_mina', '1579948722274574366'], ['aberto_montanha', '1579945585291559126'], ['aberto_vulcao', '1582132252601483374'],
  ['aberto_lago', '1579948623553372250'], ['aberto_penhasco', '1579948963166159060'], ['aberto_praia', '1579945611241717821'],
  ['aberto_deserto', '1579945718943056045'], ['aberto_caverna', '1579946257827373237'],
  // Vulcão Ultime
  ['vulcao_trilha', '1584781253171748904'], ['vulcao_cratera', '1584781332263866408'],
  ['vulcao_fonte', '1584781366862680174'], ['vulcao_caverna', '1584781396801617960'],
  // Zona da Rocha de Gravidade
  ['gravidade_nevoa', '1585028389268623421'], ['gravidade_rochas', '1585028423804391564'], ['gravidade_entrada', '1585028594906824856'],
  ['gravidade_tuneis', '1585028636002615469'], ['gravidade_esconderijo', '1585028663068594408'],
  // Reino de Spade
  ['spade_castelo', '1583247358307606728'], ['spade_trono', '1583247375219171429'], ['spade_ritual', '1583247392361291816'],
  ['spade_prisao', '1583247410732466236'], ['spade_cidade', '1583247429900312596'], ['spade_tolon', '1583247455154217132'],
  // Reino de Heart
  ['heart_palacio', '1583247006191587409'], ['heart_escadaria', '1583247156691599420'], ['heart_lago_elmora', '1583247198676590713'],
  ['heart_floresta', '1583247221145469030'], ['heart_undine', '1583247248802979943'],
  // Reino de Diamond
  ['diamond_castelo', '1583246620605026324'], ['diamond_trono', '1583246653308276866'], ['diamond_laboratorio', '1583246686409597040'],
  ['diamond_quartel', '1583246706613686372'], ['diamond_minas', '1583246732089753810'], ['diamond_terra_devastada', '1583246789698387988'],
  // Templo Subaquático
  ['templo_correntes', '1582120099161186517'], ['templo_principal', '1582120153091543162'], ['templo_leviata', '1582120234121302289'],
  ['templo_caverna', '1582120279373512725'], ['templo_cidade', '1582120667669729330'], ['templo_jardim_areia', '1582120702906073168'],
  ['templo_mangue', '1582120818282856448'], ['templo_lago', '1582120883537977344'],
  // Floresta das Bruxas
  ['bruxas_portao', '1582132900751741031'], ['bruxas_muralha', '1582132920817156266'], ['bruxas_entrada', '1582132936835338300'],
  ['bruxas_copas', '1582132954673582242'], ['bruxas_casas', '1582132969710166247'], ['bruxas_lojas', '1582132982448136433'],
  ['bruxas_pontes', '1582133003898069103'], ['bruxas_ceu', '1582133019274387642'], ['bruxas_palacio', '1582133062450548827'],
  ['bruxas_trono', '1582133079906975744'],
  // Vilarejos
  ['hage_igreja', '1582066125540167811'], ['hage_torre', '1582066160952942602'], ['hage_escola', '1582066179063939113'],
  ['hage_esqueleto', '1582066207874613338'], ['hage_plantacoes', '1582066238367080529'], ['hage_mercearia', '1582066273737773076'],
  ['raque_praia', '1582080173992575116'], ['raque_resort', '1582080199938543766'], ['raque_cais', '1582080223065800826'],
  ['raque_mercado_peixe', '1582080240321040525'],
  ['kiten_muralha', '1582080371099570276'], ['kiten_torres', '1582080384735379579'], ['kiten_portao', '1582080399671304223'],
  ['kiten_quartel', '1582080422698025000'], ['kiten_mercado', '1582080439399481488'],
  // Esquadrões: Touros Negros
  ['touros_sala', '1579937344180588736'], ['touros_refeitorio', '1579937713178808592'], ['touros_banho', '1579937807202521312'],
  ['touros_jaula', '1579937954959204444'], ['touros_quartos', '1579937998051475628'], ['touros_treino', '1579938088518557727'],
  ['touros_biblioteca', '1579938130264457416'],
  // Alvorecer Dourado
  ['alvorecer_salao', '1579938601482068061'], ['alvorecer_palacio', '1579938704682786896'], ['alvorecer_reunioes', '1579939032350068900'],
  ['alvorecer_refeitorio', '1579938763856150568'], ['alvorecer_biblioteca', '1579939088331710484'], ['alvorecer_quartos', '1579939130769547526'],
  ['alvorecer_treino', '1579939200877207603'],
  // Águias de Prata
  ['aguias_mansao', '1579940048076546068'], ['aguias_salao', '1579939987087032486'], ['aguias_jantar', '1579940214523297842'],
  ['aguias_jardim', '1579940249960841379'], ['aguias_quartos', '1579940281787359312'], ['aguias_treino', '1579940331577671721'],
  // Leões Carmesins
  ['leoes_palacio', '1579940497030381668'], ['leoes_chamas', '1579940519289684069'], ['leoes_refeitorio', '1579940661078003893'],
  ['leoes_quartos', '1579940830536536235'], ['leoes_treino', '1579940895963357324'],
  // Rosa Azul
  ['rosa_mansao', '1579941105732944042'], ['rosa_patio', '1579941210729087026'], ['rosa_fonte', '1579941247660064848'],
  ['rosa_palanque', '1579941294313050143'], ['rosa_quartos', '1579941349309030583'],
  // Louva-a-Deus Verdes
  ['louva_quartel', '1579941731250479104'], ['louva_arena', '1582084858623164537'], ['louva_taverna', '1579941781506760764'],
  ['louva_quartos', '1579941842999316480'], ['louva_mata', '1579941887693955288'],
  // Pavões Corais
  ['pavoes_palacio', '1579942271841734756'], ['pavoes_festas', '1579942350178877470'], ['pavoes_quartos', '1579942393531203756'],
  ['pavoes_treino', '1579942455552516178'],
  // Orcas Púrpuras
  ['orcas_quartos', '1579942891072131073'], ['orcas_praia', '1579942945711329300'], ['orcas_porto', '1579942705457528842'],
  ['orcas_fortaleza', '1579942774973669467'], ['orcas_refeitorio', '1579942813389553696'],
  // Cervo Ciano
  ['cervo_quartel', '1579943114599178401'], ['cervo_atelie', '1582085550108844052'], ['cervo_refeitorio', '1579943206089658460'],
  ['cervo_quartos', '1579943242865188995'], ['cervo_treino', '1579943297546199080'],
];

const DIR = path.join('assets', 'cenarios');
const porCanal = new Map(CANAIS.map(([id, canal]) => [canal, id]));

// O arquivo do cenário do canal (caminho relativo, como o `mapArt`), ou undefined se o canal não tem cenário pronto
function cenarioDoCanal(channelId) {
  const id = porCanal.get(String(channelId));
  const arquivo = id && path.join(DIR, `${id}.jpg`);
  return arquivo && fs.existsSync(path.join(__dirname, '..', '..', arquivo)) ? arquivo.replace(/\\/g, '/') : undefined;
}

// O id do cenário do canal (ex: 'aberto_floresta'), ou undefined. O terreno (terreno.js) usa para achar as estruturas.
const idDoCanal = channelId => porCanal.get(String(channelId));

module.exports = { CANAIS, DIR, cenarioDoCanal, idDoCanal };
