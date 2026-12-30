const { handleChallenge } = require('./challenge');
const { handlePlacement } = require('./placement');
const { handleButton } = require('./panel');
const { handlePartyInvite } = require('./partyInvites');
const { handleFicha } = require('../ficha');

// Direciona botões e formulários (modais) para o módulo certo, pelo prefixo do customId
async function handleComponent(interaction) {
  const id = interaction.customId;
  if (id.startsWith('ch:')) return handleChallenge(interaction);
  if (id.startsWith('pt:')) return handlePartyInvite(interaction);
  if (id.startsWith('fc:')) return handleFicha(interaction);
  if (id.startsWith('fr:')) return require('../ficha').handleReview(interaction); // avaliação da staff
  if (id.startsWith('pl:')) return handlePlacement(interaction);
  if (id.startsWith('rs:')) return require('../../commands/resetar').handleReset(interaction); // confirmação do /resetar
  if (id.startsWith('sp:')) return require('./spinConfirm').handleSpinButton(interaction); // aviso antes dos spins
  if (id.startsWith('pf:')) return require('../../commands/perfil').handleProfileButton(interaction); // páginas do /perfil
  if (id.startsWith('bx:')) return require('../../commands/abrir').handleBoxButton(interaction); // baús do /abrir
  if (id.startsWith('es:')) return require('../../commands/espirito').handleSpiritButton(interaction); // absorver o pergaminho do /espirito
  if (id.startsWith('eq:')) return require('../../commands/equipar').handleEquip(interaction); // menu do /equipar
  if (id.startsWith('sh:')) return require('./shopView').handleShopButton(interaction); // vitrines das lojas
  if (id.startsWith('mr:')) return require('../merits/view').handleMeritButton(interaction); // telas do /esquadrao
  if (id.startsWith('mc:')) return require('../../commands/estrelas').handleMeritConfirm(interaction); // confirmações da staff
  if (id.startsWith('ex:')) return require('../exame/vassouraRun').handleExamButton(interaction); // botões do Exame de Admissão
  if (id.startsWith('ex2:')) return require('../exame/tiroRun').handleTargetButton(interaction); // disparo da 2ª fase do exame
  if (id.startsWith('ex3:')) return require('../exame/paredeRun').handleWallButton(interaction); // botão e menu de magia da 3ª fase do exame
  if (id.startsWith('exa:')) return require('../exame/atividade').handleOpenButton(interaction); // botão 'Abrir o Exame' (Atividade)
  if (id.startsWith('ex5:')) return require('../exame/dueloRun').handleDuelButton(interaction); // aceitar ou recusar o pedido de x1 da 4ª fase do exame
  if (id.startsWith('ms:')) return require('../missions/runtime').handleMissionButton(interaction); // botões e menus do /missoes e das missões em andamento
  if (id.startsWith('tr:')) return require('../treino/menu').handleTrainingButton(interaction); // /treinar: menu, concentração e sombra
  if (id.startsWith('dg:')) return require('../dungeon/run').handleDungeonButton(interaction); // sala de espera e escolhas da masmorra
  if (id.startsWith('vj:')) return require('../viagem/tela').handleTravel(interaction); // destino e jeito de viajar do /viajar
  if (id.startsWith('av:')) return require('../avisos').handleAvisoButton(interaction); // liga e desliga os avisos do canal de notificações
  if (id.startsWith('ac:')) return require('../canais').handleCanaisButton(interaction); // confirmar ou cancelar o /arrumarcanais
  if (id.startsWith('ab:') || id.startsWith('bt:') || id.startsWith('am:')) return require('./useAbility').handleActionMenu(interaction); // menus de ação da batalha
  if (interaction.isButton()) return handleButton(interaction);
}

module.exports = { handleComponent };
