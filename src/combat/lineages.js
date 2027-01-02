// Linhagens: o sangue do personagem, sorteado na ficha (e trocado com /spinlinhagem). Vale com QUALQUER grimório:
//   1) atributos: cada linhagem aumenta em % dois atributos (`attrs`: o principal e o segundo, % em RARITIES.bonus).
//      A % é sobre os pontos que o jogador colocou (0 pontos = nada). O bônus conta em tudo, inclusive nos requisitos para aprender magias, e passam do limite de atributo.
//   2) vantagens (`perks`): poderes próprios (tabela PERKS abaixo).
//   3) afinidade (`affinity`: ids de grimórios): se o grimório do personagem for um deles, as magias dele ganham mais escala
//      de atributo e mais força (RARITIES.affinity). Ajuda mais os grimórios fracos: o Fogo (comum, escala 1) nas mãos de um
//      Vermillion (lendária) chega a uma magia épica (escala 1,32). `DEMON_AFFINITY` faz o mesmo com poderes demoníacos.
// Os números são um primeiro chute: entram no balanceamento geral.
//
// PERKS:
//   spellPower    magias (dano, cura e defesa) mais fortes          damagePower / healPower  só dano / só cura
//   blockBonus    bloqueios absorvem mais                           blockReflect  devolve parte do que o bloqueio absorveu
//   lowHp         dano das magias com menos da metade da vida       vsStronger    dano contra quem tem mais vida que você
//   close         dano em alvos a até 2 casas                       lifesteal     parte do dano das magias volta como vida
//   envenom       chance de envenenar ao ferir com magia            manaRefund    parte da mana volta quando a magia fere
//   attackDodge   ataques mais difíceis de esquivar                 pierceMagic / piercePhysical  passa pelo bloqueio
//   magicResist   menos dano de magia                               damageResist  menos dano de qualquer golpe
//   move          casas de movimento a mais                         dodge         chance de esquiva a mais
//   fate          chance de um golpe errar você                     thornBleed    quem te ataca de perto sangra
//   manaMax       mana máxima a mais                                manaRegen / hpRegen  recupera uma fração a cada turno
//   immune        efeitos que não pegam em você                     extendEffects / shortenEffects  turnos dos efeitos
//   cooldownCut   recargas de 3 ou mais caem 1 turno                manaCut       magias custam menos mana
//   reactionCut   reações custam menos mana                         supportCut    magias de Cura e Maldição custam menos
//   longRange     +1 de alcance em ataques de alcance 3 ou mais     reach         +1 em teleportes e magias em aliados
//   summonHp      invocações com mais vida

const RARITIES = {
  comum: { name: 'Comum', chance: 65, bonus: [8, 4], affinity: { scale: 0.07, power: 0.04 } },
  raro: { name: 'Rara', chance: 22, bonus: [12, 8], affinity: { scale: 0.12, power: 0.05 } },
  epico: { name: 'Épica', chance: 9.5, bonus: [16, 10], affinity: { scale: 0.17, power: 0.07 } },
  lendario: { name: 'Lendária', chance: 3, bonus: [20, 14], affinity: { scale: 0.22, power: 0.08 } },
  mitico: { name: 'Mítica', chance: 0.5, bonus: [24, 18], affinity: { scale: 0.27, power: 0.1 } },
};

const fs = require('fs');
const C = require('./config');
const { traitOf } = require('./traits');
const { getDemon } = require('./demons');
const path = require('path');

// Brasão desenhado de uma linhagem (null enquanto o arquivo não existir)
const CREST_DIR = path.join(__dirname, '..', '..', 'site', 'img', 'linhagens');
const crestPath = id => {
  const file = path.join(CREST_DIR, `${id}.png`);
  return fs.existsSync(file) ? file : null;
};

const L = (id, name, rarity, attrs, affinity, members, perks, traits) => ({ id, name, rarity, attrs, affinity, members, perks, traits });
const A = 'magiaAtaque', D = 'magiaDefesa', Cr = 'magiaCriacao', Cu = 'magiaCura', Re = 'magiaReforco', Rs = 'magiaRestricao', M = 'magiaMaldicao';

