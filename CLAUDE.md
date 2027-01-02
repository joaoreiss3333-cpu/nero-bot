# Nero Bot

Bot de RPG para Discord inspirado em Black Clover, com um site que sobe junto (localhost:3000). Node.js + discord.js.
Converse em português, de forma simples: quem programa aqui está aprendendo.

## Onde fica cada coisa
- `index.js`: liga o bot e o site. `deploy-commands.js`: registra os comandos no Discord. `atualizador.js`: mantém o bot oficial atualizado.
- `commands/`: um arquivo por comando.
- `src/combat/`: regras do jogo (magias em `abilities.js`, números em `config.js`, batalha em `battle.js`).
- `src/combat/terreno*.js`: estruturas do cenário (árvore, casa, água...) e marcas que as magias deixam no chão (guia em `docs/terreno.md`).
- `src/web/` e `site/`: o site. `site/emojis.js` troca sozinho, na página toda, o emoji comum pelo desenho de `assets/emojis`. `assets/`: imagens e GIFs.
- `src/merits/`, `commands/esquadrao.js` e `commands/cavaleiro.js` (jogadores) e `commands/estrelas.js` (staff): Estrelas dos Esquadrões e ranks dos Cavaleiros Mágicos (`ranks.js`; guia em `docs/estrelas.md`).
- `src/missions/`, `commands/missoes.js`, `commands/falar.js`, `commands/missaoadm.js`, `site/estudio.js`: missões e o Estúdio de Missões, onde a staff cria as missões no site (guia em `docs/missoes.md`) e as missões diárias/semanais (`src/missions/quests*.js`, só dados). `data/missoes.json` guarda tudo (fora do Git).
- `src/viagem/`, `commands/viajar.js` e `commands/viajaradm.js`: lugares do mapa, tempos e cargos de lugar; cada jogador só vê os canais de onde está, e o CT de cada esquadrão só aparece para quem é dele (guia em `docs/viagem.md`).
- `src/nomes.js`: acha cargo ou canal pelo nome (ignora emoji, enfeite e letra diferente) e diz quais cargos o bot nunca entrega.
- `src/combat/grimoires.js`: grimórios e raridades. `EVOLUTIONS` são os que evoluem com a linhagem (Fogo + Vermillion = Fogo Vermillion; Água + Silva = Água Silva; épicos): não são sorteados, tomam o lugar do comum e voltam a ele se a pessoa perder a linhagem.
- `src/combat/segundoGrimorio.js`: segundo grimório (Comida = Algodão + Anão no nível 30): não é sorteado nem toma o lugar do principal, vira uma aba na árvore do site. As magias dele usam `segundo: '<id>'`.
- `src/boosts.js`: recompensas automáticas de boost do servidor (prêmios em `NIVEIS`); o painel do canal se atualiza com `node ferramentas/painel-boost.js`.
- `src/registro.js`: Sem Registro/Registrado e a conferência dos cargos de cada pessoa. `src/separadores.js`: as linhas que separam os grupos de cargos; todo jogador recebe todas (para um grupo novo, a staff só põe um separador na lista).
- `src/avisos.js` e `commands/painelavisos.js` (staff): canal de notificações, com um botão para cada cargo de aviso. Banner opcional em `assets/avisos/banner.jpg`.
- `src/canais.js` e `commands/arrumarcanais.js` (staff): canais onde só a staff e os bots escrevem (lista em `FECHADOS`). O cargo "Staff" também escreve em Parcerias e no Avaliar-Ficha, e só Dono, Admin, "Staff" e os bots enxergam o Avaliar-Ficha. A cópia para desfazer fica em `data/permissoes-canais.json`.
- `ferramentas/teste-*.js`: testes. `ferramentas/discord-falso.js` imita o Discord para testar cargos, canais e botões sem ligar o bot.
- `data/` (fichas dos jogadores) e `.env` (senhas) ficam fora do Git. Nunca faça commit deles nem mostre o token. O repositório é público.

## Rodar
- O bot oficial roda só no computador de João, com `npm run auto` (`atualizador.js`): ele puxa a `main`, reinicia o bot e volta atrás se a versão nova não ligar.
- No computador de João, para "ligar o bot", rode `npm run auto` direto em segundo plano, sem explorar o projeto antes, e espere a linha "Online como ...".
- Nos outros computadores, **não ligue o bot** (`npm start`, `npm run auto`) nem rode `npm run deploy`: duas cópias no mesmo token quebram os comandos. O atualizador registra os comandos sozinho.

