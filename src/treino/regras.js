// Contas dos treinos (/treinar): quantos ainda dá para fazer hoje e quanto XP rendem. Sem nada de Discord aqui.
// Os números ficam em config.js (TREINO). O XP é uma fração do que falta para o próximo nível: cresce junto com o jogador.
const C = require('../combat/config');
const { addXp, xpToNext } = require('../combat/progression');
const { today } = require('../dungeon/rules');
const { treeHint } = require('../web/links');

const T = C.TREINO;

// Quantos treinos desse tipo já foram feitos hoje (o dia vale no horário de Brasília). `profile.treino = { dia, concentracao, sombra }`
const usedToday = (profile, kind) => (profile.treino?.dia === today() ? profile.treino[kind] ?? 0 : 0);
const remaining = (profile, kind) => Math.max(0, T[kind].perDay - usedToday(profile, kind));

// Gasta um treino do dia. Depois, chame save().
function consume(profile, kind) {
  if (profile.treino?.dia !== today()) profile.treino = { dia: today() };
  profile.treino[kind] = (profile.treino[kind] ?? 0) + 1;
}

// XP do treino para quem está no nível `level`; `factor` (0 a 1) é a nota. Quem tirou nota maior que zero leva pelo menos 1.
function xpFor(level, kind, factor = 1) {
  if (level >= C.MAX_LEVEL || factor <= 0) return 0;
  return Math.max(1, Math.round(xpToNext(level) * T[kind].xpShare * factor));
}

// Entrega o XP na ficha (quem chama salva) e devolve o texto do resultado, com o aviso de nível se subiu
function giveXp(profile, xp) {
  if (profile.level >= C.MAX_LEVEL) return '✨ Você já está no nível máximo: o treino não rende mais XP.';
  if (xp <= 0) return '✨ **0 XP** desta vez.';
  const { from, to, gainedPoints, gainedMagicPoints, gainedSkillPoints } = addXp(profile, xp);
  const progress = to >= C.MAX_LEVEL ? 'nível máximo' : `${profile.xp}/${xpToNext(to)} XP para o próximo nível`;
  let text = `✨ **+${xp} XP** (${progress})`;
  if (to > from) {
    text += `\n🎉 Subiu do nível **${from}** para o **${to}** e ganhou **${gainedPoints}** ponto(s) físico(s)${gainedMagicPoints ? ` e **${gainedMagicPoints}** mágico(s)` : ''} de atributo (\`/distribuir\`)${gainedSkillPoints ? ` e **${gainedSkillPoints}** ponto(s) de habilidade (compre magias ${treeHint()})` : ''}!`;
  }
  return text;
}

module.exports = { T, usedToday, remaining, consume, xpFor, giveXp };
