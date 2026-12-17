// Enigmas das masmorras (sem nada de Discord). Cada um é gerado na hora e tem uma única resposta certa.
// Todos devolvem { text, options: [{ id, label }], answer } (answer = id da opção certa).
const { pick, shuffle, rand } = require('./rules');

const NAMES = ['I', 'II', 'III'];

// Três sarcófagos, cada um com uma inscrição, e só UMA delas é verdadeira. Onde está o tesouro?
function sarcofagos() {
  for (;;) {
    const says = NAMES.map(() => ({ about: rand(0, 2), here: Math.random() < 0.5 }));
    const truths = place => says.filter(s => (s.about === place) === s.here).length;
    const possible = [0, 1, 2].filter(place => truths(place) === 1);
    if (possible.length !== 1 || new Set(says.map(s => `${s.about}${s.here}`)).size < 3) continue;
    const lines = says.map((s, i) => `**Sarcófago ${NAMES[i]}:** "O tesouro ${s.here ? 'está' : 'não está'} ${s.about === i ? 'aqui' : `no ${NAMES[s.about]}`}."`);
    return {
      text: `Só um guarda o tesouro, e **só uma das três inscrições diz a verdade**.\n\n${lines.join('\n')}`,
      options: NAMES.map((n, i) => ({ id: String(i), label: `Abrir o ${n}` })),
      answer: String(possible[0]),
    };
  }
}

const STATUES = ['Rei', 'Rainha', 'Monge', 'Cavaleiro'];
const permutations = list => (list.length < 2 ? [list] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(p => [x, ...p])));
const ORDERS = permutations(STATUES);

const CLUES = [
  ...STATUES.flatMap(a => STATUES.filter(b => b !== a).map(b => ({ text: `O ${a} vem antes do ${b}.`, ok: o => o.indexOf(a) < o.indexOf(b) }))),
  ...STATUES.flatMap((a, i) => STATUES.slice(i + 1).map(b => ({ text: `O ${a} e o ${b} estão lado a lado.`, ok: o => Math.abs(o.indexOf(a) - o.indexOf(b)) === 1 }))),
  ...STATUES.map(a => ({ text: `O ${a} não está em nenhuma ponta.`, ok: o => o.indexOf(a) === 1 || o.indexOf(a) === 2 })),
  ...STATUES.map(a => ({ text: `O ${a} está em uma das pontas.`, ok: o => o.indexOf(a) === 0 || o.indexOf(a) === 3 })),
].map(c => ({ ...c, text: c.text.replace(/O Rainha/g, 'A Rainha').replace(/o Rainha/g, 'a Rainha').replace(/do Rainha/g, 'da Rainha') }));

// Descobrir a ordem das quatro estátuas pelas pistas
function estatuas() {
  const order = pick(ORDERS);
  let left = ORDERS;
  const used = [];
  for (const clue of shuffle(CLUES.filter(c => c.ok(order)))) {
    const next = left.filter(clue.ok);
    if (next.length === left.length) continue;
    left = next;
    used.push(clue);
    if (left.length === 1) break;
  }
  const options = shuffle([order, ...shuffle(ORDERS.filter(o => o !== order)).slice(0, 3)]);
  return {
    text: `Acionem as estátuas na ordem certa, da esquerda para a direita.\n\n${used.map(c => `• ${c.text}`).join('\n')}`,
    options: options.map((o, i) => ({ id: String(i), label: o.join(' › ') })),
    answer: String(options.indexOf(order)),
  };
}

const RUNES = ['💧', '🔥', '🍃', '⚡', '🌙', '☠️'];

// Memória: a sequência aparece por alguns segundos (`show`) e depois some
function runas() {
  const answer = Array.from({ length: 6 }, () => pick(RUNES));
  const seen = new Set([answer.join('')]);
  const options = [answer];
  while (options.length < 4) {
    const fake = [...answer];
    const i = rand(0, fake.length - 2);
    if (Math.random() < 0.5) [fake[i], fake[i + 1]] = [fake[i + 1], fake[i]];
    else fake[rand(0, fake.length - 1)] = pick(RUNES);
    if (!seen.has(fake.join(''))) { seen.add(fake.join('')); options.push(fake); }
  }
  const mixed = shuffle(options);
  return {
    show: answer.join('  '),
    text: 'As runas apagaram. Qual era a sequência?',
    options: mixed.map((o, i) => ({ id: String(i), label: o.join(' ') })),
    answer: String(mixed.indexOf(answer)),
  };
}

module.exports = { sarcofagos, estatuas, runas, CLUES, ORDERS };
