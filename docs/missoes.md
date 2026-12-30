# Missões: guia do Estúdio

As missões de história são criadas **no site**, em `#/estudio` (só aparece para quem tem a permissão de gerenciar o servidor). Nada de código: a missão é um caminho de etapas e o bot joga sozinho.
O link sai com `/missaoadm estudio`.

## Como fazer uma missão (passo a passo)

1. **NPCs** (aba NPCs): crie quem vai falar. Preencha só os campos (personalidade, jeito de falar, o que sabe). Escreva 3 a 6 falas de reserva: elas são o que o NPC diz quando não há IA.
2. **Inimigos** (aba Inimigos): só se a missão tiver luta. Escolha nível e papel (`combate`, `elite`, `boss`): a vida e o dano saem da régua do jogo. O **tamanho** (1×1, 2×2 ou 3×3) é só o espaço que ele ocupa no mapa, como nas invocações grandes. Para um cavaleiro, escolha também o **grimório**: ele passa a usar só as magias de ataque (gastando mana), sem o golpe comum. Quais ele sabe depende do **nível**: as mesmas que um jogador daquele nível poderia aprender (as que prendem ou atordoam sem chance de falhar, só o `boss`).
   Sem grimório, dá para marcar **Golpe especial** (nome, alcance, recarga, efeito e área): ele usa sempre que a recarga acaba. O dano sai do nível e do papel, e cai se o golpe tiver alcance, efeito ou área (`src/missions/especial.js`).
3. **Missões → Nova missão**: preencha o nome, a descrição (só o que o jogador sabe **ao aceitar**, nunca o final), categoria, rank, nível e recompensa.
4. **Etapas**: adicione os blocos na ordem e diga, em cada um, para onde vai depois. Os erros aparecem na hora, em vermelho, na etapa certa.
5. **▶ Testar**: joga a missão no próprio site, sem gastar nada.
6. **Publicar**: vira uma versão (v1, v2...). Quem já começou termina na versão em que começou.

O rascunho salva sozinho. Se duas pessoas editarem a mesma missão, aparece o aviso "Manter o meu / Abrir o salvo".

## Etapas

| Etapa | O jogador faz | Vai para |
|---|---|---|
| 📖 Narração | nada: o bot narra e segue. Pode dar itens (ficam na **bolsa da missão**) | `proxima` |
| 💬 Conversa | clica em **Falar com…** e usa `/falar`. *Livre*: N trocas; *Ouvir*: N trocas com cada NPC; *Objetivo*: convencer o NPC | `proxima` |
| 🧭 Ir até | escreve uma mensagem no canal pedido (vale como "cheguei"). Pode ter prazo | `proxima`, `falha` (só com prazo) |
| 📦 Entrega | botão **Entregar** (tira da bolsa da missão primeiro, depois da mochila) | `proxima` |
| ⚔️ Combate | botão **Enfrentar**: batalha de verdade, o grupo todo luta junto | `proxima` (vitória), `falha` (derrota; sem nada = falha a missão) |
| 🗳️ Decisão | vota nos botões (maioria; empate: quem aceitou a missão decide). Cada opção pode mudar a recompensa em % | cada opção tem o seu destino |

Destinos especiais: **CONCLUIR** (paga a recompensa) e **FALHAR**.
Regras do caminho: toda etapa tem de ser alcançada, **sem voltas** (sem ciclos) e algum caminho tem de chegar a CONCLUIR.

## Conversa com objetivo (convencer alguém)

- Diga em português o que o jogador precisa fazer (`criterio`) e o que é proibido.
- Preencha as **palavras-chave** (só o começo da palavra: `desculp` pega "desculpa", "desculpe"...). Elas valem quando a IA está desligada.
- Recomendado: **ao esgotar as tentativas, a conversa passa** e **violar conta como tentativa**. Conversa não deve falhar a missão.
- Violar pode levar a uma luta: crie a etapa de Combate e escolha-a no campo "Luta que começa".

## IA dos NPCs

Funciona sem nenhuma chave (usa as falas de reserva e as palavras-chave). Para ligar, ponha no `.env` qualquer uma: `DEEPSEEK_API_KEY`, `TOGETHER_API_KEY` ou `GROQ_API_KEY` (tenta nessa ordem). A IA só dá a fala; **quem anda a missão é o motor**, com a decisão de um "juiz" separado.

## Onde se pega a missão

