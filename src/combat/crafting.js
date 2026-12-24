// Coleta de recursos e fabricação de itens. Os itens em si ficam em items.js; os números, em config.js.
const C = require('./config');
const { effectiveAttrs } = require('./lineages');
const { RARITIES, getItem, addItem, hasItem } = require('./items');

// Locais de coleta do mundo aberto: qualquer jogador pode ir em qualquer um, sem exigência de nível.
// Cada local tem uma tabela de recursos sorteados: { item, weight (peso no sorteio), min, max (quantidade) }.
// Aqui saem sobretudo itens básicos; os raros entram com peso mínimo (~1%) só para dar a chance de uma surpresa.
// A maioria dos itens raros (Mithril, Essência Estelar...) é exclusiva de dungeons e missões.
// `channel`: o canal do servidor onde o local funciona (config.CHANNELS); fora dele o comando avisa para onde ir.
// `kind`: 'coleta' (/coletar, o padrão), 'caca' (/cacar) ou 'pesca' (/pescar). Uma linha da tabela sem `item` é a vez em que não deu nada.
const LOCATIONS = {
  floresta: {
    name: 'Floresta', emoji: '🌲', channel: C.CHANNELS.floresta,
    loot: [
      { item: 'madeira', weight: 36, min: 2, max: 4 },
      { item: 'folha', weight: 30, min: 2, max: 5 },
      { item: 'cogumelo', weight: 14, min: 1, max: 2 },
      { item: 'maca', weight: 12, min: 1, max: 3 },
      { item: 'poeira_mana', weight: 7, min: 1, max: 2 },
      { item: 'seiva_dourada', weight: 1, min: 1, max: 1 },
    ],
  },
  riacho: {
    name: 'Riacho', emoji: '🏞️', channel: C.CHANNELS.riacho,
    loot: [
      { item: 'argila', weight: 45, min: 2, max: 4 },
      { item: 'pedra', weight: 30, min: 1, max: 3 },
      { item: 'fibra', weight: 24, min: 1, max: 3 },
      { item: 'perola_rio', weight: 1, min: 1, max: 1 },
    ],
  },
  campo: {
    name: 'Campo', emoji: '🌾', channel: C.CHANNELS.campo,
    loot: [
      { item: 'fibra', weight: 36, min: 2, max: 4 },
      { item: 'erva_medicinal', weight: 27, min: 1, max: 3 },
      { item: 'trigo', weight: 27, min: 2, max: 5 },
      { item: 'mel_silvestre', weight: 10, min: 1, max: 1 },
    ],
  },
  plantacoes: {
    name: 'Plantações', emoji: '🍠', channel: C.CHANNELS.plantacoes,
    loot: [
      { item: 'batata', weight: 100, min: 2, max: 5 },
    ],
  },
  montanha: {
    name: 'Montanha', emoji: '⛰️', channel: C.CHANNELS.montanha,
    loot: [
      { item: 'pedra', weight: 44, min: 2, max: 4 },
      { item: 'carvao', weight: 27, min: 1, max: 3 },
      { item: 'sal', weight: 5, min: 1, max: 2 },
      { item: 'minerio_ferro', weight: 17, min: 1, max: 2 },
      { item: 'poeira_mana', weight: 6, min: 1, max: 2 },
      { item: 'cristal_arcano', weight: 1, min: 1, max: 1 },
    ],
  },
  cacada: {
    name: 'Caça ao Javali', emoji: '🐗', channel: C.CHANNELS.floresta, kind: 'caca', empty: 'O javali ouviu você chegar e fugiu mata adentro.',
    loot: [
      { item: 'carne_javali', weight: 60, min: 1, max: 3 },
      { item: 'couro_javali', weight: 22, min: 1, max: 1 },
      { item: 'presa_javali', weight: 3, min: 1, max: 1 },
      { weight: 15 },
    ],
  },
  pesca: {
    name: 'Pesca no Riacho', emoji: '🎣', channel: C.CHANNELS.riacho, kind: 'pesca', empty: 'Os peixes não morderam a isca desta vez.',
    loot: [
      { item: 'peixe', weight: 72, min: 1, max: 3 },
      { item: 'truta', weight: 14, min: 1, max: 1 },
      { weight: 14 },
    ],
  },
  pesca_lago: {
    name: 'Pesca no Lago', emoji: '🎣', channel: C.CHANNELS.lago, kind: 'pesca', empty: 'As águas do lago ficaram paradas: nada mordeu.',
    loot: [
      { item: 'peixe', weight: 62, min: 1, max: 3 },
      { item: 'truta', weight: 26, min: 1, max: 2 },
      { weight: 12 },
    ],
  },
};

