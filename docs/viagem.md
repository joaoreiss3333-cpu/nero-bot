# Viagens pelo mapa

Cada jogador só enxerga os canais de RP do lugar onde está. Para mudar de lugar, usa `/viajar`.

## Para os jogadores
1. `/viajar` mostra os destinos, do mais perto ao mais longe, com o tempo de cada um.
2. Depois de escolher o destino, a pessoa escolhe como ir: a pé, de Vassoura Mágica ou com uma magia de transporte que já aprendeu.
3. Durante o caminho, ela só vê o canal do caminho daquele destino. Na chegada, o canal troca sozinho.

- Todo mundo começa na **Capital Clover** quando a ficha é aprovada.
- Não dá para partir no meio de uma batalha ou de uma masmorra.
- A **Vassoura Mágica** vem para cada candidato que chega ao fim do Exame de Admissão completo.
- Se o bot reiniciar no meio de uma viagem, ela continua de onde estava.

| Reino | O que pede |
|---|---|
| Heart | Passaporte do Reino Heart |
| Diamond | Pele de Mana |
| Spade | Zona de Mana |

Esses três ainda não têm um jeito de conseguir no jogo. Quando o sistema de cada um existir, ele só precisa chamar `darAcesso(profile, 'passaporte_heart' | 'pele_mana' | 'zona_mana')`, de `src/viagem/viagem.js`, e salvar a ficha.

## Para a staff
- `/viajaradm mover jogador lugar`: leva alguém para um lugar na hora (cancela a viagem em andamento).
- `/viajaradm acesso jogador qual ter`: dá ou tira o passaporte, a Pele de Mana ou a Zona de Mana.
- Só donos, administradores e moderadores veem todos os canais do mapa. Os outros cargos da staff viajam como todo mundo.

## Como mudar os números
Tudo fica em `src/viagem/lugares.js`:
- `pos` de cada lugar é a posição no mapa; a distância entre dois lugares dá o tempo.
- `TEMPO` tem o tempo base, o tempo por distância, o mínimo e o máximo.
- `VASSOURA` e `MAGIAS` têm a fração do tempo a pé de cada jeito (0,65 = 35% mais rápido).

## Canais e cargos
A ficha do jogador é quem manda (`lugar` e `viagem`); os cargos "Em X" e "Caminho X" só espelham a ficha. O bot corrige os cargos quando liga e a cada `/viajar`, então não adianta trocar o cargo à mão: use `/viajaradm mover`.

As permissões dos canais são feitas por `node ferramentas/permissoes-viagem.js`: sem nada, só mostra o plano; com `--aplicar`, guarda uma cópia do que havia e aplica; com `--desfazer`, devolve a cópia. Canal novo no mapa: rode de novo com `--aplicar`.

As bases dos esquadrões (por enquanto, até terem cargos e canais de caminho), o Exame de Cavaleiro e os canais fora do RP não fazem parte do mapa.
