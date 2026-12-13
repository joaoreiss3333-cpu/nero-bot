// Vestimentas: roupas de personagens divididas em peças (camisa, calça, calçado), cada uma um item equipável.
// A raridade da roupa decide a força: cada peça dá PIECE_PCT da raridade no bônus da peça, e quem veste as 3 peças da
// mesma roupa (o kit completo) ganha KIT_PCT % a mais nos atributos do kit (sobre os pontos da ficha, como a linhagem).
// Arte: uma imagem por peça em assets/roupas/<id da peça>.png, com a moldura da cor da raridade já desenhada.
// Como conseguir: Caixa de Roupas (`/abrir`). A compra com a moeda paga e a criação com itens ainda vão existir.
// Números provisórios: ficam para a revisão geral de balanceamento.

// Bônus de cada peça (fração: 0.02 = +2%) e do kit completo (% nos atributos), por raridade
const PIECE_PCT = { comum: 0.01, raro: 0.02, epico: 0.03, lendario: 0.04, mitico: 0.05 };
const KIT_PCT = { comum: 2, raro: 3, epico: 5, lendario: 7, mitico: 10 };

// Chance de cada raridade na Caixa de Roupas (%). Raridade sem nenhuma roupa ainda fica de fora do sorteio.
const BOX_CHANCES = { comum: 50, raro: 30, epico: 13, lendario: 5, mitico: 2 };
const BOX_ID = 'caixa_roupas';

const PIECES = { camisa: { label: 'Camisa', emoji: '👕' }, calca: { label: 'Calça', emoji: '👖' }, calcado: { label: 'Botas', emoji: '👢' } };

// O que cada bônus quer dizer na descrição da peça (chaves de `bonus` em equipment.js)
const BONUS_TEXT = {
  magicPct: 'no dano das magias', physicalPct: 'no dano físico', healPct: 'nas curas', blockPct: 'nos bloqueios',
  maxManaPct: 'de mana máxima', maxHpPct: 'de vida máxima', damageResist: 'de resistência a dano',
};
const ATTR_TEXT = { forca: 'Força', armasBrancas: 'Armas Brancas', magiaAtaque: 'Magia de Ataque', magiaDefesa: 'Magia de Defesa', magiaReforco: 'Magia de Reforço', destreza: 'Destreza',
  magiaCriacao: 'Magia de Criação', magiaMaldicao: 'Magia de Maldição', inteligencia: 'Inteligência',
  magiaCura: 'Magia de Cura', magiaRestricao: 'Magia de Restrição', resistencia: 'Resistência' };

