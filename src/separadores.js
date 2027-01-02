// Separadores (═══•⊰ … ⊱•═══): cargos que dividem a lista de cargos em grupos (staff, Booster, capitães, esquadrões, registro...).
// Todo jogador fica com todas as linhas, mesmo as dos grupos em que não tem cargo (pedido do João em 01/01/2027). Valem os
// separadores que existirem na lista: para criar um grupo novo, basta a staff pôr um separador no lugar certo. O bot não cria,
// não renomeia e não muda nenhum de lugar.
// Quem chama é o src/registro.js, depois de acertar os outros cargos da pessoa.
const { naoEntrega } = require('./nomes');

const MOTIVO = 'Separadores de cargo';
const isSeparator = role => /═{2,}\s*•\s*⊰.*⊱\s*•\s*═{2,}/u.test(role.name);

// Os cargos do servidor, do mais alto para o mais baixo, sem o @everyone (na mesma posição, o mais antigo vem antes, como no Discord)
const listaDe = guild => [...guild.roles.cache.values()].filter(r => r.id !== guild.id)
  .sort((a, b) => b.rawPosition - a.rawPosition || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));

// Os separadores que faltam para a pessoa (fora os que o bot não pode entregar)
const faltam = (member, lista) => lista.filter(r => isSeparator(r) && !member.roles.cache.has(r.id) && !naoEntrega(r)).map(r => r.id);

// Dá os separadores que faltam a um membro. `member`: com os cargos de agora. Retorna true se mudou algo.
async function acertarSeparadores(member, lista) {
  let por = faltam(member, lista);
  if (por.length > 2) {
    // Muitos de uma vez (a primeira conferência de cada pessoa): um pedido só, senão o Discord segura a fila de todo mundo.
    // Esse pedido regrava todos os cargos, então parte dos cargos lidos neste instante.
    const agora = await member.guild.members.fetch({ user: member.id, force: true });
    por = faltam(agora, lista);
    if (!por.length) return false;
    await agora.roles.set([...agora.roles.cache.keys()].filter(id => id !== member.guild.id).concat(por), MOTIVO);
    return true;
  }
  for (const id of por) await member.roles.add(id, MOTIVO);
  return por.length > 0;
}

// O que a staff precisa saber sobre os separadores (textos), ou lista vazia
function problemasDosSeparadores(lista) {
  const linhas = lista.filter(isSeparator);
  if (!linhas.length) return ['Não achei nenhum separador (═══•⊰♣⊱•═══) na lista de cargos.'];
  const presos = linhas.filter(naoEntrega).length;
  return presos ? [`${presos} de ${linhas.length} separador(es) estão acima do cargo do bot ou têm permissão de staff: esses eu não dou para ninguém.`] : [];
}

module.exports = { isSeparator, listaDe, acertarSeparadores, problemasDosSeparadores };
