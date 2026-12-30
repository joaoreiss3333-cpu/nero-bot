// Separadores (═══•⊰ … ⊱•═══): cargos que dividem a lista de cargos em grupos (staff, Booster, capitães, esquadrões, registro...).
// Cada pessoa fica com a linha logo acima de cada grupo em que tem cargo e, no fim, com a que vem logo abaixo do último grupo
// dela. Assim nunca aparecem duas linhas seguidas. Valem os separadores que existirem na lista: para criar um grupo novo, basta
// a staff pôr um separador no lugar certo. O bot não cria, não renomeia e não muda nenhum de lugar.
// Quem chama é o src/registro.js, depois de acertar os outros cargos da pessoa.
const { naoEntrega } = require('./nomes');

const MOTIVO = 'Separadores de cargo';
const isSeparator = role => /═{2,}\s*•\s*⊰.*⊱\s*•\s*═{2,}/u.test(role.name);

// Os cargos do servidor, do mais alto para o mais baixo, sem o @everyone (na mesma posição, o mais antigo vem antes, como no Discord)
const listaDe = guild => [...guild.roles.cache.values()].filter(r => r.id !== guild.id)
  .sort((a, b) => b.rawPosition - a.rawPosition || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));

// Os separadores que a pessoa deve ter. `tem(id)`: ela tem esse cargo?
function separadoresCertos(lista, tem) {
  const certos = new Set();
  let acima = null, fim = null, algum = false;
  for (const cargo of lista) {
    if (isSeparator(cargo)) {
      acima = cargo;
      if (algum) fim ??= cargo;
    } else if (tem(cargo.id)) {
      if (acima) certos.add(acima);
      algum = true;
      fim = null; // há mais um grupo dela: a linha do fim vai para baixo dele
    }
  }
  if (fim) certos.add(fim);
  return certos;
}

function diferenca(member, lista) {
  const tem = id => member.roles.cache.has(id);
  const certos = separadoresCertos(lista, tem);
  const linhas = lista.filter(isSeparator);
  return {
    por: linhas.filter(s => certos.has(s) && !tem(s.id) && !naoEntrega(s)).map(s => s.id),
    tirar: linhas.filter(s => !certos.has(s) && tem(s.id) && s.editable).map(s => s.id),
  };
}

// Acerta os separadores de um membro. `member`: com os cargos de agora. Retorna true se mudou algo.
async function acertarSeparadores(member, lista) {
  let { por, tirar } = diferenca(member, lista);
  if (por.length + tirar.length > 2) {
    // Muitos de uma vez (a primeira conferência de cada pessoa): um pedido só, senão o Discord segura a fila de todo mundo.
    // Esse pedido regrava todos os cargos, então parte dos cargos lidos neste instante.
    const agora = await member.guild.members.fetch({ user: member.id, force: true });
    ({ por, tirar } = diferenca(agora, lista));
    if (!por.length && !tirar.length) return false;
    await agora.roles.set([...agora.roles.cache.keys()].filter(id => id !== member.guild.id && !tirar.includes(id)).concat(por), MOTIVO);
    return true;
  }
  for (const id of por) await member.roles.add(id, MOTIVO);
  for (const id of tirar) await member.roles.remove(id, MOTIVO);
  return por.length + tirar.length > 0;
}

// O que a staff precisa saber sobre os separadores (textos), ou lista vazia
function problemasDosSeparadores(lista) {
  const linhas = lista.filter(isSeparator);
  if (!linhas.length) return ['Não achei nenhum separador (═══•⊰♣⊱•═══) na lista de cargos.'];
  const presos = linhas.filter(naoEntrega).length;
  return presos ? [`${presos} de ${linhas.length} separador(es) estão acima do cargo do bot ou têm permissão de staff: esses eu não dou para ninguém.`] : [];
}

module.exports = { isSeparator, listaDe, separadoresCertos, acertarSeparadores, problemasDosSeparadores };
