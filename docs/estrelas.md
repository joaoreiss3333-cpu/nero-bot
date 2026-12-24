# Estrelas dos Esquadrões

Como em Black Clover, cada esquadrão ganha **estrelas** pelos seus feitos: são o prestígio coletivo do esquadrão. Elas não dão nenhuma vantagem de combate.

## Para os jogadores
- `/esquadrao`: ranking da temporada, página de cada esquadrão (integrantes, capitão, vice, conquistas, últimas atividades), histórico e temporadas. Tudo é navegado por botões, que não expiram.
- `/esquadrao esquadrao:<nome>`: vai direto para a página daquele esquadrão.
- `/cavaleiro [jogador]`: o rank de Cavaleiro Mágico, as estrelas e o esquadrão de uma pessoa, e quanto falta para subir.

## Ranks dos Cavaleiros Mágicos
Cada pessoa tem as próprias estrelas, separadas das do esquadrão. Elas vêm **só das missões do mural** do esquadrão que têm estrelas: o esquadrão ganha uma vez por missão, e **cada participante** também ganha a mesma quantidade (uma vez por missão; na repetível, a cada conclusão). Não dependem de temporada e nunca zeram.

| Rank | Estrelas (5ª → 1ª Classe) | Missões do mural |
|---|---|---|
| Júnior | 0 · 5 · 12 · 20 · 30 | D e C |
| Intermediário | 40 · 60 · 85 · 115 · 150 | até B |
| Sênior | 190 · 235 · 285 · 340 · 400 | até A |
| Grão Cavaleiro Mágico | 500 + nomeação da staff | até S |
| Rei Mago | escolhido pela staff (um só) | até S |

Até Sênior 1ª Classe a subida é automática. Os números são provisórios e ficam em `src/merits/ranks.js`. O rank não vira cargo no Discord.

Staff:
- `/estrelas cavaleiro estrelas jogador quantidade justificativa`: dá (ou tira, com número negativo) estrelas pessoais.
- `/estrelas cavaleiro titulo jogador titulo`: nomeia Grão Cavaleiro Mágico ou Rei Mago, ou tira o título.

O `/estrelas` (abaixo) fica escondido de quem não tem "Gerenciar Servidor". Se configurarem um cargo de staff, liberem o comando para ele em **Configurações do servidor → Integrações → (o bot) → /estrelas**.

## Primeira configuração (quem tem "Gerenciar Servidor")
1. No Developer Portal do bot, em **Bot → Privileged Gateway Intents**, ligue a **Server Members Intent**. Sem ela, o painel funciona, mas não mostra os integrantes.
2. Para cada esquadrão: `/estrelas configurar esquadrao esquadrao:<nome> cargo:@Cargo capitao:@Capitão vice:@Vice`.
   O capitão é quem tem o cargo do esquadrão **e** o cargo de capitão. Serve tanto um cargo "Capitão" geral quanto um por esquadrão.
3. Opcional: `/estrelas configurar staff cargo:@Staff` deixa um cargo de staff cuidar das estrelas e das temporadas.
4. Opcional: `/estrelas configurar titulo texto:...` define o título cosmético do vencedor (padrão: "Campeão da temporada").
5. `/estrelas temporada iniciar nome:...` abre a primeira temporada. Sem temporada ativa, não dá para dar estrelas.

`/estrelas configurar ver` mostra tudo o que está configurado.

## Colocar alguém num esquadrão (staff)
`/setaresquadrao jogador esquadrao [posto]`: dá os cargos do esquadrão e tira os do antigo. `posto` pode ser integrante, vice-capitão ou capitão. Com `esquadrao:Nenhum`, a pessoa sai. As estrelas pessoais continuam com ela.

## Dar e tirar estrelas (staff)
- `/estrelas adicionar esquadrao justificativa [atividade] [quantidade] [participantes] [codigo]`
  - Com `atividade`, o valor vem da tabela. Quando a atividade tem faixa (ex.: 3 a 5), informe a `quantidade`.
  - `participantes`: mencione quem participou. Só fica registrado: não dá estrelas pessoais (para isso, `/estrelas cavaleiro estrelas`).
  - `codigo` (ex.: `missao-42`): o mesmo código não dá estrelas duas vezes ao mesmo esquadrão.
- `/estrelas remover esquadrao justificativa [quantidade] [corrige]`
  - `corrige:<número do registro>` desfaz um registro errado da temporada atual. O original continua no histórico, marcado como corrigido.
- `/estrelas historico [esquadrao]`: todos os registros, com responsável, data e participantes.

Toda mudança pede confirmação por botão, e só quem pediu pode confirmar. Nenhum registro é apagado.

## Tabela de valores (padrão)
| Atividade | Estrelas |
|---|---:|
| Missão fácil | 3 |
| Missão média | 6 |
| Missão difícil | 10 |
| Missão especial | 15 |
| Participação em evento oficial | 3 a 5 |
| Conclusão de objetivo de evento | 5 a 10 |
| Feito extraordinário | 10 a 15 |

Para mudar: `/estrelas configurar valor atividade minimo [maximo]`.

## Temporadas
- `/estrelas temporada encerrar`: guarda para sempre a classificação final e o vencedor (empate em 1º registra todos; ninguém pontuando = sem vencedor).
- O ranking histórico soma todas as temporadas e nunca é zerado.
- O total pode ficar negativo (como os Touros Negros no começo da história): `remover` pode passar de zero.

## Emblemas
A página de cada esquadrão mostra o emblema de `assets/esquadroes/<id>.png` (ex.: `touros_negros.png`, `reis_leoes_carmesins.png`).
Essa pasta fica **fora do Git** (são artes do anime e o repositório é público): os arquivos são copiados à mão para o
computador que hospeda o bot. Sem a imagem, aparece o ícone do cargo no Discord, se houver.

## Onde ficam os dados
`data/meritos.json` (fora do Git). O placar é sempre a soma dos registros, então o ranking e o histórico nunca ficam diferentes.
