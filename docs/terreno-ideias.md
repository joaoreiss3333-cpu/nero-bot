# Terreno e estruturas: proposta

Proposta para deixar o mapa interativo. Nada disso foi feito ainda: é a lista para aprovar.
Os números são provisórios (ficam para a revisão geral de balanceamento).

## Estruturas do cenário

Ficam onde a arte de cada cenário mostra. Ícone pequeno e quase transparente desenhado em cima da casa.

| Estrutura | Regra |
|---|---|
| 🌳 Árvore | Quem fica nela ganha **+esquiva** (cobertura). **Subir** gasta a ação bônus. Fogo queima a árvore. |
| 🏠 Casa / muro | **Bloqueia** a passagem e as magias em linha. Tem vida e pode ser quebrada. Dá para **subir no telhado** (ação bônus). |
| 🪨 Pedra / pilar | Bloqueia a passagem. Dá para **subir** (ação bônus). |
| 📦 Móveis / caixotes | Cenários fechados (taverna, refeitório). Cobertura fraca (+esquiva), quebra fácil. |
| 🌊 Água rasa | Quem pisa fica **Encharcado**. Andar nela custa 2 casas. |
| 🌾 Mato alto | Quem está dentro só pode ser mirado de perto. Pega fogo e o fogo espalha. |
| 🌋 Lava | **Queimadura** em quem pisa. |
| ❄️ Chão de gelo | Quem anda nele escorrega 1 casa a mais. |
| 🏜️ Areia movediça | **Lentidão** em quem pisa. |
| 🕳️ Beirada / abismo | Quem for empurrado para dentro leva dano grande e volta para a casa livre mais perto. |

**Subir (árvore, telhado, pedra):** gasta a ação bônus. Lá em cima: **+1 de alcance** em magias e golpes à distância.
Quem é empurrado, ou quando a estrutura quebra, cai e leva um dano pequeno.

**Empurrão contra estrutura:** quem bate em muro, pedra ou árvore leva dano extra.

## Marcas que as magias deixam no chão

Ficam por alguns turnos (2 ou 3). Quem entra na casa ou começa o turno nela recebe o efeito.

| Marca | Efeito |
|---|---|
| 💧 Poça | Encharcado |
| 🔥 Chamas | Queimadura |
| 🧊 Gelo | Escorrega 1 casa a mais |
| 🌿 Emaranhado (raízes, vinhas, teia, roseiras) | Preso ao entrar |
| 🦔 Espinhos | Sangramento ao entrar |
| 🌫️ Névoa (fumaça, pétalas, névoa) | Quem está dentro só pode ser mirado de perto |
| ☠️ Gás venenoso | Envenenado |
| ⚡ Chão carregado | Dano pequeno ao entrar |
| 🪨 Escombros | Andar custa 2 casas |

Outros marcadores da lista:
- 💥 **quebra estruturas** na área (árvores, móveis, muros)
- 👻 **atravessa estruturas** (não é bloqueada por muro)
- 🧹 **limpa marcas** de magia na área

## Combinações

- ⚡ Relâmpago em 💧 Poça ou 🌊 água: a descarga corre a poça toda e acerta todo mundo nela.
- 🔥 Fogo em 💧 Poça: vira 🌫️ Névoa (vapor).
- ❄️ Gelo em 💧 Poça: vira 🧊 Gelo.
- 🔥 Fogo em 🧊 Gelo: vira 💧 Poça.
- 🔥 Fogo em 🌳 Árvore, 🌾 Mato ou 🌿 Emaranhado: queima e espalha 🔥 para as casas de mato vizinhas.
- 💧 Água em 🔥 Chamas: apaga.
- 🌪️ Vento: espalha a 🌫️ Névoa e apaga 🔥 Chamas.
- ✨ Luz forte: dissipa a 🌫️ Névoa.

## As magias (86 que pegam mais de uma casa)

Formato: **área** = raio em volta de você, **explosão** = raio em volta da casa mirada, **linha**, **cone**.
Nas linhas e cones, a marca fica no rastro (as casas que a magia pegou).

### Água
- Esferas de Água do Dragão do Mar (explosão 1): 💧 Poça
- Lança de Água (linha): 💧 Poça
- Martelo do Deus do Mar (explosão 1): 💧 Poça + 💥
- Projétil de Água Benta (linha): 💧 Poça
- Serpente Marinha Que Negocia a Morte (explosão 1): 💧 Poça

### Aço
- Lança Espiral Flamejante (linha): 💥 ("perfura blocos grossos")
- Lança Espiral Impetuosa (linha): nada

### Anti Magia
- Corte Negro (linha): 💥 + 🧹 (corta proteções mágicas)
- Divisor Negro (cone): 🧹
- Estocada do Touro (linha): 💥

### Árvore do Mundo
- Descida da Árvore Mágica (área 4): 🌿 Emaranhado (as raízes)
- Grande Árvore Mistilteinn (área 5): cria uma 🌳 Árvore de verdade no mapa (estrutura temporária)

### Cerejeira
- Dança das Belas Lâminas de Cerejeira (cone): nada
- Tempestade Mágica de Pétalas de Cerejeira (área 5): 🌫️ Névoa

### Corte
- Foice da Morte (linha): 💥 ("parte rocha")
- Foice da Morte: Corte da Insanidade (cone): nada
- Foice Giratória da Morte (linha): 💥 (só árvores e móveis)