// Locais de uma atividade
const locationsOf = kind => Object.entries(LOCATIONS).filter(([, l]) => (l.kind ?? 'coleta') === kind);
// O local de uma atividade que funciona neste canal (ou undefined)
const locationAt = (kind, channelId) => locationsOf(kind).find(([, l]) => l.channel === channelId);

// Receitas, pelo id do item que sai: { ingredients: { idDoItem: quantidade }, qty (quantos saem; padrão 1), minInt (opcional) }.
// A Inteligência mínima vem da raridade do item (CRAFT_MIN_INT), a não ser que a receita diga `minInt`.
// Item raro pede ingredientes raros: é só montar a receita com materiais de raridade parecida.
const RECIPES = {
  farinha: { ingredients: { trigo: 2 } },
  pao: { qty: 2, ingredients: { farinha: 2, madeira: 1 } },
  peixe_assado: { ingredients: { peixe: 1, madeira: 1 } },
  batata_assada: { ingredients: { batata: 1, madeira: 1 } },
  carne_assada: { ingredients: { carne_javali: 1, carvao: 1 } },
  ensopado_javali: { ingredients: { carne_javali: 1, erva_medicinal: 1, cogumelo: 1, sal: 1, madeira: 1 } },
  suco_maca: { ingredients: { maca: 3 } },
  sopa_cogumelo: { ingredients: { cogumelo: 3, erva_medicinal: 1, madeira: 1 } },
  espetinho: { ingredients: { carne_javali: 1, cogumelo: 2, madeira: 1 } },
  torta_maca: { ingredients: { maca: 3, farinha: 1, mel_silvestre: 1 } },
  truta_ervas: { ingredients: { truta: 1, erva_medicinal: 2, carvao: 1 } },
  bolo_mel: { ingredients: { farinha: 2, mel_silvestre: 2, madeira: 1 } },
  banquete: { minInt: 3, ingredients: { carne_assada: 1, truta_ervas: 1, torta_maca: 1, pao: 2 } },
  // Materiais trabalhados (o primeiro degrau acima da coleta)
  tabua: { qty: 2, ingredients: { madeira: 2 } },
  corda: { ingredients: { fibra: 3 } },
  barra_ferro: { ingredients: { minerio_ferro: 2, carvao: 1 } },
  couro_curtido: { ingredients: { couro_javali: 1, erva_medicinal: 2 } },
  tecido: { ingredients: { fibra: 4 } },
  frasco: { qty: 2, ingredients: { argila: 2, carvao: 1 } },
  // Componentes (usam materiais de masmorra)
  cristal_lapidado: { ingredients: { cristal_arcano: 3, poeira_mana: 4 } },
  nucleo_arcano: { ingredients: { cristal_lapidado: 2, coracao_colosso: 1, tinta_sombria: 1 } },
  liga_mithril: { ingredients: { mithril: 3, barra_ferro: 2 } },
  // Linha da magia: cada item vira ingrediente do próximo
  varinha: { ingredients: { tabua: 2, poeira_mana: 4 } },
  broche_magico: { ingredients: { cristal_lapidado: 1, barra_ferro: 2 } },
  varinha_broche: { ingredients: { varinha: 1, broche_magico: 1 } },
  cajado_magico: { ingredients: { varinha_broche: 1, tabua: 4, cristal_lapidado: 1, osso_antigo: 3 } },
  cajado_arcano: { ingredients: { cajado_magico: 1, nucleo_arcano: 1, seda_aranha: 1 } },
  cajado_celestial: { ingredients: { cajado_arcano: 1, coracao_geodo: 2, brasa_eterna: 2, perola_abissal: 2, raiz_ancestral: 2, liga_mithril: 2, essencia_estelar: 1 } },
  // Armas e acessórios
  pedras_de_mago: { ingredients: { cristal_lapidado: 1, poeira_mana: 8, pedra: 4 } },
  colar_reforco_magico: { ingredients: { cristal_lapidado: 2, perola_rio: 2, corda: 2, poeira_mana: 5 } },
  aneis_aumento_magia: { ingredients: { cristal_lapidado: 2, barra_ferro: 3, seiva_dourada: 1, poeira_mana: 4 } },
  katana: { ingredients: { barra_ferro: 5, tabua: 2, couro_curtido: 2, osso_antigo: 3 } },
  faca_paralisadora: { ingredients: { barra_ferro: 3, couro_curtido: 1, cogumelo: 6, seiva_dourada: 1, osso_antigo: 2 } },
  bracelete_mana: { ingredients: { couro_curtido: 1, barra_ferro: 1, poeira_mana: 5 } },
  amuleto_vida: { ingredients: { cristal_lapidado: 1, osso_antigo: 3, corda: 2 } },
  capa_seda: { ingredients: { seda_aranha: 2, tecido: 6, cristal_lapidado: 2 } },
  cabine_eilia: { ingredients: { cristal_lapidado: 2, coracao_colosso: 1, seda_aranha: 1, esporo_luminoso: 8, barra_ferro: 6, tabua: 8 } },
  sifao_magico: { ingredients: { nucleo_arcano: 1, perola_rio: 3, barra_ferro: 4, frasco: 2, lasca_prismatica: 6 } },
  urna_sugadora: { ingredients: { cristal_lapidado: 2, tinta_sombria: 2, osso_antigo: 4, cera_funebre: 6, argila: 10, presa_javali: 1 } },
  // Lendário: pede a Propriedade +α pronta e um Núcleo Arcano
  escorpiao_magico: { ingredients: { propriedades_especiais: 1, nucleo_arcano: 1, presa_javali: 2, brasa_eterna: 1 } },
  // Equipamentos das masmorras: o material principal é da masmorra do tema, e quase todos pedem algo de outra. É isso que faz
  // valer a pena voltar às masmorras de nível baixo: os materiais exclusivos delas não caem em nenhum outro lugar.
  espada_antiga: { ingredients: { osso_antigo: 8, barra_ferro: 4, couro_curtido: 1 } },
  bracelete_prismatico: { ingredients: { coracao_geodo: 1, lasca_prismatica: 8, barra_ferro: 2 } },
  manto_sombras: { ingredients: { tinta_sombria: 2, osso_antigo: 8, cera_funebre: 6, tecido: 4 } },
  varinha_prismatica: { ingredients: { varinha_broche: 1, coracao_geodo: 3, lasca_prismatica: 12, seda_aranha: 1 } },
  lamina_obsidiana: { ingredients: { espada_antiga: 1, brasa_eterna: 3, obsidiana_viva: 12, lasca_prismatica: 6 } },
  anel_brasa: { ingredients: { brasa_eterna: 3, obsidiana_viva: 8, coracao_geodo: 2, cristal_lapidado: 1 } },
  cajado_vulcanico: { ingredients: { cajado_magico: 1, brasa_eterna: 3, obsidiana_viva: 12, tinta_sombria: 1 } },
  foice_coveiro: { ingredients: { perola_abissal: 3, cera_funebre: 12, osso_antigo: 8, barra_ferro: 4 } },
  colar_rei_afogado: { ingredients: { perola_abissal: 3, cera_funebre: 8, coracao_geodo: 2, corda: 2 } },
  cetro_bibliotecario: { ingredients: { cajado_magico: 1, perola_abissal: 3, cera_funebre: 12, obsidiana_viva: 4 } },
  cajado_raizes: { ingredients: { cajado_magico: 1, raiz_ancestral: 3, esporo_luminoso: 12, lasca_prismatica: 6 } },
  coroa_esporos: { ingredients: { raiz_ancestral: 3, esporo_luminoso: 8, seda_aranha: 2, seiva_dourada: 1 } },
  // Lendários: um pouco de cada uma das cinco masmorras
  lamina_juramento: { ingredients: { lamina_obsidiana: 1, coracao_colosso: 1, coracao_geodo: 2, perola_abissal: 2, raiz_ancestral: 2, liga_mithril: 2, essencia_estelar: 1 } },
  manto_guardiao: { ingredients: { capa_seda: 1, coracao_colosso: 1, coracao_geodo: 2, brasa_eterna: 1, perola_abissal: 1, raiz_ancestral: 2, liga_mithril: 1, essencia_estelar: 1 } },
  orbe_vida: { ingredients: { coroa_esporos: 1, seda_aranha: 1, coracao_geodo: 2, brasa_eterna: 1, perola_abissal: 2, raiz_ancestral: 1, nucleo_arcano: 1, essencia_estelar: 1 } },
  rosario_maldicoes: { ingredients: { colar_rei_afogado: 1, tinta_sombria: 1, brasa_eterna: 2, coracao_geodo: 1, raiz_ancestral: 2, nucleo_arcano: 1, essencia_estelar: 1 } },
  // Caixas de Roupas (boxes.js): o jeito de graça de conseguir roupas. Do rank B para cima pedem material de masmorra. A Inteligência pedida é baixa de propósito.
  caixa_d: { minInt: 0, ingredients: { tabua: 4, tecido: 2, corda: 2 } },
  caixa_c: { minInt: 0, ingredients: { tabua: 6, tecido: 4, couro_curtido: 2, barra_ferro: 2, poeira_mana: 4 } },
  caixa_roupas: { minInt: 3, ingredients: { tecido: 6, couro_curtido: 3, barra_ferro: 4, osso_antigo: 4, lasca_prismatica: 4 } },
  caixa_a: { minInt: 5, ingredients: { tecido: 8, couro_curtido: 4, osso_antigo: 4, lasca_prismatica: 4, obsidiana_viva: 4, seda_aranha: 1, seiva_dourada: 1 } },
  caixa_s: { minInt: 10, ingredients: { nucleo_arcano: 1, seda_aranha: 1, coracao_geodo: 1, brasa_eterna: 1, perola_abissal: 1, raiz_ancestral: 1 } },
  // Consumíveis
  bola_fumaca: { ingredients: { carvao: 2, folha: 3 } },
  antidoto: { ingredients: { frasco: 1, erva_medicinal: 2, cogumelo: 2 } },
  pocao_vida: { ingredients: { frasco: 1, erva_medicinal: 3, mel_silvestre: 1 } },
  pocao_mana: { ingredients: { frasco: 1, poeira_mana: 4, folha: 4 } },
  propriedades_especiais: { ingredients: { cristal_lapidado: 2, seiva_dourada: 3, erva_medicinal: 5, tinta_sombria: 1 } },
};

