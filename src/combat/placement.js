const { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { getBattle, findPlayer, placePlayer, sideOf, allPlaced } = require('./battle');
const { panelPayload, asEdit } = require('./render');
const { parseCoord, formatCoord } = require('./grid');

const ephemeral = (interaction, content) => interaction.reply({ content, ephemeral: true });

// Todos escolheram: revela as posições e começa o combate
async function startCombat(battle) {
  battle.phase = 'combat';
  await battle.message.edit(asEdit(await panelPayload(battle, 'Posições definidas!', { frozen: true })));
  battle.message = await battle.message.channel.send(await panelPayload(battle, 'A batalha começou!'));
}

async function handlePlacement(interaction) {
  const battle = getBattle(interaction.channelId);
  if (!battle) return ephemeral(interaction, 'Esta batalha não está mais ativa.');
  const me = findPlayer(battle, interaction.user.id);
  if (!me) return ephemeral(interaction, 'Você não está nessa batalha.');
  if (battle.phase !== 'placement') return ephemeral(interaction, 'O posicionamento já terminou.');

  const kind = interaction.customId.split(':')[1];
  const side = sideOf(battle, me.team); // cada time só escolhe do seu lado da linha do meio
  const example = formatCoord({ col: side.from + 2, row: 2 });

  // Botão "Escolher setor": abre um campo para digitar o setor direto (ex: C3)
  if (kind === 'open') {
    const input = new TextInputBuilder()
      .setCustomId('setor')
      .setLabel(`Lado ${side.name}: colunas ${side.letters} (ex: ${example})`)
      .setStyle(TextInputStyle.Short)
      .setMinLength(2)
      .setMaxLength(3)
      .setPlaceholder(example)
      .setRequired(true);
    if (me.pos) input.setValue(formatCoord(me.pos)); // já escolhido: mostra a posição atual
    return interaction.showModal(
      new ModalBuilder()
        .setCustomId('pl:modal')
        .setTitle('Escolher setor inicial')
        .addComponents(new ActionRowBuilder().addComponents(input)),
    );
  }

  if (kind === 'modal') {
    const pos = parseCoord(interaction.fields.getTextInputValue('setor'), battle);
    if (!pos) return ephemeral(interaction, `Setor inválido. Use algo como \`${example}\` (colunas ${side.letters}, linhas 1-${battle.rows}). Clique em "Escolher setor" para tentar de novo.`);

    const result = placePlayer(battle, me, pos);
    if (result.error) return ephemeral(interaction, `${result.error} Clique em "Escolher setor" para tentar de novo.`);

    if (!allPlaced(battle)) {
      await ephemeral(interaction, `✅ Você começará em **${formatCoord(pos)}**. Para trocar antes de todos escolherem, clique em "Escolher setor" de novo.`);
      return battle.message.edit(asEdit(await panelPayload(battle, `${me.name} escolheu o setor inicial.`)));
    }

    await ephemeral(interaction, `✅ Você começará em **${formatCoord(pos)}**.`);
    return startCombat(battle);
  }
}

module.exports = { handlePlacement };
