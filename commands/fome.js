// Mostra a fome do jogador, o efeito dela nas batalhas e as comidas que ele tem.
const { SlashCommandBuilder } = require('discord.js');
const { say } = require('../src/combat/ui');
const { getProfile } = require('../src/combat/profiles');
const { inventoryOf } = require('../src/combat/items');
const { hungerOf, stateOf, nextDropMs } = require('../src/combat/hunger');
const C = require('../src/combat/config');

const bar = (value, max) => '▰'.repeat(Math.round((value / max) * 10)) + '▱'.repeat(10 - Math.round((value / max) * 10));
const percent = mult => `${mult >= 1 ? '+' : ''}${Math.round((mult - 1) * 100)}%`;

module.exports = {
  data: new SlashCommandBuilder().setName('fome').setDescription('Mostra sua fome e as comidas que você tem'),

  async execute(interaction) {
    const profile = getProfile(interaction.user.id);
    const value = hungerOf(profile);
    const state = stateOf(value);
    const foods = inventoryOf(profile).filter(e => e.item.food);
    const lines = [
      `## 🍖 Fome`,
      `${bar(value, C.HUNGER_MAX)} **${value}/${C.HUNGER_MAX}** · ${state.name}`,
      `Vida máxima nas batalhas: **${percent(state.mult)}**`,
      value > 0 && profile.hunger ? `-# Cai 1 ponto a cada ${Math.round(C.HUNGER_DECAY_MS / 60000)} minutos.` : '',
      '',
      '**Degraus**',
      ...C.HUNGER_STATES.map(([from, name, mult]) => `${name === state.name ? '▸' : '•'} ${name} (${from === 0 ? '0' : `${from}+`}): vida máxima ${percent(mult)}`),
      '',
      foods.length ? `**Suas comidas**\n${foods.map(({ item, qty }) => `${item.emoji} ${item.name} ×${qty} (+${item.food.hunger})`).join('\n')}\n-# Coma com \`/comer\`.` : '-# Você não tem comida. Compre na `/feira`, cace com `/cacar`, pesque com `/pescar` e cozinhe com `/criar`.',
    ].filter(l => l !== '');
    const cut = lines.indexOf('**Degraus**');
    return interaction.reply(say([lines.slice(0, cut).join('\n'), lines.slice(cut).join('\n')], { ephemeral: true }));
  },
};