const LIST = [
  // ---- Míticas ----
  L('silvamillion', 'Silvamillion', 'mitico', [A, Cr], ['luz'], 'Lumiere, o primeiro Rei Mago',
    { spellPower: 0.12, attackDodge: 0.2 },
    ['Magias 12% mais fortes (dano, cura e defesa)', 'Seus ataques são 20% mais difíceis de esquivar']),
  L('grinberryall', 'Grinberryall', 'mitico', [A, D], ['estelar', 'vento'], 'Yuno, Ciel e Loyce, a realeza do Reino de Espadas',
    { move: 1, dodge: 0.15, pierceMagic: 0.15 },
    ['+1 casa de movimento', '+15% de chance de esquiva', 'Ataques mágicos furam 15% do bloqueio']),
  L('zogratis', 'Zogratis', 'mitico', [M, A], ['sangue', 'espaco', 'tempo'], 'Lucius, Dante, Zenon e Vanica',
    { lifesteal: 0.15, lowHp: 0.2 },
    ['Recupera como vida 15% do dano das magias', 'Com menos da metade da vida, magias causam 20% a mais de dano']),
  // ---- Lendárias ----
  L('descendencia_elfica', 'Descendência Élfica', 'lendario', [A, Re], ['luz', 'fogo', 'copia', 'fera'], 'Licht, Patry, Fana, Rhya e Vetto',
    { manaMax: 0.25, manaRegen: 0.03 },
    ['+25% de mana máxima', 'Recupera 3% da mana a cada turno']),
  L('novachrono', 'Novachrono', 'lendario', [A, D], ['tempo'], 'Julius, o Rei Mago',
    { cooldownCut: 1, reactionCut: 0.2 },
    ['Recargas de 3 turnos ou mais caem 1 turno', 'Reações custam 20% menos mana']),
  L('staria', 'Staria', 'lendario', ['forca', 'resistencia'], ['antimagia'], 'Asta, o garoto sem magia',
    { magicResist: 0.18, piercePhysical: 0.25 },
    ['Recebe 18% menos dano de magia', 'Golpes físicos furam 25% do bloqueio']),
  L('vermillion', 'Vermillion', 'lendario', [A, Cu], ['fogo_vermillion', 'plantas', 'cerejeira'], 'Fuegoleon, Mereoleona, Leopold, Mimosa e Kirsch',
    { damagePower: 0.05, healPower: 0.1, immune: ['queimadura'] },
    ['Dano das magias 5% e cura 10% mais fortes', 'Imune a Queimadura', 'O Grimório do Fogo evolui para Fogo Vermillion (épico), com árvore própria']),
  L('silva', 'Silva', 'lendario', [A, D], ['agua_silva', 'mercurio', 'nevoa', 'aco'], 'Nozel, Noelle, Nebra, Solid e Acier',
    { manaMax: 0.15, blockBonus: 0.12 },
    ['+15% de mana máxima', 'Bloqueios absorvem 12% a mais', 'O Grimório da Água evolui para Água Silva (épico), com árvore própria']),
  // ---- Épicas ----
  L('kira', 'Kira', 'epico', [D, Rs], ['luz'], 'Augustus e Damnatio',
    { vsStronger: 0.12 }, ['+12% de dano contra quem tem mais vida que você']),
  L('agrippa', 'Agrippa', 'raro', [M, Rs], ['veneno'], 'Gordon e a sua família',
    { immune: ['envenenado'], envenom: 0.25 }, ['Imune a Envenenado; ao ferir com magia, 25% de chance de envenenar']),
  L('anao', 'Anão', 'epico', [Cu, 'forca'], ['algodao'], 'Charmy',
    { healPower: 0.15, hpRegen: 0.015 }, ['Banquete: curas 15% mais fortes e 1,5% da vida recuperada a cada turno', 'Com o Grimório do Algodão, desperta a Magia de Comida (lendária) no nível 30, numa árvore própria']),
  L('bruxa', 'Bruxa', 'epico', [M, Cu], ['fios', 'sangue'], 'Vanessa, a Rainha das Bruxas, Dominante e Catherine',
    { shortenEffects: 1, supportCut: 0.1, fate: 0.08 },
    ['Efeitos negativos em você duram 1 turno a menos', 'Magias de Cura e Maldição custam 10% menos mana', '8% de chance de o destino fazer um golpe errar você']),
  L('sukehiro', 'Sukehiro', 'epico', ['armasBrancas', A], ['escuridao'], 'Sukehiro Yami',
    { piercePhysical: 0.15, damageResist: 0.05 },
    ['Corte do Capitão: golpes físicos (armas e socos) furam 15% do bloqueio', 'Vontade de Ferro: recebe 5% menos dano de qualquer golpe']),
  L('vangeance', 'Vangeance', 'epico', [Rs, Cu], ['arvore_do_mundo'], 'William',
    { manaRefund: 0.3 }, ['Quando uma magia fere, recupera 30% da mana gasta nela']),
  // ---- Raras ----
  L('roselei', 'Roselei', 'raro', [Rs, D], ['roseira'], 'Charlotte',
    { thornBleed: true }, ['Quem te ataca colado em você sangra nos espinhos']),
  L('vaude', 'Vaude', 'epico', [A, D], ['espaco'], 'Langris e Ledior',
    { pierceMagic: 0.15 }, ['Ataques mágicos furam 15% do bloqueio']),
  L('adlai', 'Adlai', 'raro', [A, Cr], ['espelho'], 'Gauche e Marie',
    { longRange: 1 }, ['+1 de alcance nos ataques de longa distância (alcance 3 ou mais)']),
  L('boismortier', 'Boismortier', 'raro', [Cr, A], ['pintura'], 'Rill',
    { manaCut: 0.12 }, ['Magias custam 12% menos mana']),
  L('unsworth', 'Unsworth', 'raro', [M, Rs], ['sonhos'], 'Dorothy',
    { extendEffects: 1 }, ['Efeitos negativos que você aplica duram 1 turno a mais']),
  L('voltia', 'Voltia', 'raro', [A, Re], ['relampago'], 'Luck e Eda',
    { move: 1, dodge: 0.06 }, ['+1 casa de movimento', '+6% de chance de esquiva']),
  // ---- Comuns ----
  L('swing', 'Swing', 'comum', [Re, A], ['fogo'], 'Magna',
    { close: 0.08 }, ['+8% de dano em alvos a até 2 casas']),
  L('sandler', 'Sandler', 'comum', [D, Cr], ['areia'], 'Alecdora',
    { blockBonus: 0.08 }, ['Bloqueios absorvem 8% a mais']),
  L('roulacase', 'Roulacase', 'comum', [Re, Cu], ['espaco'], 'Finral',
    { reach: 1 }, ['+1 de alcance em teleportes e magias em aliados']),
  L('caseus', 'Caseus', 'comum', [Cr, D], [], 'Hamon',
    { summonHp: 0.1 }, ['Invocações com 10% mais vida']),
  L('ideale', 'Ideale', 'comum', [M, D], ['fogo', 'cinzas'], 'Zora e Zara',
    { blockReflect: 0.1 }, ['Ao bloquear, devolve 10% do dano absorvido']),
  L('tium', 'Tium', 'comum', [D, A], ['pedra'], 'Siren',
    { damageResist: 0.05 }, ['Recebe 5% menos dano']),
  L('becquerel', 'Becquerel', 'comum', [Rs, Re], [], 'Letoile',
    { attackDodge: 0.08 }, ['Seus ataques são 8% mais difíceis de esquivar']),
];