No Estúdio, em "A missão" → **Onde se pega**:

- **No painel /missoes:** aparece na aba História/Eventos, em qualquer canal.
- **Com um NPC, num lugar do mapa:** você escolhe o **canal** (ex.: vilarejo Hage) e o **NPC** (ex.: o padre). O jogador vai até o canal e usa `/procurar`; o NPC oferece (o texto "O que o NPC diz ao oferecer" ou, se vazio, a descrição). Serve para missões de quem ainda não tem esquadrão, mas quem tem também pode pegar.
- **No mural do CT de um esquadrão:** só integrantes do esquadrão veem e pegam, no canal do CT, com `/procurar`. Dá para deixar para todos os esquadrões (cada um no seu mural) ou para um esquadrão só.
  - A staff registra o canal do mural com `/missaoadm mural` (esquadrão + canal; sem canal, tira o mural). Cada esquadrão tem um canal só.
  - Qualquer integrante pode aceitar, sozinho ou em party (só entram na party quem for do esquadrão). A missão é **de cada um**: quando um conclui, ela continua aberta para os outros.
  - **Patente:** o rank de Cavaleiro Mágico limita as missões: Júnior pega D e C, Intermediário até B, Sênior até A, Grão Cavaleiro Mágico e Rei Mago até S. Vale para cada membro da party. A regra está em `src/merits/ranks.js` (ver `docs/estrelas.md`).
  - **Estrelas:** as do mural vão para o esquadrão e também para cada participante.

## Missões diárias e semanais

Não passam pelo Estúdio: são só dados em `src/missions/quests-config.js` (11 diárias, 12 semanais). Para criar uma nova, copie uma linha do catálogo e troque o id, o texto, a métrica e o alvo.

- Cada jogador recebe **3 diárias e 3 semanais** sorteadas e que não mudam até virar o período (meia-noite de São Paulo; a semana vai de domingo a sábado).
- O progresso vem sozinho das atividades: coletar, pescar, caçar, criar, vender, comprar, comer, masmorra, duelo e missão do Estúdio. A mesma ação nunca conta duas vezes.
- Aba **Diárias** e **Semanais** no `/missoes`, com botão **Resgatar**. O que não for resgatado até virar o período se perde.
- Duelo (PvP) só conta com 2 rodadas ou mais, e o mesmo adversário vale no máximo 2 vezes por dia.
- Recompensa (`RECOMPENSA` no mesmo arquivo) é **provisória**: diária 4 XP × nível (mínimo 40) + 20 moedas, semanal 15 XP × nível (mínimo 150) + 90 moedas.
- Teste: `node ferramentas/teste-quests.js`.

## Comandos

- Jogador: `/missoes` (painel: História, Eventos, Diárias, Semanais, Em andamento), `/procurar` (missões do canal onde está), `/falar`.
- Staff (`/missaoadm`): `estudio` (link), `mural` (canal do mural de cada esquadrão), `evento` (abre/fecha uma missão de categoria Evento), `ativas`, `concluir`, `encerrar`, `liberar` (deixa repetir).
- Party: o **líder** aceita e o grupo todo entra junto. Quem entrar na party depois pode entrar na missão pela aba Em andamento.

## Por baixo (para quem for mexer no código)

- `src/missions/regras.js`: o motor puro (sem Discord). `validador.js`: confere a missão. `runtime.js`: liga ao Discord, grava e paga. `ia.js`: NPC e juiz. `store.js`: tudo em `data/missoes.json` (fora do Git).
- `src/web/estudio.js` (API) e `site/estudio.js` (tela). O servidor barra quem não é da staff; o botão no site é só vitrine.
- Testes: `node ferramentas/teste-missoes.js`, `teste-missoes-runtime.js`, `teste-estudio.js`, `teste-quests.js` e `teste-origem.js` (nenhum toca nas fichas reais).
- Os números de recompensa por rank (`FAIXA_DO_RANK` em `tipos.js`) são **provisórios**; fora da faixa só avisa. Balanceamento fica para a revisão geral.
- **Estrelas do esquadrão** (`recompensa.estrelas`, opcional, só do rank C para cima): ao concluir, vão para o esquadrão de quem aceitou a missão. Missão comum dá uma vez por esquadrão; a repetível, a cada conclusão. Precisa de temporada ativa.
- O `/resetar` não mexe nas missões do jogador.
