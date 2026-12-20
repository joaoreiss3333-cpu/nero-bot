// Ícones próprios do exame (assets/emojis/exame_*.png, feitos por ferramentas/gerar-icones-exame.js).
// `ic('vassoura')`: o texto do emoji desenhado. `rank(i)`: o escudo numerado da posição i (0 = 1º lugar) na classificação.
// Se o desenho ainda não tiver sido enviado ao Discord, usa o emoji comum (ou "Nº") só como reserva.
const { custom } = require('../combat/emojiSkin');

const FALLBACK = { vassoura: '🧹', inclinacao: '🧭' };
const markup = e => `<:${e.name}:${e.id}>`;

const ic = name => { const e = custom.get(`exame_${name}`); return e ? markup(e) : FALLBACK[name]; };
const rank = i => { const e = custom.get(`exame_posicao_${i + 1}`); return e ? markup(e) : `**${i + 1}º**`; };

module.exports = { ic, rank };
