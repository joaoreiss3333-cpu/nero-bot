// Fichas dos jogadores salvas em data/players.json (sobrevivem a reinícios do bot).
const fs = require('fs');
const path = require('path');
const {
  newProfile, BALANCE, capFor, syncAntiMagic, skillPointsForLevel, pointsForLevel, magicPointsForLevel, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES,
} = require('./progression');

const FILE = path.join(__dirname, '..', '..', 'data', 'players.json');

let profiles = {};
try {
  profiles = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') console.error('Não foi possível ler as fichas:', err.message);
}

// Fichas de antes dos atributos mágicos separados (2026-12): Ofensiva vira Ataque, Defensiva vira Defesa, a Suplementar
// some e os pontos dela voltam. Os dois saldos são recalculados pelo nível: o que o nível deu menos o que já foi gasto no grupo.
function migrateMagicAttributes(p) {
  if (p.magicPoints !== undefined) return false;
  const a = p.attrs ?? {};
  for (const [from, to] of [['magiaOfensiva', 'magiaAtaque'], ['magiaDefensiva', 'magiaDefesa']]) {
    if (from in a) a[to] = (a[to] ?? 0) + a[from];
    delete a[from];
  }
  delete a.magiaSuplementar;
  const spent = keys => Object.keys(keys).reduce((sum, k) => sum + (a[k] ?? 0), 0);
  const level = p.level ?? 1;
  p.attrs = a;
  p.points = Math.max(0, pointsForLevel(level) - spent(PHYSICAL_ATTRIBUTES));
  p.magicPoints = Math.max(0, magicPointsForLevel(level) - spent(MAGIC_ATTRIBUTES));
  return true;
}
if (Object.values(profiles).map(migrateMagicAttributes).some(Boolean)) save();

// Fichas de antes do balanceamento geral (2026-12-24, sem a marca `balance`): o teto dos atributos caiu, então o que passa dele
// volta para o saldo, e o jogador distribui de novo. Fichas com mais pontos do que o nível dá (testes da staff) ficam como estão.
// Os pontos de habilidade passam a ser os do nível novo menos o que já foi gasto (nunca menos do que a pessoa já tinha).
function rebalance(p) {
  if ((p.balance ?? 0) >= BALANCE) return false;
  const level = p.level ?? 1;
  for (const [keys, pool, total] of [[PHYSICAL_ATTRIBUTES, 'points', pointsForLevel(level)], [MAGIC_ATTRIBUTES, 'magicPoints', magicPointsForLevel(level)]]) {
    const ids = Object.keys(keys);
    if (ids.reduce((sum, k) => sum + (p.attrs[k] ?? 0), 0) > total) continue;
    for (const k of ids) {
      const extra = (p.attrs[k] ?? 0) - capFor(level);
      if (extra <= 0) continue;
      p.attrs[k] -= extra;
      p[pool] = (p[pool] ?? 0) + extra;
    }
  }
  const { spentSkillPoints } = require('./characters'); // aqui dentro para não criar dependência circular no carregamento
  p.skillPoints = Math.max(p.skillPoints ?? 0, skillPointsForLevel(level) - spentSkillPoints(p));
  p.balance = BALANCE;
  return true;
}

// Grava num arquivo temporário e renomeia, para uma queda no meio não corromper as fichas
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(profiles, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

// Devolve a ficha do jogador (criando uma nova no primeiro acesso). Depois de alterá-la, chame save().
function getProfile(userId) {
  if (!profiles[userId]) {
    profiles[userId] = newProfile();
    save();
  }
  // Atributos novos adicionados no futuro entram zerados nas fichas antigas
  profiles[userId].attrs = { ...newProfile().attrs, ...profiles[userId].attrs };
  profiles[userId].learned ??= [];
  profiles[userId].inventory ??= {}; // fichas de antes do inventário
  profiles[userId].ranks ??= {}; // id da magia -> rank comprado (1 = a magia base)
  // Quem trocou de grimório perde o espírito do elemento antigo (spirits.js)
  if (profiles[userId].spirit && require('./spirits').dropMismatchedSpirit(profiles[userId])) save();
  // O poder demoníaco só dura com o trevo de 5 folhas (demons.js)
  if (profiles[userId].demon && require('./demons').syncDemon(profiles[userId])) save();
  // Grimório que evolui com a linhagem (Fogo + Vermillion, grimoires.js). Depois do demônio, que pode devolver o grimório antigo
  if (require('./grimoires').syncEvolution(profiles[userId])) save();
  // O segundo grimório (Comida) some com a troca de grimório ou de linhagem (segundoGrimorio.js)
  if (require('./segundoGrimorio').syncSegundo(profiles[userId])) save();
  // Fichas de antes dos pontos de habilidade: recebem os pontos do nível menos o que já foi comprado
  // (nunca negativo: quem já tinha mais magias do que os pontos pagariam fica com elas e 0 pontos)
  if (profiles[userId].skillPoints === undefined) {
    const { spentSkillPoints } = require('./characters'); // aqui dentro para não criar dependência circular no carregamento
    profiles[userId].skillPoints = Math.max(0, skillPointsForLevel(profiles[userId].level) - spentSkillPoints(profiles[userId]));
    save();
  }
  if (rebalance(profiles[userId])) save();
  // Anti Magia: sem atributos mágicos e com pontos físicos a mais (progression.js). Depois do demônio, que pode trocar o grimório
  if (syncAntiMagic(profiles[userId])) save();
  return profiles[userId];
}

// Campos da ficha (o personagem em si), o grimório e a linhagem: o reset de progresso mantém estes
const KEEP_ON_PROGRESS_RESET = ['name', 'age', 'story', 'portraitUrl', 'grimoire', 'clovers', 'ceremonyDone', 'spins', 'lineage', 'trait', 'spirit', 'demon', 'formerGrimoire', 'sacrifices', 'fichaPending', 'lugar', 'viagem'];

// Reseta o personagem e salva. 'progresso': volta ao nível 1 (XP, atributos, pontos e magias zerados), mantendo a ficha e
// o grimório. 'tudo': apaga a ficha inteira (o retrato salvo também), como se o jogador nunca tivesse jogado.
function resetProfile(userId, mode) {
  const old = profiles[userId] ?? {};
  const kept = mode === 'tudo' ? {} : Object.fromEntries(KEEP_ON_PROGRESS_RESET.filter(k => old[k] !== undefined).map(k => [k, old[k]]));
  if (mode === 'tudo') fs.rmSync(path.join(path.dirname(FILE), 'portraits', `${userId}.png`), { force: true });
  profiles[userId] = { ...newProfile(), ranks: {}, ...kept };
  save();
  return profiles[userId];
}

// Todas as fichas, por ID de usuário (só para consulta; para mexer numa ficha, use getProfile)
const allProfiles = () => profiles;

module.exports = { getProfile, save, resetProfile, allProfiles };