const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const intelligence = profile => effectiveAttrs(profile).inteligencia ?? 0; // com o bônus de linhagem e traço

// ---- Coleta ----

// Quanto falta (ms) para o jogador poder voltar a um local (0 = já pode). Cada local (canal) tem a sua espera, em profile.gatherAt.
const gatherWait = (profile, locationId) => Math.max(0, (profile.gatherAt?.[locationId] ?? 0) + C.GATHER_COOLDOWN_MS - Date.now());
const markGathered = (profile, locationId) => { (profile.gatherAt ??= {})[locationId] = Date.now(); };

// "1h 20min", "35min", "40s"
function waitText(ms) {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  return m < 60 ? `${m}min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ''}`;
}

// Coleta num local: sorteia um recurso da tabela e põe no inventário. Depois, chame save().
// Retorna { ok: true, item, qty, lost } (lost = o que passou do limite da pilha) ou { ok: false, reason }.
function gather(profile, locationId) {
  const loc = LOCATIONS[locationId];
  if (!loc) return { ok: false, reason: 'Esse local não existe.' };
  const wait = gatherWait(profile, locationId);
  if (wait) return { ok: false, wait, reason: `Você já esteve aqui há pouco: ${loc.name} ainda está se recuperando. Volte em **${waitText(wait)}**.` };

  let roll = Math.random() * loc.loot.reduce((s, l) => s + l.weight, 0);
  const drop = loc.loot.find(l => (roll -= l.weight) < 0) ?? loc.loot[0];
  markGathered(profile, locationId);
  if (!drop.item) return { ok: true, location: loc, empty: true };
  const qty = rand(drop.min, drop.max);
  const before = profile.inventory?.[drop.item] ?? 0;
  const after = addItem(profile, drop.item, qty);
  return { ok: true, location: loc, item: getItem(drop.item), qty: after - before, lost: qty - (after - before) };
}

