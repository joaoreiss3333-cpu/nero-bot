// Respostas em container (Components V2): todo comando responde com uma caixa colorida, não com texto solto.
const { ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, MessageFlags } = require('discord.js');
const { EMBED_COLOR } = require('./config');

const text = content => new TextDisplayBuilder().setContent(content);

// Container com os blocos de texto, separados por uma linha fina. `blocks`: texto ou lista de textos.
function box(blocks, accent = EMBED_COLOR) {
  const c = new ContainerBuilder().setAccentColor(accent);
  [].concat(blocks).filter(Boolean).forEach((b, i) => {
    if (i) c.addSeparatorComponents(new SeparatorBuilder());
    c.addTextDisplayComponents(text(b));
  });
  return c;
}

// Opções de resposta/atualização com o container pronto. `ephemeral`: só o jogador vê.
const view = (container, ephemeral = false) => ({
  components: [container],
  flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
});

// Resposta simples de uma caixa
const say = (blocks, { ephemeral = false, accent } = {}) => view(box(blocks, accent), ephemeral);

// Aviso de erro: sempre só para o jogador, em vermelho escuro
const fail = reason => say(reason, { ephemeral: true });

module.exports = { text, box, view, say, fail };