## Trabalho em grupo
- Antes de começar, atualize a `main` (`git pull`).
- Não há bot de teste: o que for enviado para a `main` vai direto para os jogadores em cerca de um minuto. Só faça commit e push quando a pessoa pedir para enviar.
- Antes de enviar, confira que o código carrega: `node -e "require('fs').readdirSync('commands').forEach(f=>require('./commands/'+f))"`. Teste a regra que mudou com um script curto sempre que der.
- Se o push for recusado, junte as novidades (`git pull --rebase`) e confira de novo. Nunca use `push --force`.
- Para desfazer algo que já foi enviado, use `git revert`.
- Mudança no formato das fichas precisa continuar lendo as fichas antigas.
- Não invente sistemas que ainda não foram definidos (traços, especial de demônio do trevo de 5 folhas, roupas, lojas novas, coleta em canais sem tabela). Pergunte.

## Regras do jogo
- **Descrição de magia** (`description`): 1 a 2 frases, um resumo do texto de história que a pessoa mandou + o que a magia faz. Sem o texto, peça; não invente história.
- **Ação bônus é suplementar** (cura, buff, teleporte próprio, suporte). Magia que fere, prende ou empurra o inimigo gasta o ataque (`usesAttack: true`). Exceção: invocações são bônus.
- **Invocações** têm vida e ficam até serem destruídas. Tamanho segue o texto: normal 1×1, grande 2×2, gigante 3×3 (`summon.size`). Cada uma tem ícone em `assets/summons`.
- **Transporte** (veículo, nuvem, montaria) é magia ativa com casas extras por alguns turnos (`active: { turns, mods: { moveDelta } }`), não teleporte.
- **Efeitos** são poucos e genéricos (só debuffs). Buff é magia ativa (`active` / `requiresActive`), único de cada magia.
- **Atributo da magia** (`attribute`, um só): dano puro `magiaAtaque`; prender/travar, mesmo com dano, `magiaRestricao`; dano por turno `magiaMaldicao`; invocação, objeto ou veículo `magiaCriacao`; buff no corpo ou teleporte `magiaReforco`; cura/mana `magiaCura`; bloqueio, captura ou reflexo `magiaDefesa`; esquivas sem atributo.
- **Atributos crescem a cada ponto.** Sem degraus do tipo "a partir de 60 pontos". Valor inteiro (turnos, quantidade) vira chance que cresce.
- **Força** só aumenta o dano de golpes físicos (`attribute: 'forca'`). Armas Brancas vale para armas.
- **Árvore do grimório:** 8 a 11 nós (magias + ranks), no máximo 4 por linha e 7 linhas, com a última compra entre os níveis 40 e 46. As ramificações variam; o tamanho e a posição são iguais em todas (molde em `site/arvore-layout.js`). Confira com `node ferramentas/teste-arvores.js`. Com 7 magias ou mais, sem ranks. Antes de tirar um rank, confira se alguém já comprou.
- **Itens** são só um algo a mais, em %, nunca em pontos nem muito fortes.
- **Itens de masmorra:** cada masmorra tem material só dela (`theme`: um comum em todo baú e o troféu do chefe), que não pode cair em nenhuma outra. Receita forte mistura materiais de várias masmorras, inclusive das de nível baixo; equipamento épico ou lendário só se fabrica (nunca cai pronto), e os mais simples caem muito raramente. Masmorra nova segue isso.
- **Balanceamento** (revisão geral feita em 24/12/2026, números em `config.js`): dano, cura e bloqueio = (base + atributo × peso) × raridade. O peso sai da própria base, então magia do fim da árvore precisa de base maior (início ~10, fim ~28) e mais mana. Buff de dano é em % (`damagePct`), nunca fixo. Teto de atributo: 50. A árvore inteira custa no máximo 50 pontos. Magia que anula ou devolve golpe precisa de recarga.

## Arte
- GIF novo: confira o tamanho antes de copiar para `assets/gifs`. O Discord limita a 10 MB.
- Emoji padrão novo no código precisa de um desenho em `assets/emojis`. Magia nova pode precisar de ícone em `site/img/magias/<id>.png`.
- Qualquer pessoa do grupo pode gerar arte: `node ferramentas/gerar-arte.js <saida.png> "<pedido>" [exemplos...]` usa o Codex da própria pessoa (extensão do ChatGPT no VS Code, com login). Mostre a imagem antes de usar. Sem o Codex, escreva o pedido para ela colar no ChatGPT.
- Estilo: traço de mangá de Black Clover, contorno preto grosso, cores fortes, detalhes em ouro velho, fundo transparente, sem texto. Exemplos em `site/img/perfil`.
- Vestimentas (camisa, calça, calçado): pode desenhar, um arquivo por peça em `assets/roupas/<id>.png`. A peça só vira item do jogo (atributos, preço, como conseguir) quando João definir.
- Os geradores em lote (árvores, emojis, trevos) continuam no computador de João.
