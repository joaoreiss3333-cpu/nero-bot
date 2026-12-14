// Caixas de Roupas por rank (D, C, B, A, S): cada uma, aberta com /abrir, solta peças avulsas de vestimenta.
// Quanto maior o rank, maior a chance de peça rara. A receita de cada uma fica em crafting.js (RECIPES).
// Arte: assets/caixas/<rank>.png (fechada) e <rank>_aberta.png. A compra com a moeda paga ainda não existe.
// Números provisórios: ficam para a revisão geral de balanceamento.
const { OUTFITS, pieceId } = require('./outfits');

const PIECES_PER_BOX = 3;

// `chances`: % de cada peça sair naquela raridade (raridade fora da lista não sai nunca).
// A caixa B usa o id antigo `caixa_roupas`, para quem já tinha a Caixa de Roupas não perder nada.
const BOXES = {
  d: { id: 'caixa_d', rank: 'D', rarity: 'comum', color: 0x9a7b55, chances: { comum: 79, raro: 17, epico: 3.2, lendario: 0.7, mitico: 0.1 } },
  c: { id: 'caixa_c', rank: 'C', rarity: 'incomum', color: 0x3fae5a, chances: { comum: 55, raro: 35, epico: 7.5, lendario: 2.2, mitico: 0.3 } },
  b: { id: 'caixa_roupas', rank: 'B', rarity: 'raro', color: 0x4a9be0, chances: { comum: 25, raro: 48, epico: 20, lendario: 6, mitico: 1 } },
  a: { id: 'caixa_a', rank: 'A', rarity: 'epico', color: 0xa673e8, chances: { raro: 35, epico: 45, lendario: 16, mitico: 4 } },
  s: { id: 'caixa_s', rank: 'S', rarity: 'lendario', color: 0xe0303f, chances: { epico: 55, lendario: 35, mitico: 10 } },
};

const boxName = key => `Caixa de Roupas ${BOXES[key].rank}`;

const RARITY_LABEL = { comum: 'Comum', raro: 'Raro', epico: 'Épico', lendario: 'Lendário', mitico: 'Mítico' };
const chancesText = key => Object.entries(BOXES[key].chances)
  .map(([rarity, chance]) => `${RARITY_LABEL[rarity]} ${String(chance).replace('.', ',')}%`).join(' · ');

// As caixas como itens do catálogo (items.js). Sem `value`: não dá para vender.
function boxItems() {
  return Object.fromEntries(Object.entries(BOXES).map(([key, b]) => [b.id, {
    name: boxName(key), emoji: '🎁', category: 'outro', rarity: b.rarity, box: key,
    description: `Abra com /abrir: saem ${PIECES_PER_BOX} peças de roupa. ${chancesText(key)}.`,
  }]));
}

// Sorteia as peças de uma caixa: para cada uma, primeiro a raridade e depois uma peça qualquer dela, sem repetir
// peça na mesma abertura. Raridade sem nenhuma roupa fica de fora. Retorna os ids dos itens.
function rollBox(key, random = Math.random) {
  const all = Object.entries(OUTFITS).flatMap(([id, o]) => Object.keys(o.pieces).map(slot => ({ id: pieceId(id, slot), rarity: o.rarity })));
  const out = [];
  while (out.length < PIECES_PER_BOX) {
    const left = all.filter(p => !out.includes(p.id));
    const chances = Object.entries(BOXES[key].chances).filter(([rarity]) => left.some(p => p.rarity === rarity));
    let roll = random() * chances.reduce((sum, [, c]) => sum + c, 0);
    const [rarity] = chances.find(([, c]) => (roll -= c) < 0) ?? chances.at(-1);
    const options = left.filter(p => p.rarity === rarity);
    out.push(options[Math.floor(random() * options.length)].id);
  }
  return out;
}

module.exports = { BOXES, PIECES_PER_BOX, boxName, boxItems, chancesText, rollBox };