// Roupas: id: { name, rarity, kit: [atributos do kit completo], pieces: { espaço: { name, bonus (chave de BONUS_TEXT) } } }
const OUTFITS = {
  asta: {
    name: 'Roupa do Asta', rarity: 'raro', kit: ['forca', 'armasBrancas'],
    pieces: {
      camisa: { name: 'Jaqueta do Asta', bonus: 'damageResist' },
      calca: { name: 'Calça do Asta', bonus: 'physicalPct' },
      calcado: { name: 'Botas do Asta', bonus: 'physicalPct' },
    },
  },
  noelle: {
    name: 'Roupa da Noelle', rarity: 'raro', kit: ['magiaAtaque', 'magiaDefesa'],
    pieces: {
      camisa: { name: 'Blusa da Noelle', bonus: 'blockPct' },
      calca: { name: 'Saia da Noelle', bonus: 'magicPct' },
      calcado: { name: 'Sandálias da Noelle', bonus: 'maxManaPct' },
    },
  },
  asta_epico: {
    name: 'Roupa do Asta Evoluído', rarity: 'epico', kit: ['forca', 'armasBrancas'],
    pieces: {
      camisa: { name: 'Jaqueta do Asta Evoluído', bonus: 'physicalPct' },
      calca: { name: 'Calça do Asta Evoluído', bonus: 'damageResist' },
      calcado: { name: 'Botas do Asta Evoluído', bonus: 'maxHpPct' },
    },
  },
  finral: {
    name: 'Roupa do Finral', rarity: 'comum', kit: ['magiaReforco', 'destreza'], // portais (teleporte) e fuga
    pieces: {
      camisa: { name: 'Túnica do Finral', bonus: 'maxManaPct' },
      calca: { name: 'Calça do Finral', bonus: 'damageResist' },
      calcado: { name: 'Botas do Finral', bonus: 'maxHpPct' },
    },
  },
  gauche: {
    name: 'Roupa do Gauche', rarity: 'raro', kit: ['magiaDefesa', 'magiaCriacao'], // espelhos: reflexo e cópias
    pieces: {
      camisa: { name: 'Colete do Gauche', bonus: 'blockPct' },
      calca: { name: 'Calça do Gauche', bonus: 'damageResist' },
      calcado: { name: 'Botas do Gauche', bonus: 'magicPct' },
    },
  },
  gordon: {
    name: 'Roupa do Gordon', rarity: 'comum', kit: ['magiaMaldicao', 'inteligencia'], // maldição de veneno
    pieces: {
      camisa: { name: 'Uniforme e Quepe do Gordon', bonus: 'magicPct' },
      calca: { name: 'Calça do Gordon', bonus: 'maxHpPct' },
      calcado: { name: 'Botas do Gordon', bonus: 'maxManaPct' },
    },
  },
  grey: {
    name: 'Roupa da Grey', rarity: 'comum', kit: ['magiaReforco', 'magiaDefesa'], // transformação e proteção
    pieces: {
      camisa: { name: 'Corpete da Grey', bonus: 'maxManaPct' },
      calca: { name: 'Calça Bufante da Grey', bonus: 'damageResist' },
      calcado: { name: 'Sapatilhas da Grey', bonus: 'blockPct' },
    },
  },
  mareoleona: {
    name: 'Roupa da Mareoleona', rarity: 'lendario', kit: ['magiaAtaque', 'forca'], // fogo corpo a corpo
    pieces: {
      camisa: { name: 'Casaco da Mareoleona', bonus: 'magicPct' },
      calca: { name: 'Calça da Mareoleona', bonus: 'maxHpPct' },
      calcado: { name: 'Botinhas da Mareoleona', bonus: 'physicalPct' },
    },
  },
  mimosa: {
    name: 'Roupa da Mimosa', rarity: 'comum', kit: ['magiaCura', 'magiaCriacao'], // plantas que curam
    pieces: {
      camisa: { name: 'Blusa e Capa da Mimosa', bonus: 'healPct' },
      calca: { name: 'Short da Mimosa', bonus: 'maxManaPct' },
      calcado: { name: 'Botas da Mimosa', bonus: 'maxHpPct' },
    },
  },
  nacht: {
    name: 'Roupa do Nacht', rarity: 'epico', kit: ['magiaRestricao', 'magiaCriacao'], // sombras que prendem e demônios
    pieces: {
      camisa: { name: 'Casaco do Nacht', bonus: 'magicPct' },
      calca: { name: 'Calça do Nacht', bonus: 'damageResist' },
      calcado: { name: 'Botas do Nacht', bonus: 'maxManaPct' },
    },
  },
  vanessa: {
    name: 'Roupa da Vanessa', rarity: 'raro', kit: ['magiaRestricao', 'magiaDefesa'], // fios que prendem e o gato do destino
    pieces: {
      camisa: { name: 'Blusa e Chapéu da Vanessa', bonus: 'blockPct' },
      calca: { name: 'Saia da Vanessa', bonus: 'maxManaPct' },
      calcado: { name: 'Botas da Vanessa', bonus: 'damageResist' },
    },
  },
  luck: {
    name: 'Roupa do Luck', rarity: 'raro', kit: ['magiaAtaque', 'destreza'], // raio e velocidade
    pieces: {
      camisa: { name: 'Túnica do Luck', bonus: 'magicPct' },
      calca: { name: 'Calça do Luck', bonus: 'maxHpPct' },
      calcado: { name: 'Botas do Luck', bonus: 'physicalPct' },
    },
  },
  yami: {
    name: 'Roupa do Yami', rarity: 'lendario', kit: ['armasBrancas', 'magiaAtaque'], // katana e trevas
    pieces: {
      camisa: { name: 'Camiseta e Capa do Yami', bonus: 'maxHpPct' },
      calca: { name: 'Calça do Yami', bonus: 'damageResist' },
      calcado: { name: 'Botas do Yami', bonus: 'physicalPct' },
    },
  },
  fuegoleon: {
    name: 'Roupa do Fuegoleon', rarity: 'lendario', kit: ['magiaAtaque', 'magiaDefesa'], // fogo e liderança
    pieces: {
      camisa: { name: 'Casaco e Capa do Fuegoleon', bonus: 'magicPct' },
      calca: { name: 'Calça do Fuegoleon', bonus: 'maxManaPct' },
      calcado: { name: 'Botas do Fuegoleon', bonus: 'damageResist' },
    },
  },
};

