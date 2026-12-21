// A porta única por onde o jogo avisa o que aconteceu (coletou, pescou, venceu uma caçada, fabricou...).
// Os sistemas do jogo só EMITEM; quem escuta (diárias, semanais, side quests) decide o que fazer. Nunca lança para quem chamou.
const crypto = require('crypto');

const ouvintes = [];
const escutar = fn => { ouvintes.push(fn); };

// registrar(userId, 'coletar', { chave?, quantidade? }). Sem `chave`, cada chamada é um evento novo.
function registrar(userId, metrica, opcoes = {}) {
  const chave = opcoes.chave ?? `${metrica}:${userId}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`;
  for (const fn of ouvintes) {
    try { fn(userId, metrica, { ...opcoes, chave }); } catch (err) { console.error('[missões/eventos]', metrica, err); }
  }
}

// Fim de um duelo de jogadores (panel.js): a vitória conta para as diárias/semanais com as regras anti-farm
function aoDuelo(battle, team) {
  try {
    const humanos = battle.players.filter(p => !p.npc);
    const vencedores = humanos.filter(p => p.team === team).map(p => p.id);
    const perdedores = humanos.filter(p => p.team !== team).map(p => p.id);
    if (!vencedores.length || !perdedores.length) return;
    require('./quests').aoDuelo({ id: `${battle.channelId}:${Date.now()}`, rodadas: battle.round ?? 1, vencedores, perdedores });
  } catch (err) { console.error('[missões/eventos] duelo:', err); }
}

module.exports = { registrar, escutar, aoDuelo };