// Afinidade com poderes demoníacos (ids de demons.js): as magias do demônio ganham o mesmo que as de um grimório com afinidade
const DEMON_AFFINITY = { zogratis: ['lucifero', 'megicula'] };

// Afinidades com ganho próprio, em % total, no lugar do ganho da raridade: { linhagem: { grimório: % } }
const AFFINITY_GAIN = { ideale: { cinzas: 11, fogo: 10 } };

const lineages = Object.fromEntries(LIST.map(l => [l.id, l]));
// Linhagens que mudaram de id: quem já tinha a antiga (nas fichas salvas) passa a ter a nova, sem mexer na ficha
const RENOMEADAS = { faust: 'sukehiro', enoteca: 'bruxa' };
const getLineage = id => lineages[RENOMEADAS[id] ?? id];

// Quanto a afinidade deixa as magias de um grimório mais fortes, em % (para mostrar aos jogadores). Quanto mais raro o
// grimório, menor o ganho, porque ele já escala mais sozinho.
const gainOver = (lineageRarity, own) => {
  const { scale, power } = RARITIES[lineageRarity].affinity;
  return Math.round((((own + scale) * (1 + power)) / own - 1) * 100);
};
const affinityGain = (lineageRarity, grimoireRarity) => gainOver(lineageRarity, C.RARITY_SCALE[grimoireRarity]);