const pieceId = (outfitId, slot) => `roupa_${outfitId}_${slot}`;
const pct = n => `${Math.round(n * 100)}%`;
const kitText = o => `${o.kit.map(a => ATTR_TEXT[a] ?? a).join(' e ')} (+${KIT_PCT[o.rarity]}%)`;

// As peças como itens do catálogo (items.js). Sem `value`: não dá para vender.
function outfitItems() {
  const out = {};
  for (const [id, o] of Object.entries(OUTFITS)) {
    for (const [slot, p] of Object.entries(o.pieces)) {
      const amount = PIECE_PCT[o.rarity];
      out[pieceId(id, slot)] = {
        name: p.name, emoji: PIECES[slot].emoji, category: 'roupa', rarity: o.rarity, slot, outfit: id,
        bonus: { [p.bonus]: amount },
        description: `+${pct(amount)} ${BONUS_TEXT[p.bonus]}. Kit completo da ${o.name}: ${kitText(o)}.`,
      };
    }
  }
  out[BOX_ID] = {
    name: 'Caixa de Roupas', emoji: '🎁', category: 'outro', rarity: 'raro',
    description: 'Abra com /abrir: sai uma peça de roupa de personagem, de Comum a Mítica.',
  };
  return out;
}

// Roupas vestidas por inteiro (as 3 peças equipadas): [id da roupa]
function fullOutfits(profile) {
  const { equippedOf } = require('./equipment');
  const equipped = equippedOf(profile);
  return Object.entries(OUTFITS)
    .filter(([id, o]) => Object.keys(o.pieces).every(slot => equipped[slot]?.id === pieceId(id, slot)))
    .map(([id]) => id);
}

// Pontos que os kits completos somam nesta ficha: { atributo: pontos }
function outfitAttrs(profile) {
  const out = {};
  for (const id of fullOutfits(profile)) {
    const o = OUTFITS[id];
    for (const attr of o.kit) out[attr] = (out[attr] ?? 0) + Math.round((profile.attrs?.[attr] ?? 0) * KIT_PCT[o.rarity] / 100);
  }
  return out;
}

// Sorteia a peça de uma Caixa de Roupas: primeiro a raridade, depois uma peça qualquer dela. Retorna o id do item.
function rollBox(random = Math.random) {
  const all = Object.entries(OUTFITS).flatMap(([id, o]) => Object.keys(o.pieces).map(slot => ({ id: pieceId(id, slot), rarity: o.rarity })));
  const rarities = Object.keys(BOX_CHANCES).filter(r => all.some(p => p.rarity === r));
  let roll = random() * rarities.reduce((sum, r) => sum + BOX_CHANCES[r], 0);
  const rarity = rarities.find(r => (roll -= BOX_CHANCES[r]) < 0) ?? rarities[rarities.length - 1];
  const options = all.filter(p => p.rarity === rarity);
  return options[Math.floor(random() * options.length)].id;
}

module.exports = { PIECE_PCT, KIT_PCT, BOX_CHANCES, BOX_ID, OUTFITS, pieceId, outfitItems, fullOutfits, outfitAttrs, rollBox };
