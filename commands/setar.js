// Staff: define direto o grimório, a linhagem e/ou o trevo de um jogador (sem sorteio e sem gastar spin).
// Trocar ou tirar o grimório esquece as magias do antigo e devolve os pontos de habilidade (como no spin).
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getProfile, save } = require('../src/combat/profiles');
const { getGrimoire, baseOf, syncEvolution, evolutionText, RARITIES } = require('../src/combat/grimoires');
const { syncSegundo, segundoText } = require('../src/combat/segundoGrimorio');
const lineage = require('../src/combat/lineages');
const traits = require('../src/combat/traits');
const { spentSkillPoints } = require('../src/combat/characters');
const { CLOVER_COUNTS, cloversOf, cloverName } = require('../src/combat/clovers');
const { inAnyBattle } = require('../src/combat/battle');
const { isAnimating, BUSY_TEXT } = require('../src/combat/ceremony');

const NONE_LINEAGE = 'nenhuma';
const NONE_TRAIT = 'nenhum';

// Traços do mais raro ao mais comum
function traitChoices(typed) {
  const order = Object.keys(traits.RARITIES);
  const all = Object.values(traits.traits)
    .sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity))
    .map(t => ({ name: `${t.name} (${traits.RARITIES[t.rarity].name})`, value: t.id }));
  const matches = list => list.filter(c => c.name.toLowerCase().includes(typed));
  const none = matches([{ name: 'Nenhum (remover)', value: NONE_TRAIT }]);
  return [...matches(all).slice(0, 25 - none.length), ...none];
}

// Linhagens da mais rara à mais comum; o Discord mostra no máximo 25 (digitando o nome ou a raridade, aparece qualquer uma)
function lineageChoices(typed) {
  const order = Object.keys(lineage.RARITIES);
  const all = Object.values(lineage.lineages)
    .sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity))
    .map(l => ({ name: `${l.name} (${lineage.RARITIES[l.rarity].name})`, value: l.id }));
  const matches = list => list.filter(c => c.name.toLowerCase().includes(typed));
  const none = matches([{ name: 'Nenhuma (remover)', value: NONE_LINEAGE }]);
  return [...matches(all).slice(0, 25 - none.length), ...none];
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setar')
    .setDescription('Staff: define o grimório, a linhagem, o traço e/ou o trevo de um jogador')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName('jogador').setDescription('De quem (padrão: você)'))
    .addStringOption(o => o.setName('grimorio').setDescription('Qual grimório (ou "Nenhum" para remover)').setAutocomplete(true))
    .addStringOption(o => o.setName('linhagem').setDescription('Qual linhagem (ou "Nenhuma" para remover)').setAutocomplete(true))
    .addStringOption(o => o.setName('traco').setDescription('Qual traço (ou "Nenhum" para remover)').setAutocomplete(true))
    .addIntegerOption(o => o.setName('trevo').setDescription('Folhas do trevo do grimório')
      .addChoices(...CLOVER_COUNTS.map(n => ({ name: cloverName(n), value: n })))),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused(true);
    if (focused.name === 'grimorio') return require('./grimorio').autocomplete(interaction); // mesma lista do /grimorio
    if (focused.name === 'traco') return interaction.respond(traitChoices(focused.value.toLowerCase()));
    return interaction.respond(lineageChoices(focused.value.toLowerCase()));
  },

  async execute(interaction) {
    const fail = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const user = interaction.options.getUser('jogador') ?? interaction.user;
    const grimoireId = interaction.options.getString('grimorio');
    const lineageId = interaction.options.getString('linhagem');
    const clovers = interaction.options.getInteger('trevo');
    const traitId = interaction.options.getString('traco');
    if (!grimoireId && !lineageId && !clovers && !traitId) return fail('Escolha pelo menos uma coisa para definir: `grimorio`, `linhagem`, `traco` ou `trevo`.');

    // Confere tudo antes de mudar qualquer coisa
    const grimoire = grimoireId && grimoireId !== 'nenhum' ? getGrimoire(grimoireId) : null;
    if (grimoireId && grimoireId !== 'nenhum' && !grimoire) return fail('Grimório não encontrado. Escolha um da lista.');
    const l = lineageId && lineageId !== NONE_LINEAGE ? lineage.getLineage(lineageId) : null;
    if (lineageId && lineageId !== NONE_LINEAGE && !l) return fail('Linhagem não encontrada. Escolha uma da lista.');
    const t = traitId && traitId !== NONE_TRAIT ? traits.getTrait(traitId) : null;
    if (traitId && traitId !== NONE_TRAIT && !t) return fail('Traço não encontrado. Escolha um da lista.');
    if (isAnimating(user.id)) return fail(BUSY_TEXT);
    if (inAnyBattle(user.id)) return fail('Não dá para mudar um personagem que está numa batalha.');
    const profile = getProfile(user.id);
    if (clovers && (grimoireId === 'nenhum' || (!grimoireId && !profile.grimoire))) {
      return fail('O trevo fica no grimório: escolha também um `grimorio`.');
    }

    const done = [];
    if (grimoireId) {
      const changed = (grimoire ? baseOf(grimoire.id) : null) !== (profile.grimoire ? baseOf(profile.grimoire) : null);
      const refund = changed ? spentSkillPoints(profile) : 0;
      if (changed) {
        profile.skillPoints = (profile.skillPoints ?? 0) + refund;
        profile.learned = [];
        profile.ranks = {};
      }
      if (grimoire) {
        profile.grimoire = grimoire.id;
        profile.clovers = clovers ?? cloversOf(profile);
        done.push(`📖 Grimório de **${grimoire.name}** (${RARITIES[grimoire.rarity].name}) · 🍀 ${cloverName(profile.clovers)}`);
      } else {
        delete profile.grimoire;
        delete profile.clovers;
        done.push('📖 Ficou sem grimório');
      }
      if (refund) done.push(`✨ As magias do grimório antigo foram esquecidas e **${refund}** ponto(s) de habilidade voltaram`);
    } else if (clovers) {
      profile.clovers = clovers;
      done.push(`🍀 ${cloverName(clovers)}`);
    }
    if (lineageId) {
      if (l) {
        profile.lineage = l.id;
        done.push(`🧬 Linhagem **${l.name}** (${lineage.RARITIES[l.rarity].name})`);
      } else {
        delete profile.lineage;
        done.push('🧬 Ficou sem linhagem');
      }
    }
    if (traitId) {
      if (t) {
        profile.trait = t.id;
        done.push(`✨ Traço **${t.name}** (${traits.RARITIES[t.rarity].name})`);
      } else {
        delete profile.trait;
        done.push('✨ Ficou sem traço');
      }
    }
    const evolution = evolutionText(syncEvolution(profile)); // Fogo + sangue Vermillion (ou a volta ao comum)
    if (evolution) done.push(evolution);
    const lost = segundoText(syncSegundo(profile)); // a Magia de Comida depende do Algodão e do sangue Anão
    if (lost) done.push(lost);
    save();
    return interaction.reply({ content: [`🛠️ ${user} foi atualizado:`, ...done].join('\n'), allowedMentions: { users: [] } });
  },
};