// Afinidade (escala e força) da linhagem `l` com um grimório. Com ganho próprio, a escala continua a da raridade e a força
// é ajustada para o total fechar na % definida.
function grimoireAffinity(l, grimoireId) {
  const base = RARITIES[l.rarity].affinity;
  const gain = AFFINITY_GAIN[l.id]?.[grimoireId];
  if (gain === undefined) return base;
  const own = C.RARITY_SCALE[require('./grimoires').getGrimoire(grimoireId).rarity];
  return { scale: base.scale, power: (1 + gain / 100) * own / (own + base.scale) - 1 };
}
// O ganho, em %, que a linhagem `l` dá a um grimório da afinidade dela
const grimoireGain = (l, grimoire) => AFFINITY_GAIN[l.id]?.[grimoire.id] ?? affinityGain(l.rarity, grimoire.rarity);

// Poderes demoníacos que a linhagem fortalece: [{ id, name, power, gain }]
const demonAffinity = l => (DEMON_AFFINITY[l?.id] ?? []).map(getDemon)
  .map(d => ({ id: d.id, name: d.name, power: d.power, gain: gainOver(l.rarity, d.scale) }));
const lineageOf = holder => getLineage(holder?.lineage);

// Vantagens do personagem: as da linhagem somadas às do traço (números somam, listas juntam)
function perksOf(holder) {
  const base = lineageOf(holder)?.perks ?? {};
  const extra = traitOf(holder)?.perks;
  if (!extra) return base;
  const out = { ...base };
  for (const [key, v] of Object.entries(extra)) {
    out[key] = typeof v === 'number' ? (out[key] ?? 0) + v : Array.isArray(v) ? [...(out[key] ?? []), ...v] : v;
  }
  return out;
}

// De onde vem uma vantagem, para as mensagens da batalha
function perkSource(holder, ...keys) {
  const l = lineageOf(holder), t = traitOf(holder);
  const has = perks => keys.some(k => perks?.[k] !== undefined);
  return [has(l?.perks) && `o sangue ${l.name}`, has(t?.perks) && `o traço ${t.name}`].filter(Boolean).join(' e ');
}

// Quanto a linhagem aumenta cada atributo, em %: { atributo: % }
function lineagePct(l) {
  if (!l) return {};
  const [main, second] = RARITIES[l.rarity].bonus;
  return { [l.attrs[0]]: main, [l.attrs[1]]: second };
}

// Pontos que a linhagem e o traço somam nesta ficha (as % sobre os pontos dela): { atributo: pontos }
function lineageAttrs(holder) {
  const pct = { ...lineagePct(lineageOf(holder)) };
  for (const [attr, n] of Object.entries(traitOf(holder)?.attrs ?? {})) pct[attr] = (pct[attr] ?? 0) + n;
  return Object.fromEntries(Object.entries(pct).map(([attr, n]) => [attr, Math.round((holder.attrs?.[attr] ?? 0) * n / 100)]));
}

// Atributos da ficha + os da linhagem + os dos kits de roupa completos (outfits.js)
function effectiveAttrs(profile) {
  const out = { ...profile.attrs };
  for (const [attr, n] of Object.entries(lineageAttrs(profile))) out[attr] = (out[attr] ?? 0) + n;
  for (const [attr, n] of Object.entries(require('./outfits').outfitAttrs(profile))) out[attr] = (out[attr] ?? 0) + n;
  // Anti Magia: nenhum atributo mágico, nem os da linhagem, do traço ou das roupas
  const { isAntiMagic, MAGIC_ATTRIBUTES } = require('./progression');
  if (isAntiMagic(profile)) for (const attr of Object.keys(MAGIC_ATTRIBUTES)) out[attr] = 0;
  return out;
}

// Afinidade de `user` com a magia: só nas magias do grimório ou do demônio dele (cópias não contam)
function affinityOf(user, ability) {
  const l = lineageOf(user);
  if (!l || !ability?.grimoire || ability.copied) return null;
  const grimoire = require('./grimoires').grimoireFor(user, ability);
  const matches = ability.demon
    ? ability.demon === user.demon && !!DEMON_AFFINITY[l.id]?.includes(ability.demon)
    : grimoire === user.grimoire && l.affinity.includes(grimoire);
  if (!matches) return null;
  return ability.demon ? RARITIES[l.rarity].affinity : grimoireAffinity(l, grimoire);
}

