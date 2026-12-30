// Teste de quem avalia fichas e do aviso ao jogador, com um Discord de mentira: node ferramentas/teste-ficha.js
const assert = require('assert');
const fs = require('fs');
fs.writeFileSync = () => {}; fs.renameSync = () => {}; fs.mkdirSync = () => {}; // nada vai para o disco
const { AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
// A imagem do perfil baixaria o avatar da internet: aqui vai uma qualquer
const perfil = require.resolve('../src/combat/profileView');
require.cache[perfil] = { id: perfil, filename: perfil, loaded: true, exports: { profileAttachment: async () => new AttachmentBuilder(Buffer.from('x'), { name: 'perfil.png' }) } };
const { allProfiles, getProfile } = require('../src/combat/profiles');
for (const k of Object.keys(allProfiles())) delete allProfiles()[k];
const { criar, G } = require('./discord-falso');
const { handleComponent } = require('../src/combat/components');

const V = String(P.ViewChannel);
const J = '100000000000000001', quem = { gerente: ['300'], staff: ['308'], mod: ['303'], eventos: ['309'], ex: ['310'], jogador: ['304'] };
const ID = Object.fromEntries(Object.keys(quem).map((k, n) => [k, `20000000000000000${n}`]));
const FICHAS = '50', AVALIAR = '56';
const montar = (mais = []) => criar({
  cargos: [{ id: '301', name: 'Nero', permissions: P.Administrator }, { id: '300', name: 'Gerente', permissions: P.ManageGuild }, { id: '303', name: 'Moderador', permissions: P.ManageMessages | P.ManageRoles | P.BanMembers },
    { id: '308', name: '-ˏˋ 🛡️「𝔖taff」' }, { id: '309', name: 'Staff de Eventos' }, { id: '310', name: 'Ex-Staff' }, { id: '304', name: 'Sem Registro' }, { id: '305', name: 'Registrado' }, ...mais],
  canais: [{ id: FICHAS, name: 'criar-ficha' }, { id: AVALIAR, name: '𝒜valiar-𝔉icha', permission_overwrites: [{ id: G, type: 0, allow: '0', deny: V }, { id: '308', type: 0, allow: V, deny: '0' }] }],
  membros: { [J]: ['304'], ...Object.fromEntries(Object.entries(quem).map(([k, r]) => [ID[k], r])) }, bot: { cargos: ['301'] },
});
const enviar = canal => { delete allProfiles()[J]; getProfile(J).fichaPending = { name: 'Asta', age: 15, story: '', hasPortrait: false, channelId: canal, status: 'avaliando', stamp: 's' }; };
const espera = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let d = montar();
  const clicar = async (k, acao, extra = {}) => { const i = d.interacao(ID[k], { customId: `fr:${acao}:${J}:s`, modal: null, showModal: async m => { i.modal = m; }, ...extra }); await handleComponent(i); return i; };
  const motivo = { fields: { getTextInputValue: () => 'Falta contar a origem.' } };
  const noCanal = id => (d.mensagens.get(id) ?? []).map(m => JSON.stringify(m.components)).join('\n');

  // só quem tem Gerenciar Servidor ou o cargo "Staff": nem moderador, nem cargo de nome parecido, nem o jogador
  enviar(FICHAS);
  for (const k of ['mod', 'eventos', 'ex', 'jogador']) for (const acao of ['ok', 'no', 'why']) {
    const i = await clicar(k, acao, motivo); assert.match(i.respostas[0][2], /Só a staff avalia fichas/, `${k} ${acao}`); assert.ok(!i.modal);
  }
  assert.equal(getProfile(J).fichaPending.status, 'avaliando'); assert.ok(!getProfile(J).name);

  // o Staff recusa: o jogador é avisado no canal onde fez a ficha
  assert.ok((await clicar('staff', 'no')).modal, 'abre o formulário do motivo');
  await clicar('staff', 'why', motivo);
  assert.equal(getProfile(J).fichaPending.status, 'recusada'); assert.match(noCanal(FICHAS), new RegExp(`recusada.*<@${J}>.*Falta contar a origem`));

  // o Staff aprova: ficha valendo, cargo trocado e aviso
  d = montar(); enviar(FICHAS); await clicar('staff', 'ok');
  assert.equal(getProfile(J).name, 'Asta'); assert.match(noCanal(FICHAS), /Ficha aprovada/); await espera(100); assert.ok(d.cargosDe(J).includes('305') && !d.cargosDe(J).includes('304'));
  d = montar(); enviar(FICHAS); await clicar('gerente', 'ok'); assert.equal(getProfile(J).name, 'Asta', 'Gerenciar Servidor continua valendo');

  // o jogador não enxerga o canal da ficha (ex.: fez no próprio Avaliar-Ficha): o aviso vai no privado, e não some num canal escondido
  for (const [acao, frase] of [['ok', /Ficha aprovada/], ['why', /foi recusada/]]) {
    d = montar(); enviar(AVALIAR); await clicar('staff', acao, motivo);
    assert.match(noCanal(`dm${J}`), frase); assert.equal(noCanal(AVALIAR), '');
  }
  // dois cargos "Staff": não dá para saber qual vale, então nenhum avalia
  d = montar([{ id: '330', name: 'STAFF' }]); enviar(FICHAS); assert.match((await clicar('staff', 'ok')).respostas[0][2], /Só a staff avalia/);
  console.log('ficha: tudo certo'); process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
