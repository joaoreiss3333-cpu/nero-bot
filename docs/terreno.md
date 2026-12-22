# Terreno da batalha

O mapa de luta tem casas com regras próprias. Há dois tipos:

- **Estruturas** vêm da arte do cenário: árvores, casas, água...
- **Marcas** são deixadas no chão por algumas magias: poça, chamas, gelo...

Tudo aparece no mapa como um ícone meio transparente no meio da casa. As estruturas usam os desenhos de `assets/terreno/<id>.png`. O comando **`/mapa`**, usado num canal de RP, mostra num container o nome do canal e o cenário dele com as estruturas (canal sem cenário: o mapa padrão). Os números são provisórios e ficam para a revisão geral.

O código fica em três arquivos:

- `src/combat/terreno.js`: as regras.
- `src/combat/terrenoMapas.js`: onde fica cada estrutura em cada cenário.
- `src/combat/terrenoArte.js`: os ícones.

## Estruturas (letras do `terrenoMapas.js`)

Cada cenário é uma grade de 20 × 12 letras, desenhada em cima da imagem do canal. Em batalhas menores, o jogo recorta o meio da imagem e pega a letra da casa que fica embaixo. Para corrigir um mapa, é só trocar a letra.

| Letra | Estrutura | O que faz |
|---|---|---|
| `.` | chão | nada |
| `A` | árvore | +10% de esquiva para quem está nela; dá para **Subir**; pega fogo |
| `G` | mato alto | quem está nele fica **escondido** de quem está a mais de 2 casas; pega fogo |
| `C` | casa, muro, barraca | ninguém anda; segura golpes em linha e cone; dá para **Subir**; quebra e vira escombros |
| `P` | pedra, pilar, estátua | igual à casa |
| `M` | móveis, caixotes, bancos | +8% de esquiva; pega fogo |
| `W` | água rasa | custa 2 movimentos; deixa **Encharcado** |
| `L` | lava | causa **Queimadura** |
| `I` | gelo | escorrega uma casa a mais na direção em que andou |
| `S` | areia movediça | causa **Lentidão** |
| `X` | abismo | ninguém anda; quem é empurrado contra a beirada leva dano |

Os 7 cenários sem marcação ficaram assim de propósito, porque a arte não pede estruturas: `diamond_castelo`, `diamond_trono`, `diamond_terra_devastada`, `templo_correntes`, `alvorecer_treino`, `aguias_salao` e `rosa_palanque`.

## Subir (ação bônus)

Aparece no menu quando o mapa tem árvore, casa ou pedra. Você sobe na árvore em que está, ou na casa ou pedra colada em você.

No alto:

- Golpes de longe alcançam **+1 casa**.
- Paredes não seguram seus golpes.
- Você anda por cima de outras casas e pedras.
- O mato e a névoa não escondem você.
- Você não sofre os efeitos do chão.

Você desce ao andar para uma casa comum. Se for empurrado, ou se a estrutura quebrar, você cai e leva um dano pequeno.

## Marcas de magia

| Marca | O que faz |
|---|---|
| 💧 Poça | Encharcado |
| 🔥 Chamas | Queimadura |
| 🧊 Gelo | escorrega |
| 🌿 Emaranhado | Preso por 1 turno |
| 🌵 Espinhos | Sangramento |
| 🌫️ Névoa | esconde |
| ☠️ Gás venenoso | Envenenado |
| ⚡ Chão carregado | dano pequeno |
| 🪨 Escombros | custa 2 movimentos (não some) |

- O efeito pega quem entra na casa e quem começa o turno nela.
- As marcas duram 3 turnos do dono.
- O dano do chão nunca derruba ninguém: sempre sobra 1 de vida.

As magias que deixam marca, quebram estruturas ou atravessam paredes estão na tabela `MAGIAS` do `terreno.js`. Para pôr marca numa magia nova, acrescente uma linha ali. Só as magias em que faz sentido têm marca.

## Combinações

- 🔥 **Fogo**:
  - Queima árvore, mato, móveis e emaranhado, e o fogo se espalha pelo mato em volta.
  - Na poça, vira névoa.
  - No gelo, vira poça.
- 💧 **Água** apaga as chamas.
- ❄️ **Gelo** congela a poça e o rio. A água congelada vira chão comum, sem custo extra e sem Encharcado.
- 🌪️ **Vento** leva a névoa e as chamas.
- ⚡ **Relâmpago** na água: a descarga corre por toda a água ligada e fere os inimigos que estão nela.
- 💥 **Empurrão**:
  - Contra casa ou pedra, dá dano.
  - Contra o abismo, também dá dano, e a pessoa se segura na beirada.

## Quando o terreno não vale

- Nas masmorras, as estruturas não existem, porque o mapa é outro. As marcas de magia valem.
- Enquanto uma magia que troca o cenário estiver ligada (Mundo do Glamour, Unopening Red Room), o terreno inteiro fica desligado.
