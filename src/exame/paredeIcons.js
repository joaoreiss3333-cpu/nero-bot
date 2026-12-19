// Os ícones próprios da fase da Parede (assets/emojis/parede_*.png, feitos por ferramentas/gerar-icones-parede.js).
// `ic('bloco')` devolve o texto do emoji desenhado para mensagens; `icon('bloco')` devolve o mesmo para botões e menus.
// Se o desenho ainda não tiver sido enviado ao Discord (ou o bot ainda não ligou), usa o emoji comum só como reserva.
const { custom } = require('../combat/emojiSkin');

const FALLBACK = {
  bloco: '🧱', fraco: '🌟', armadura: '🛡️', ferido: '🟧', caido: '⬛',
  golpe: '💥', criacao: '🐾', maldicao: '🥀', restricao: '⛓️', reforco: '⬆️', cura: '💧', mana: '🔮',
};

const find = name => custom.get(`parede_${name}`);
const ic = name => { const e = find(name); return e ? `<:${e.name}:${e.id}>` : FALLBACK[name]; };
const icon = name => { const e = find(name); return e ? { id: e.id, name: e.name } : FALLBACK[name]; };

module.exports = { ic, icon };
