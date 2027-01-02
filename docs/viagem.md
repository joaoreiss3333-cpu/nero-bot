# Viagens pelo mapa

Cada jogador só enxerga os canais de RP do lugar onde está. Para mudar de lugar, usa `/viajar`.

## Para os jogadores
1. `/viajar` mostra os destinos, do mais perto ao mais longe, com o tempo de cada um.
2. Depois de escolher o destino, a pessoa escolhe como ir: a pé, de Vassoura Mágica ou com uma magia de transporte que já aprendeu.
3. Vassoura e magias levam mais gente. Quem vai usar escolhe as pessoas, e cada uma aceita ou recusa num convite que aparece no canal (vale 2 minutos).
4. Durante o caminho, ela só vê o canal do caminho daquele destino. Na chegada, o canal troca sozinho.

- Só dá para levar quem está no mesmo lugar, livre (sem viagem, batalha ou masmorra) e com o que o reino de destino pede.
- Quem foi convidado não precisa ter vassoura nem magia. O grupo parte e chega junto.
- Todo mundo começa na **Capital Clover** quando a ficha é aprovada.
- Não dá para partir no meio de uma batalha ou de uma masmorra.
- A **Vassoura Mágica** vem para cada candidato que chega ao fim do Exame de Admissão completo.
- Se o bot reiniciar no meio de uma viagem, ela continua de onde estava.

| Transporte | Pessoas (contando quem usa) |
|---|---|
| A pé | 1 |
| Vassoura Mágica | 2 |
| Nuvem de Pétala de Cerejeira | 2 |
| Bolha Onírica do Viajante | 3 |
| Salamandra | 3 |
| Carruagem de Aço | 4 |
| Arca do Vento Celestial | 5 |
| Locomotiva do Vigário | 5 |
| Berço do Dragão do Mar | 6 |
| Fallen Angel Gate | 10 |

| Reino | O que pede |
|---|---|
| Heart | Passaporte do Reino Heart |
| Diamond | Pele de Mana |
| Spade | Zona de Mana |

Esses três ainda não têm um jeito de conseguir no jogo. Quando o sistema de cada um existir, ele só precisa chamar `darAcesso(profile, 'passaporte_heart' | 'pele_mana' | 'zona_mana')`, de `src/viagem/viagem.js`, e salvar a ficha.

### CTs dos esquadrões
Cada esquadrão tem o CT dele no mapa. Qualquer um pode visitar o CT de qualquer esquadrão.

## Para a staff
- `/viajaradm mover jogador lugar`: leva alguém para um lugar na hora (cancela a viagem em andamento). Escreva no campo `lugar` para procurar.
- `/viajaradm acesso jogador qual ter`: dá ou tira o passaporte, a Pele de Mana ou a Zona de Mana.
- Só donos, administradores e moderadores veem todos os canais do mapa. Os outros cargos da staff viajam como todo mundo.

## Como mudar os números
Tudo fica em `src/viagem/lugares.js`:
- `pos` de cada lugar é a posição no mapa; a distância entre dois lugares dá o tempo.
- `TEMPO` tem o tempo base, o tempo por distância, o mínimo e o máximo.
- `VASSOURA` e `MAGIAS` têm a fração do tempo a pé de cada jeito (0,65 = 35% mais rápido) e as `vagas` (quantas pessoas cabem, contando quem usa).

## Canais e cargos
A ficha do jogador é quem manda (`lugar` e `viagem`); os cargos "Em X" e "Caminho X" só espelham a ficha. O bot corrige os cargos quando liga e a cada `/viajar`, então não adianta trocar o cargo à mão: use `/viajaradm mover`.

As permissões dos canais são feitas por `node ferramentas/permissoes-viagem.js`: sem nada, só mostra o plano; com `--aplicar`, guarda uma cópia do que havia e aplica; com `--desfazer`, devolve a cópia. Canal novo no mapa: rode de novo com `--aplicar`; ele entra na cópia sem trocar o que já estava guardado. O `--desfazer` devolve as permissões inteiras: se a staff usou o `/arrumarcanais` depois da cópia, use o comando de novo em seguida.

Nos canais dos CTs, só o cargo "Em" daquele CT, a staff e os bots enxergam: o cargo do esquadrão, o do capitão e o do vice perdem o "Ver canal", senão veriam o CT de qualquer lugar. Sala de CT que o esquadrão já não via (ex.: só do capitão) fica como está, e o programa lista quais são.

O Exame de Cavaleiro e os canais fora do RP não fazem parte do mapa.