### Escuridão
- Corte da Escuridão Imbuído em Trevas (linha): nada
- Corte Dimensional Imbuído em Trevas (linha): 👻
- Corte Selvagem Imbuído em Trevas (cone): nada
- Lâmina Negra Imbuída em Trevas (linha): nada

### Espaço
- Archangel Destruction (explosão 2): 💥 + 🧹 (engole tudo)
- Myriad Black (explosão 1): 👻 (balas saem de portais)
- Unopening Red Room (mapa todo): troca o cenário, então as estruturas somem enquanto durar

### Espelho
- Raio Refletido (linha): nada
- Raio de Reflexão Grande (linha): nada
- Refrão de Reflexão (explosão 1): nada
- Refrão de Reflexão Dupla (explosão 1): nada
- Refrão de Reflexão Grande (área 4): 💥 ("destroem tudo entre eles")

### Estelar
- Quartile Flagellum (cone): nada
- Quartile Hasta (linha): nada

### Fera
- Beast Magic: Whale (explosão 1): 💥 (esmaga)
- Ferrões do Porco-Espinho Demoníaco (área 3): 🦔 Espinhos (ficam fincados no chão)
- Rugido da Quimera (linha): nada

### Fios
- Rede de Fios (explosão 1): 🌿 Emaranhado (teia)

### Fogo
- Arremesso Caótico da Prisão da Morte (área 5): 🔥 Chamas em algumas casas sorteadas da área
- Bola de Fogo Explosiva (explosão 1): 🔥 Chamas
- Bola de Fogo Explosiva Gigantesca (explosão 3): 🔥 Chamas + 💥
- Chamas Espirais (cone): 🔥 Chamas
- Chamas Espiral Profundas (cone): 🔥 Chamas
- Cruz de Chamas Brilhante (explosão 1): 🔥 Chamas
- Leo Rugiens (explosão 2): 🔥 Chamas
- Purgatório de Calidus Brachium (explosão 2): 🔥 Chamas
- Rajada Explosiva de Bomba-Relógio (explosão 1): 🔥 Chamas + 💥
- Onda de Calor (área 2): seca tudo em volta (apaga 💧 Poça e 🧊 Gelo)
- Sopro da Salamandra (explosão 1): 🔥 Chamas

### Fumaça
- Rajada de Fumaça (cone): 🌫️ Névoa

### Gelo
- Agulha de Gelo (linha): 🧊 Gelo
- Bloco de Gelo de Jötunn (explosão 1): 🧊 Gelo, e o bloco fica no mapa como um muro de gelo por 2 turnos
- Execução Glacial (explosão 1): 🧊 Gelo
- Ponte de Sincelo (linha): 🧊 Gelo, e congela a água do caminho (dá para andar por cima)

### Gravidade
- Arremesso de Rocha (explosão 1): 🪨 Escombros
- Singularidade da Gravidade (explosão 2): 💥 + 🧹 (buraco negro)
- Tríade das Trevas (explosão 1): 🪨 Escombros

### Luz
- Chicote de Luz do Julgamento (cone): nada
- Espada de Luz Alongada (explosão 1): 💥 (só árvores e móveis)
- Flash Cortador dos Céus (explosão 1): nada
- Flechas do Julgamento (área 4): dissipa 🌫️ Névoa
- Luz de Avior (linha): 💥
- Raio do Castigo Divino (linha): 💥

### Maldição
- Vida Explosiva (explosão 1): nada

### Mercúrio
- Bala de Prata (cone): nada
- Chuva Prateada (área 3): 💥 ("rompem tudo no caminho")
- Lança Real Prateada Brilhante (linha): nada

### Névoa
- Mãos Espectrais Seladoras (explosão 1): 🌫️ Névoa
- Projéteis de Água Condensada (cone): 💧 Poça

### Pedra
- Chuva de Pedras (explosão 1): 🪨 Escombros

### Pintura
- Lindworm de Quatro Cabeças (cone): 🔥 Chamas e ☠️ Gás venenoso misturados no rastro
- Urro Vívido do Dragão Vouivre Fantasma (explosão 1): nada

### Plantas
- Flor de Canhão Mágico (explosão 1): 🌿 Emaranhado (vinhas)

### Relâmpago
- Apocalypra Astrauza (linha): ⚡ Chão carregado
- Ceranos (linha): ⚡ Chão carregado
- Navio de Batalha da Fênix do Trovão (linha): ⚡ Chão carregado + 💥
- Salim Crescente do Deus dos Raios (explosão 1): ⚡ Chão carregado

### Roseira
- Lança de Batalha Elegante de Fios Escarlate (linha): 🦔 Espinhos
- Paraíso de Rosa Azul (área 3): 🌿 Emaranhado (roseiras)

### Sangue
- Andaime de Sangue Fresco (área 4): o sangue cobre o chão. **Efeito a decidir** (ex.: Lentidão, ou deixar sem marca)

### Sonhos
- Mundo do Glamour (mapa todo): troca o cenário, então as estruturas somem enquanto durar

### Tempo
- Esferas do Tempo (cone): 👻 ("atravessam estruturas e paredes")

### Veneno
- Casa da Nuvem de Veneno (cone): ☠️ Gás venenoso, e destrói 🌳 árvores e 🌿 emaranhados ("corrói qualquer planta")

### Vento
- Foice da Lua Crescente (linha): 💥 (só árvores e móveis)
- Presa de Tornado (linha): 💥 + espalha 🌫️ Névoa e apaga 🔥 Chamas
- Arco Branco Veloz (explosão 1): nada

### Itens
- Bola de Fumaça (área 2): 🌫️ Névoa