// Multiplicador de força da linhagem numa magia. `kind`: 'damage', 'heal' ou 'block'.
function powerMult(user, ability, kind) {
  if (!ability?.grimoire) return 1; // Soco, Chute, Bloqueio: não são magias
  const p = perksOf(user);
  let mult = (1 + (affinityOf(user, ability)?.power ?? 0)) * (1 + (p.spellPower ?? 0));
  if (kind === 'damage') mult *= (1 + (p.damagePower ?? 0)) * (user.hp < user.maxHp / 2 ? 1 + (p.lowHp ?? 0) : 1);
  if (kind === 'heal') mult *= 1 + (p.healPower ?? 0);
  if (kind === 'block') mult *= 1 + (p.blockBonus ?? 0);
  return mult;
}

// Bônus de dano que depende do alvo (Kira, Swing)
function targetMult(attacker, target) {
  const p = perksOf(attacker);
  const near = attacker.pos && target.pos && require('./grid').distance(attacker.pos, target.pos) <= 2;
  return (p.vsStronger && target.hp > attacker.hp ? 1 + p.vsStronger : 1) * (p.close && near ? 1 + p.close : 1);
}

// Fração do dano que a linhagem do defensor tira do golpe
function incomingResist(defender, attack) {
  const p = perksOf(defender);
  return (p.damageResist ?? 0) + (attack?.grimoire || attack?.magic ? p.magicResist ?? 0 : 0);
}

// A habilidade como `player` a usa: custos, recargas, alcances e perfurações que a linhagem muda. Devolve uma cópia.
function adaptAbility(player, ability) {
  const p = perksOf(player);
  if (!ability || !Object.keys(p).length) return ability;
  const out = { ...ability };
  const spell = !!ability.grimoire;
  if (out.manaCost !== undefined) {
    const cut = (p.manaCut ?? 0) + (out.type === 'reaction' ? p.reactionCut ?? 0 : 0)
      + (['magiaCura', 'magiaMaldicao'].includes(out.attribute) ? p.supportCut ?? 0 : 0);
    if (cut) out.manaCost = Math.max(1, Math.round(out.manaCost * (1 - cut)));
  }
  if (p.cooldownCut && out.cooldown >= 3) out.cooldown -= p.cooldownCut;
  if (out.type === 'attack') {
    if (p.attackDodge && !(out.dodgePenalty >= 1)) out.dodgePenalty = Math.min(0.99, (out.dodgePenalty ?? 0) + p.attackDodge);
    if (p.longRange && out.range >= 3) out.range += p.longRange;
    const pierce = spell ? p.pierceMagic : p.piercePhysical;
    if (pierce) out.pierceBlock = 1 - (1 - (out.pierceBlock ?? 0)) * (1 - pierce);
  }
  if (p.reach) {
    for (const key of ['destRange', 'allyRange', 'guardsAllies']) if (out[key] !== undefined) out[key] += p.reach;
    if (out.heal && out.radius) out.radius += p.reach;
  }
  if (p.summonHp && out.summon) out.summon = { ...out.summon, hp: Math.round(out.summon.hp * (1 + p.summonHp)) };
  return out;
}

// Sorteio: a raridade pela chance dela; dentro da raridade, todas iguais. `exclude`: o spin nunca devolve a mesma linhagem.
function rollLineage(exclude) {
  let roll = Math.random() * Object.values(RARITIES).reduce((sum, r) => sum + r.chance, 0);
  const rarity = Object.keys(RARITIES).find(id => (roll -= RARITIES[id].chance) < 0) ?? 'comum';
  const pool = LIST.filter(l => l.rarity === rarity && l.id !== exclude);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : rollLineage(exclude);
}

const chanceText = rarity => `${String(RARITIES[rarity].chance).replace('.', ',')}%`;

module.exports = { rollLineage, chanceText, crestPath, RARITIES, lineages, getLineage, lineageOf, affinityGain, grimoireGain, demonAffinity, perksOf, perkSource, lineagePct, lineageAttrs, effectiveAttrs, affinityOf, powerMult, targetMult, incomingResist, adaptAbility };
