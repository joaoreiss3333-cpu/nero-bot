// Monta a imagem do perfil de um jogador (usada pelo /perfil e ao terminar a criação de ficha).
const { AttachmentBuilder } = require('discord.js');
const { loadImage } = require('@napi-rs/canvas');
const { MAX_LEVEL } = require('./config');
const { getProfile } = require('./profiles');
const { renderProfileImage } = require('./profileImage');
const { xpToNext } = require('./progression');
const { getGrimoire, grimoireImagePath, RARITIES } = require('./grimoires');
const { cloversOf } = require('./clovers');
const lineages = require('./lineages');
const traits = require('./traits');
const { squadOf } = require('../merits/members');
const { RARITY_COLORS } = require('./ceremony');

// Imagem opcional: se falhar, o perfil sai com o espaço padrão em vez de dar erro
const tryLoad = async src => {
  if (!src) return null;
  try { return await loadImage(src); } catch { return null; }
};

// PNG do card do perfil. `fallbackName` e `avatarUrl` valem enquanto o jogador não tiver ficha (nome e imagem próprios).
async function profileCard(profile, { fallbackName, avatarUrl, view = 'personagem', squad = null }) {
  const grimoire = profile.grimoire ? getGrimoire(profile.grimoire) : null;
  const l = lineages.getLineage(profile.lineage);
  const t = traits.getTrait(profile.trait);
  return renderProfileImage({
    lineage: l ? { name: l.name, rarity: RARITIES[l.rarity].name, color: RARITY_COLORS[l.rarity], crest: await tryLoad(lineages.crestPath(l.id)) } : null,
    lineageBonus: lineages.lineageAttrs(profile),
    squad: squad?.name ?? null,
    trait: t ? { name: t.name, rarity: RARITIES[t.rarity].name, color: RARITY_COLORS[t.rarity], icon: await tryLoad(traits.iconPath(t.id)) } : null,
    view,
    name: profile.name ?? fallbackName,
    age: profile.age ?? null,
    level: profile.level,
    xp: profile.xp,
    xpNext: profile.level >= MAX_LEVEL ? null : xpToNext(profile.level),
    points: profile.points,
    magicPoints: profile.magicPoints ?? 0,
    skillPoints: profile.skillPoints,
    attrs: profile.attrs,
    portrait: view === 'grimorio' ? null : await tryLoad(profile.portraitUrl ?? avatarUrl), // a página do grimório não mostra o retrato
    grimoire: await tryLoad(profile.grimoireUrl ?? (grimoire && grimoireImagePath(grimoire.id))),
    grimoireId: grimoire?.id ?? null,
    grimoireName: grimoire?.name ?? null,
    grimoireRarity: grimoire ? RARITIES[grimoire.rarity].name : null,
    grimoireColor: grimoire ? RARITY_COLORS[grimoire.rarity] : null,
    clovers: grimoire ? cloversOf(profile) : null,
  });
}

// Retorna o anexo PNG do perfil de `user` (nome/idade/retrato da ficha, ou padrões enquanto não houver ficha).
// view: 'personagem' (atributos físicos) ou 'grimorio' (página do grimório, com os atributos mágicos).
async function profileAttachment(user, member, view = 'personagem') {
  const png = await profileCard(getProfile(user.id), {
    fallbackName: member?.displayName ?? user.displayName ?? user.username,
    avatarUrl: user.displayAvatarURL({ extension: 'png', size: 512 }),
    view,
    squad: squadOf(member),
  });
  return new AttachmentBuilder(png, { name: 'perfil.png' });
}

module.exports = { profileAttachment, profileCard, grimoireImagePath };
