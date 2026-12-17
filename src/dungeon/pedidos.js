// Ajudar nem sempre é uma boa: vale para TODAS as masmorras. Alguém pede uma coisa; pode ser gente honesta, que paga
// bem, ou alguém querendo passar a perna. Dá para desconfiar antes (Inteligência), mas o palpite pode errar, como no baú.
// Nada de run.js é importado: ele passa as funções dele em `api`.
const R = require('./rules');

const HOSTILE = 0.4;

// Pergunta com a opção de desconfiar. `traitor`: se é cilada mesmo. Resolve com o id escolhido.
async function askWary(run, api, { body, options, image, traitor }) {
  const first = await api.ask(run, { body: body + api.status(run), options: [...options, { id: 'desconfiar', label: '🔮 Desconfiar (Inteligência)' }], image });
  if (first !== 'desconfiar') return first;
  const hero = api.best(run, 'inteligencia');
  const thinks = R.reading(traitor, hero.points, run.level) ? '**tem cheiro de cilada**' : '**parece honesto**';
  const sure = Math.round(R.readChance(hero.points, run.level) * 100);
  return api.ask(run, {
    body: `${body}\n\n🔮 ${hero.member.name} acha que ${thinks}. **${sure}%** de chance de estar certo.\n-# É só um palpite: quanto mais Inteligência, mais ele acerta.`,
    options, image,
  });
}

// Tira um achado sorteado da mochila de cada um que tiver algum
function stealFinds(run, api) {
  return api.alive(run).filter(m => Object.keys(run.bag[m.id]).length).map(m => {
    const id = R.pick(Object.keys(run.bag[m.id]));
    const qty = run.bag[m.id][id];
    delete run.bag[m.id][id];
    return `**${m.name}** perdeu ${R.lootText({ [id]: qty })}`;
  });
}

// O que pedem. `pay`: o preço de ajudar, pago antes de saber quem é a pessoa.
const REQUESTS = [
  { text: ['"Me cortaram feio. Vocês sabem curar?"', '"Estou queimando de febre. Só um pouco de magia..."'], help: 'Curar (mana)', pay: (run, api) => api.drain(run, 'mana', 0.25) },
  { text: ['"Não como há três dias. Não consigo nem levantar."', '"Me deem um pouco de fôlego, só para eu sair daqui."'], help: 'Dividir o fôlego (energia)', pay: (run, api) => api.drain(run, 'energy', 0.35) },
  { text: ['"Minha perna está presa. Puxem, por favor!"', '"Desabou em cima de mim. Não consigo sair sozinho."'], help: 'Tirar dos escombros', pay: (run, api) => `O esforço cobra um pouco.\n${api.hurt(run, 0.1)}` },
  { text: ['"Perdi meu equipamento. Me emprestam alguma coisa?"', '"Só preciso de uma coisa para negociar a minha saída."'], help: 'Dar um achado', pay: (run, api) => stealFinds(run, api).join('\n') || api.drain(run, 'mana', 0.2) },
  { text: ['"Tem um mapa de um esconderijo comigo. Abram caminho e eu mostro."', '"Sei onde guardaram o tesouro. Venham comigo."'], help: 'Seguir a pessoa', pay: (run, api) => `O caminho é ruim e cansa.\n${api.drain(run, 'energy', 0.2)}` },
  { text: ['"Meu companheiro ficou lá atrás. Me ajudem a buscar."', '"Vocês viram alguém como eu? Me ajudem a procurar."'], help: 'Ajudar a procurar', pay: (run, api) => `A busca gasta tempo e fôlego.\n${api.drain(run, 'mana', 0.12)}\n${api.drain(run, 'energy', 0.12)}` },
];

// Como a pessoa agradece
const THANKS = [
  { text: 'Tirou um embrulho de dentro da roupa. "É o justo."', loot: 'raro' },
  { text: '"Achei isto antes de me machucar. Fiquem."', loot: 'reliquia' },
  { text: '"Não tenho muito." E era pouco mesmo, mas de coração.', loot: 'comum' },
  { text: 'Ensinou um jeito de respirar que os magos do reino dele usam. ❤️ +35% de vida.', heal: 0.35 },
  { text: 'Dividiu as poções que sobraram. 🔷⚡ O grupo recupera metade do fôlego.', restore: 0.5 },
];

// Como a pessoa passa a perna
const BETRAYALS = [
  { text: 'Enquanto vocês ajudavam, mãos rápidas entraram nas mochilas. A pessoa sumiu.', steal: true },
  { text: 'Uma lâmina apareceu do nada. Antes de reagirem, ela já tinha corrido.', damage: 0.22 },
  { text: 'Um assobio. Os companheiros saem de trás das sombras: era tudo combinado.', ambush: true },
  { text: 'O "presente" de agradecimento estourou em fumaça venenosa.', damage: 0.18 },
  { text: 'A pessoa levanta sorrindo, perfeitamente bem. "Obrigado pelo descanso." E aciona uma armadilha atrás de si.', damage: 0.15, ambush: true },
];

// `setup`: o que a masmorra põe em toda luta dela (maré, ânimo da floresta)
async function helpRequest(run, api, { setup } = {}) {
  const { dungeon } = run;
  const [id, person] = R.pick(Object.entries(dungeon.enemies).filter(([, e]) => e.grimoires && e.kind === 'combate'));
  const image = api.art(dungeon, `${id}.png`);
  const request = R.pick(REQUESTS);
  const traitor = Math.random() < HOSTILE;

  const choice = await askWary(run, api, {
    body: `## 🤝 Um pedido de ajuda\n**${person.name}** chama o grupo.\n*${R.pick(request.text)}*`,
    options: [{ id: 'ajudar', label: request.help }, { id: 'recusar', label: 'Recusar e seguir' }],
    image, traitor,
  });
  if (run.over) return;
  if (choice !== 'ajudar') return void (await run.channel.send(api.card('O grupo seguiu sem olhar para trás.', { image })));

  const cost = request.pay(run, api);
  if (!traitor) {
    const thanks = R.pick(THANKS);
    if (thanks.loot) return void (await api.reveal(run, thanks.loot, { title: '🤝 Era de verdade', text: `${cost}\n${thanks.text}`, image: 'bau_aberto.jpg' }));
    if (thanks.heal) api.heal(run, thanks.heal);
    if (thanks.restore) api.restore(run, thanks.restore);
    return void (await run.channel.send(api.card(`## 🤝 Era de verdade\n${cost}\n${thanks.text}`, { image })));
  }

  const betrayal = R.pick(BETRAYALS);
  const lines = [cost, betrayal.text];
  if (betrayal.steal) lines.push(stealFinds(run, api).join('\n') || api.hurt(run, 0.12));
  if (betrayal.damage) lines.push(api.hurt(run, betrayal.damage));
  await run.channel.send(api.card(`## 🗡️ Passaram a perna em vocês\n${lines.filter(Boolean).join('\n')}`, { image }));
  if (!betrayal.ambush || run.over) return;
  await api.pause();
  const won = await api.fight(run, 'combate', { fight: { side: person.side }, intro: '⚔️ A cilada se fecha!', setup });
  if (won) await api.reveal(run, 'raro', { title: '🎒 A bolsa dos vigaristas', text: 'Havia coisas de muita gente aqui.', image: 'bau_aberto.jpg' });
}

module.exports = { helpRequest, askWary, stealFinds, REQUESTS, BETRAYALS, THANKS };