// ---- Fabricação ----

const recipeOf = id => {
  const r = RECIPES[id];
  const item = getItem(id);
  if (!r || !item) return null;
  return { id, item, qty: r.qty ?? 1, ingredients: r.ingredients, minInt: r.minInt ?? C.CRAFT_MIN_INT[item.rarity] ?? 0 };
};

// Receitas da mais comum à mais rara, e depois por nome
function allRecipes() {
  const order = Object.keys(RARITIES);
  return Object.keys(RECIPES).map(recipeOf).filter(Boolean)
    .sort((a, b) => order.indexOf(a.item.rarity) - order.indexOf(b.item.rarity) || a.item.name.localeCompare(b.item.name, 'pt-BR'));
}

// O que falta para fabricar: { missing: [{ item, need, have }], intNeeded (0 se a Inteligência basta) }
function craftCheck(profile, recipe) {
  const missing = Object.entries(recipe.ingredients)
    .map(([id, need]) => ({ item: getItem(id), need, have: profile.inventory?.[id] ?? 0 }))
    .filter(m => m.have < m.need);
  return { missing, intNeeded: intelligence(profile) < recipe.minInt ? recipe.minInt : 0 };
}

// Fabrica o item: gasta os ingredientes e entrega o resultado. Depois, chame save().
// Retorna { ok: true, recipe, made } ou { ok: false, reason }.
function craft(profile, id) {
  const recipe = recipeOf(id);
  if (!recipe) return { ok: false, reason: 'Essa receita não existe.' };
  const { missing, intNeeded } = craftCheck(profile, recipe);
  if (intNeeded) return { ok: false, reason: `Fabricar ${recipe.item.emoji} **${recipe.item.name}** exige **${intNeeded}** de Inteligência (você tem ${intelligence(profile)}).` };
  const from = i => { const f = require('../dungeon/fontes').fonteDe(i); return f ? ` · *${f}*` : ''; }; // onde se consegue
  if (missing.length) return { ok: false, reason: `Faltam ingredientes:\n${missing.map(m => `• ${m.item.emoji} ${m.item.name}: ${m.have}/${m.need}${from(m.item.id)}`).join('\n')}` };
  const room = recipe.item.maxStack - (profile.inventory?.[id] ?? 0);
  if (room < recipe.qty) return { ok: false, reason: `Você já carrega o máximo de ${recipe.item.emoji} **${recipe.item.name}** (${recipe.item.maxStack}).` };
  for (const [ing, need] of Object.entries(recipe.ingredients)) addItem(profile, ing, -need);
  addItem(profile, id, recipe.qty);
  // Se o que estava equipado virou parte do item novo (a varinha, por exemplo), o novo entra no lugar
  const slot = recipe.item.slot;
  const used = profile.equipment?.[slot];
  if (used && recipe.ingredients[used] && !hasItem(profile, used)) profile.equipment[slot] = id;
  return { ok: true, recipe, made: recipe.qty };
}

const ingredientsText = recipe => Object.entries(recipe.ingredients).map(([id, n]) => `${getItem(id).emoji} ${getItem(id).name} ×${n}`).join(', ');

module.exports = { LOCATIONS, locationsOf, locationAt, RECIPES, gather, gatherWait, markGathered, waitText, recipeOf, allRecipes, craftCheck, craft, ingredientsText, intelligence, hasItem };
