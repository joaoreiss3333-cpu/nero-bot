// Gera os cenários de luta (assets/cenarios/<id>.jpg) pelo Codex, 4 por vez. Pula os que já existem.
// Uso: node ferramentas/gerar-cenarios.js [id ou prefixo ...]   (sem nada: todos; ex.: hage_ aberto_floresta)
// Os PNG grandes ficam em <pasta temporária>/cenarios-png (para refazer sem gerar de novo) e viram JPG 1536x1024.
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { CANAIS, DIR } = require('../src/combat/cenarios');

const RAIZ = path.join(__dirname, '..');
const TEMP = path.join(process.env.CENARIOS_TEMP || os.tmpdir(), 'cenarios-png');
const PARALELO = 4;

const ESTILO = 'Battle map background for a tactical grid game. CAMERA: strictly orthographic TOP-DOWN, looking straight down at 90 degrees, exactly like a tabletop RPG battle map (Roll20 / Dungeondraft style). NO perspective, NO isometric, NO 3/4 angle, NO tilted view: you must NOT see the front or sides of anything. Buildings appear only as their roofs seen from directly above, walls only as thin top-view outlines with no facades, doors and windows drawn flat on the wall line, trees as round crowns seen from above, furniture, beds, tables and shelves seen from directly above, stairs as flat step stripes, water and floors perfectly flat. ART STYLE: Black Clover anime and manga: cel shading, clean hand-inked outlines, rich saturated colors with painterly texture, aged-gold accents, same art style as the reference images (but follow the layout of the described place, not the layout of the references). Fill the WHOLE image edge to edge with the place exactly as it really looks, rich in detail; terrain, roofs, trees, furniture and props are spread across the entire map. There is NO need for a big empty area in the middle: the place decides the layout. Any building or large structure must stay modest and pushed back toward the edges (together at most about a quarter of the map); the rest of the map is the ground/floor where the action happens, still full of detail. Keep the ground readable, without tiny extreme-contrast noise, because a pale grid and character tokens are drawn on top. Mid-to-dark values. Do NOT draw any clover or shamrock symbol, and no giant emblem or crest painted on the floor, unless the description explicitly asks for it (a tiny detail on a banner is the most that is allowed). STRICTLY no characters, no creatures, no text, no letters, no grid lines, no UI, no borders or frames.';

// O que pintar em cada lugar (baseado no anime). `in:` = interior visto de cima, sem o teto.
const LUGARES = {
  reino_castelo: 'The inner courtyard of a medieval fantasy kingdom royal castle: grey-blue stone paving with plain worn flagstones, tall castle walls and round towers at the edges, plain green banners, trimmed hedges, stone statues.',
  reino_praca: 'The central square of a medieval fantasy kingdom\'s capital: a round cobblestone plaza with a large carved stone fountain with clear water EXACTLY in the center of the map, cobblestone paths radiating from it, benches around the fountain, flower beds and a few trees, street lamps, and the roofs of white houses and small market awnings only along the outer edges.',
  reino_arena: 'The stone fighting arena of a medieval fantasy kingdom capital used for the Magic Knights Captains exam: a big circular sandy battle ring with a carved stone rim, cracked flagstones, torn tournament banners and spectator stands visible at the edges.',
  reino_enfermaria: 'in: the infirmary of a medieval fantasy kingdom: a bright stone hall with rows of white-sheeted beds, herb shelves, potion bottles, healing magic circles faintly drawn on the floor, wooden tables.',
  reino_biblioteca: 'in: a great library of a medieval fantasy kingdom: tall dark wooden bookshelves full of grimoires and scrolls along the walls, reading tables, a round green rug with a simple gold border, ladders, candle stands.',
  reino_mercado_negro: 'The black market of a medieval fantasy kingdom: a shady narrow plaza at night between crooked buildings, dim lanterns, stacked crates and barrels, covered stalls with shady goods, dark purple shadows.',
  reino_feira: 'The open-air fair of a medieval fantasy kingdom: a packed-earth square with colorful striped awnings and stalls of fruit, bread and cloth at the edges, crates, baskets, hanging bunting.',
  reino_loja: 'in: a magic item and potion shop: wooden floor, shelves with potions, scrolls and glowing trinkets along the walls, a long counter at the top edge, a round rug.',
  reino_taverna: 'in: a rustic wooden tavern: worn plank floor, barrels and kegs stacked along the walls, round wooden tables pushed to the sides, a long bar counter, a stone fireplace, mugs and candles.',
  reino_ferreiro: 'in: a blacksmith workshop: stone floor blackened with soot, a glowing forge and anvil in a corner, racks of swords and axes, a water barrel, coal piles, sparks and warm orange light.',

  aberto_floresta: 'A dense medieval fantasy kingdom forest seen from above: many big trees with thick leafy crowns filling most of the map, trunks and roots visible between them, winding dirt trails and small mossy gaps, ferns, mushrooms, fallen logs, rocks, streaks of sunlight.',
  aberto_riacho: 'A shallow stream crossing a grassy meadow: clear water running across the top and one corner, smooth stepping stones, wet pebbles, reeds.',
  aberto_campo: 'Wide open farmland fields: golden wheat and green crop rows at the edges, a dirt path crossing the open center, hay bales, wooden fences.',
  aberto_mina: 'in: an underground mine: packed dark rock floor with old mine cart rails, wooden support beams, glowing blue crystals in the rock walls, pickaxes and ore carts at the edges, lantern light.',
  aberto_montanha: 'A rocky mountain plateau: grey stone ground with patches of grass and snow, big boulders and cliffs at the edges, a few twisted pines, thin mist.',
  aberto_vulcao: 'The slopes of a volcano: black basalt ground with glowing orange lava cracks, rivers of lava at the edges, ash and smoking vents, scorched rocks.',
  vulcao_trilha: 'The Ultime Volcano region at night, seen straight from above, same colors as the anime screenshot: a broad winding ridge of cracked dark purple and pink-magenta tinted volcanic rock crosses the map from the bottom left to the top right and is the walkable ground (it fills about two thirds of the map), surrounded by a bright yellow-orange sea of lava at the other corners, big jagged flat red-orange anime flames bursting along the lava edges, thin glowing lava veins in the rock, one bare twisted dead tree.',
  vulcao_cratera: 'The summit of the Ultime Volcano seen straight from above, same colors as the anime screenshot: a huge round vent blazing white-yellow and orange at the top center, partly cut by the top edge, spitting curved red-orange lava streaks outward in a fan, lava veins running down from it across a wide walkable slope of near-black and purple rock with pink-magenta lit edges that fills most of the map, bright yellow lava pools with jagged red flames at the two bottom corners.',
  vulcao_fonte: 'The giant hot spring crater of the Ultime Volcano at night seen straight from above, same colors as the anime screenshot: ONE single enormous round pool with an irregular jagged shore, filled with glowing milky white water with pale cyan swirls, placed in the upper half of the map and cut by the top edge, ringed by a thin band of brightly lit cyan rock wall; the whole lower half and the sides are a wide walkable shore of dark navy-blue rough rock, black boulders at the borders, soft steam. No furniture, no buckets, no small pools, no plants, no red.',
  vulcao_caverna: 'in: an underground cavern of the Ultime Volcano: near-black and crimson rock floor, large clusters of glowing red-orange crystals along the walls and in some spots of the floor, thin rivers of lava in two corners, thick white spider silk threads near one wall, amber light.',
  gravidade_nevoa: 'The foggy forest around the Gravito Rock Zone seen straight from above, same muted colors as the anime screenshot: dark grey-green pointed conifer trees (spiky star-shaped crowns from above) scattered and in small groups, pale grey-green grass ground, thick white-grey mist drifting everywhere, the shore of a turquoise and green lake in the top right corner, two or three small grey floating stones with shadows on the ground. Hazy, desaturated, cold daylight.',
  gravidade_rochas: 'The Gravito Rock Zone valley seen straight from above, same muted colors as the anime screenshot: a misty valley of pale grey-green grass and grey rock, a turquoise-to-green lake along the whole right side, and hovering over the upper left part one giant dark grey egg-shaped floating boulder made of dense sharp stone spikes, casting a big soft shadow on the ground, a dozen smaller jagged grey floating stones around it with their own shadows, some dark conifers at the bottom edge, drifting white mist. The center is open walkable ground. No purple, no void.',
  gravidade_entrada: 'The entrance of the dungeon on top of the giant floating rock of the Gravito Rock Zone seen straight from above: a walkable terrace of rough weathered dark grey stone fills most of the map, surrounded on the left and right edges by dense tall sharp grey stone spikes (seen from above as pointed cones), a dark cave mouth with worn stone steps at the top center, at the two bottom corners the rock ends and only white mist with the turquoise lake far below is visible, a few small grey stones hovering with shadows. Muted grey and white palette. No purple, no magic circle.',
  gravidade_tuneis: 'in: natural tunnels inside the giant grey floating rock of the Gravito Rock Zone: wide crossing passages with rough grey stone floor between thick solid masses of dark grey spiky rock, small floating pebbles with shadows, thin white mist on the floor, pale cold light coming from cracks. Muted grey palette. No purple, no runes, no lamps.',
  gravidade_esconderijo: 'in: the hideout inside the Gravito Rock Zone seen straight from above, same colors as the anime screenshot: ancient ruins inside a dark deep-blue cavern, a big pale blue round-topped stone tablet STANDING UPRIGHT at the top center (the only object whose front face is visible, like a monument in a 16-bit top-down RPG, with its base on the ground and a cast shadow), its front engraved with ten round gem sockets joined by straight lines (tree of life, exactly the engraving of the screenshot), a pool of soft cyan-teal moonlight falling on the worn stone floor and teal grass in front of it, broken low stone walls and fallen ruin blocks around, big dark navy boulders at the borders and corners, small rubble, hanging roots. Deep blue, teal and cyan palette. No people, no furniture, no candles, no purple, no red.',
  aberto_lago: 'The shore of a calm mountain lake: a sandy and pebble beach, clear blue water along one side and a corner, reeds, flat rocks and driftwood.',
  aberto_penhasco: 'A windswept seaside cliff top: grassy rocky ground, the cliff edge and a dizzying drop to the sea along one side, jagged rocks, wind-bent grass, an old stone marker.',
  aberto_praia: 'A sunny beach: soft sand in the center, gentle waves and foam along one edge, seashells, palm trees and driftwood at the corners, a few rocks.',
  aberto_deserto: 'A desert: rippled warm sand dunes, cracked dry earth patches in the center, sun-bleached animal bones, a few cacti and sandstone rocks at the edges, ancient half-buried stone ruins.',
  aberto_caverna: 'in: a natural cave: uneven dark stone floor, stalagmites and stalactite shadows at the edges, glowing mushrooms and blue crystals, small puddles, a shaft of light from a hole above.',

  spade_castelo: 'The Spade Kingdom castle courtyard: cracked black-and-violet stone paving in a barren wasteland, tall spiked dark gothic walls, spade-shaped emblems, purple torch fire, withered dead trees.',
  spade_trono: 'in: the throne room of the Dark Triad, Spade Kingdom: black polished stone floor with a huge glowing violet spade-shaped magic circle in the center, tall spiked pillars, a dark throne at the top edge, purple flames.',
  spade_ritual: 'in: the ritual chamber of the Spade Kingdom: a vast dark chamber with an enormous glowing magic circle covering the floor, sacrificial stone altars and chains at the edges, red and violet crystal light, ominous runes.',
  spade_prisao: 'in: the castle dungeon of the Spade Kingdom: wet dark stone floor, iron barred cells and chains along the edges, bones, torches in wall brackets, a drain in the middle.',
  spade_cidade: 'The capital city of the Spade Kingdom: foggy ruined streets of dark stone, broken tall gothic buildings with sagging roofs, cold violet fog, dim street lamps.',
  spade_tolon: 'Tolon, a poor ragged village of the Spade Kingdom: dirt street between crooked wooden shacks with patched roofs, dead gray grass, a dry well, a gloomy overcast sky, scattered debris.',

  heart_palacio: 'The royal palace garden of the Heart Kingdom: elegant white-and-rose stone terrace with heart-shaped motifs, curving hedges, flowering trees, pastel pink flowers, crystal-clear fountains.',
  heart_escadaria: 'The grand palace staircase of the Heart Kingdom: wide white marble steps rising along the top, a heart-motif landing, ornate balustrades, rose and gold banners, flower pots.',
  heart_lago_elmora: 'The shore of Lake Elmora in the Heart Kingdom: crystal-clear turquoise lake water along one side with shimmering light, white sand and smooth stones in the center, water lilies, lush reeds and flowers.',
  heart_floresta: 'The Polnfrume Forest of the Heart Kingdom: a lush enchanted orchard-like forest with apple trees full of red fruit, soft green moss, fallen apples, glowing fireflies, ferns and flowers.',
  heart_undine: 'in: the Sanctuary of Undine, a sacred water temple: a pale stone floor with shallow glowing blue water channels, a large water-spirit magic circle in the center, pillars with flowing water, blue mist.',

  diamond_castelo: 'The Diamond Kingdom royal castle courtyard: cold white-and-pale-blue stone, geometric diamond-shaped floor tiles, crystalline towers and banners with diamond emblems, snowy frost at the edges.',
  diamond_trono: 'in: the throne room of the Diamond Kingdom: icy white and blue polished floor with a large diamond-shaped inlay in the center, crystal pillars, a crystal throne at the top edge, cold light.',
  diamond_laboratorio: 'in: an alchemy laboratory of the Diamond Kingdom: metal grate floor, glass tubes and bubbling vats of colored liquids at the edges, workbenches, strange mechanical devices, glowing green and blue vials.',
  diamond_quartel: 'The generals\' barracks yard of the Diamond Kingdom: a hard-packed training yard of gray stone, weapon racks, armor stands, practice dummies at the edges, blue-and-silver military banners, fortress walls.',
  diamond_minas: 'in: the diamond mines: rocky tunnel floor with mine rails, wooden supports, huge glittering white and blue diamond crystals embedded in the walls, ore carts and lantern light.',
  diamond_terra_devastada: 'The devastated land of the Diamond Kingdom: scorched, cracked barren earth, huge craters, shattered stone ruins, twisted metal and broken crystal, ash and smoke under a grey sky.',

  templo_correntes: 'The sea floor with strong marine currents near the Underwater Temple: pale sand with wave ripples, swirling currents drawn in the sand, coral and kelp at the edges, sunlight rays from above, bubbles.',
  templo_principal: 'in: the main hall of the ancient Underwater Temple: old blue-green stone tile floor with a big carved sea emblem in the center, tall coral-covered pillars, glowing aqua light, schools of tiny fish shadows.',
  templo_leviata: 'in: the altar of the Leviathan inside the Underwater Temple: a round stone dais with a huge glowing magic stone altar at the top, giant carved sea-dragon reliefs on the floor, deep blue water light, sunken pillars.',
  templo_caverna: 'in: a submerged sea cave beneath the temple: dark wet rocky floor, glowing blue-green algae and crystals, rock pillars, shallow pools, pearl shells.',
  templo_cidade: 'A sunken submarine city: a wide ancient paved plaza under the sea with ruined coral-covered houses and domes at the edges, glowing sea lanterns, seaweed, fish-shaped statues, blue light.',
  templo_jardim_areia: 'A sand garden at the bottom of the sea: smooth pale sand raked in elegant ripples around a few big shells and rocks, small coral formations at the edges, sparkling light from above.',
  templo_mangue: 'A tropical mangrove swamp near the sea: shallow murky green-teal water between big arching mangrove roots, muddy islands, hanging vines and tiny flowers, warm filtered light.',
  templo_lago: 'An underground lake of the Underwater Temple: calm dark teal water along the top and one side, a stone walkway and sandy shore, glowing crystals and mossy rocks.',

  bruxas_portao: 'The fortified gate of the Witches\' Forest: a huge arched wooden-and-stone gate at the top edge, thick moss-covered walls, runic carvings, glowing green runes, forest path in the center, hanging lanterns.',
  bruxas_muralha: 'The stone wall of the Witches\' Forest seen from the wall-top walkway: wide weathered stone battlement path in the center, crenellations at the edges, vines, moonlit forest canopy below, glowing runes.',
  bruxas_entrada: 'A secret entrance to the Witches\' Forest: a hidden hollow clearing among giant tree roots with a mossy stone hatch and spiral staircase glowing faintly at one corner, mushrooms, fireflies, mystic fog.',
  bruxas_copas: 'The treetops of the Witches\' Forest: broad wooden platforms and giant branches in the canopy, rope bridges at the edges, leaves, lanterns, glowing fruits, bright sky glimpses.',
  bruxas_casas: 'The witches\' village: a cobblestone lane in a magical forest between whimsical crooked houses with curved roofs and chimneys, glowing windows, potted herbs, broomsticks leaning on walls, small cauldrons.',
  bruxas_lojas: 'The witches\' shopping street: a lantern-lit cobblestone street in the forest with whimsical stalls selling potions, brooms, herbs and magic curiosities, striped awnings, hanging charms.',
  bruxas_pontes: 'The suspended bridges of the Witches\' Forest: a wide wooden bridge platform with rope railings in the center, other bridges crossing at the edges high among giant trees, glowing lanterns, deep green drop around.',
  bruxas_ceu: 'The sky of the brooms high above the Witches\' Forest: an open sky of soft clouds with a floating round platform of wood and stone in the center, scattered broom-shaped wind swirls, floating islands and rooftops at the edges.',
  bruxas_palacio: 'The Witches\' Queen palace garden: elegant overgrown garden terrace of pale stone with purple and teal magical flowers, twisting thorn arches, a glowing fountain, a large ornate manor wall at the top.',
  bruxas_trono: 'in: the throne room of the Queen of Witches: an organic hall of living wood and stone with a huge glowing magic circle in the floor, a root-and-crystal throne at the top edge, purple and green light, floating candles.',

  hage_igreja: 'The small church and orphanage of Hage, a remote countryside village. The small stone church with its slate roof sits at the top of the map and takes up about the top third: its roof, its front with the big arched wooden double door, the stone steps and a small bell tower are clearly visible (drawn flat from above). Below it is the yard: bare dirt and grass, a winding dirt path from the church steps, a wooden well, laundry lines with sheets, a small fenced vegetable patch, a few trees and bushes, flower beds, wooden fences, rocks and a tree stump.',
  hage_torre: 'in: the grimoire tower of Hage: a round old stone chamber with a big round rug in the center, tall bookshelves along curved walls, a glowing floating grimoire stand, spiral stairs at the edge, warm candle light.',
  hage_escola: 'The village school of Hage: a simple dirt yard in front of a small whitewashed school house, wooden benches and desks outdoors, a chalkboard, a bell post, grass and a wooden fence.',
  hage_esqueleto: 'The giant fossilized skeleton of a demon in the wilds near Hage: a barren rocky grassland with a gigantic ancient horned skull and enormous ribs half-buried at the edges, dark eerie fog, withered trees, ominous green glow.',
  hage_plantacoes: 'The potato and crop farm fields of Hage village: many neat rows of potato plants, carrots, cabbages and corn in brown tilled soil filling the whole map, a narrow dirt path winding between the fields, a scarecrow, wooden crates and sacks of potatoes, fences, a small farm shed in a corner.',
  hage_mercearia: 'in: the small village grocery store of Hage: a wooden plank floor, shelves of jars, sacks of grain and potatoes, crates of vegetables, a simple counter, a round rug in the center, warm light.',

  raque_praia: 'The beach of Ryacho village: warm sand with gentle waves along one edge, driftwood and shells, beach grass, small fishing boats pulled onto the sand at the corners, a tropical feel.',
  raque_resort: 'The resort of Ryacho: a tiled sunny terrace around a swimming pool of clear turquoise water along one edge, beach chairs, striped parasols, potted palms, a pink-and-white hotel wall.',
  raque_cais: 'The docks of Ryacho: a wide wooden plank pier at the center with ropes and mooring posts, small fishing boats and the dark sea around it, barrels, nets and crates, lanterns.',
  raque_mercado_peixe: 'The fish market of Ryacho: wet cobblestone floor with stalls and ice crates full of fish, hanging nets, barrels, baskets, seagulls\' shadows, striped awnings at the edges.',

  kiten_muralha: 'The wall of Kiten border town: a wide stone wall-top walkway in the center with battlements and arrow slits at the edges, banners, ballistae, a view of fields far below.',
  kiten_torres: 'The watchtowers of Kiten: a stone tower-top platform with a low battlement around it, a big signal brazier, ladders and trapdoors, rope coils, banners, wide landscape far below.',
  kiten_portao: 'The gate of Kiten border town: a huge reinforced wooden gate with iron bands at the top edge, a wide cobbled approach road in the center, guard posts, torches, carts and crates.',
  kiten_quartel: 'The frontier barracks of Kiten: a hard-packed dirt drill yard, weapon racks, hay targets, wooden barracks walls and palisade at the edges, military banners.',
  kiten_mercado: 'The market of Kiten town: cobbled square with busy stalls under cloth awnings at the edges, crates of goods, barrels, carts, a stone well, border-town lamps.',

  touros_sala: 'in: the common room of the Black Bulls hideout, a decrepit stone fortress: worn mismatched floor with a big rug, sagging old sofas and tables pushed to the edges, junk, broken furniture, beer bottles, a dusty crooked bull emblem painted on the floor, torn banners.',
  touros_refeitorio: 'in: the messy dining hall of the Black Bulls hideout: a long wooden table with bowls, plates, pots, chairs thrown around, a rough kitchen counter and a big pot at the edge, stone floor with stains, a skull-and-bull banner.',
  touros_banho: 'in: the bathhouse of the Black Bulls hideout: a stone-tiled bath with a big round hot spring pool with steam in the center-top, wooden buckets, towels, bamboo partitions, rocky edges, plants.',
  touros_jaula: 'in: the monsters\' cage hall of the Black Bulls hideout: a rough stone hall with huge iron-barred cages along the walls, scratch marks, bones, hay, chains, torchlight.',
  touros_quartos: 'in: a row of rooms of the Black Bulls hideout: a stone corridor-hall with a worn rug, simple beds, hammocks, chests, clothes strewn about, candles, ruined walls patched with planks.',
  touros_treino: 'The training field of the Black Bulls hideout: a wide dirt and grass field with scorched magic-blast craters, wooden practice dummies and targets at the edges, old ruins of walls, a big stone cliff, an oversized bull-skull totem.',
  touros_biblioteca: 'in: the cluttered library of the Black Bulls hideout: crooked bookshelves, piles of books and scrolls on the floor, a big round table, dusty cobwebs, a few candles, a worn rug.',

  alvorecer_salao: 'in: the main hall of the Golden Dawn palace: a lavish hall with a golden-and-white polished marble floor and a big golden sun emblem inlay in the center, ornate golden pillars, red velvet drapes, chandeliers.',
  alvorecer_palacio: 'The golden palace courtyard of the Golden Dawn: a sunlit plaza of gold-veined white stone with a large sun emblem, golden domes and ornamented towers at the edges, manicured hedges, golden banners.',
  alvorecer_reunioes: 'in: the meeting room of the Golden Dawn: a polished wooden floor with a huge round golden table in the center, ornate chairs, golden candlesticks, a large map on one wall, marble pillars.',
  alvorecer_refeitorio: 'in: the refined dining hall of the Golden Dawn: a long banquet table with white linen, golden candelabras and fine food, elegant chairs, a marble floor with golden patterns, grand windows.',
  alvorecer_biblioteca: 'in: the elegant library of the Golden Dawn: golden-trimmed bookshelves along the walls, velvet reading chairs, a round plush rug with a sun emblem in the center, globes, a glowing chandelier.',
  alvorecer_quartos: 'in: the luxurious bedchambers of the Golden Dawn: a plush golden-and-cream carpeted floor, canopy beds with gold curtains at the edges, dressers, golden mirrors, flowers in vases.',
  alvorecer_treino: 'The training ground of the Golden Dawn: a neat sunlit training field of trimmed grass and pale sand, golden pillars and marble benches at the edges, sun-emblem banners, practice dummies.',

  aguias_mansao: 'The Silva family mansion grounds of the Silver Eagles: a grand silver-and-blue stone terrace with an eagle emblem inlaid in the center, columns and a mansion facade at the top, trimmed topiary, silver banners.',
  aguias_salao: 'in: the noble hall of the Silver Eagles: a polished white-and-silver marble floor with a large blue eagle emblem in the center, a sweeping staircase at the top, crystal chandeliers, blue drapes.',
  aguias_jantar: 'in: the dining room of the Silver Eagles mansion: a long elegant table with silver tableware and blue tablecloth, high-back chairs, silver candelabras, a marble floor with a rug.',
  aguias_jardim: 'The garden of the Silver Eagles mansion: a refined formal garden with trimmed hedges in geometric shapes, a white gravel path forming a circle in the center, rose bushes, a silver fountain, marble benches.',
  aguias_quartos: 'in: noble bedchambers of the Silver Eagles: a rich blue-and-silver carpeted floor, large canopy beds with sheer curtains at the edges, wardrobes, a vanity, a balcony with moonlight.',
  aguias_treino: 'The training field of the Silver Eagles: a neat grassy training yard with fencing circles marked in white sand, silver-blue banners, weapon stands, marble benches along the edges, an eagle-shaped stone statue.',

  leoes_palacio: 'The Vermillion palace of the Crimson Lions: a hot red-stone courtyard with a lion emblem in the center, red-and-gold fiery banners, flame braziers at the edges, grand red-tiled towers, scorched marks.',
  leoes_chamas: 'in: the Hall of Flames of the Crimson Lions: a fiery red-and-black stone hall with a huge glowing flame-pattern inlay in the center, braziers and pillars with eternal fire, lion statues, orange heat glow.',
  leoes_refeitorio: 'in: the dining hall of the Crimson Lions: a long heavy wooden table covered in meat, bread and mugs, red banners, a huge stone fireplace, red stone floor, trophies.',
  leoes_quartos: 'in: the barracks bedrooms of the Crimson Lions: a red-brown stone floor with warm rugs, sturdy beds with crimson blankets at the edges, weapon racks, trunks, braziers.',
  leoes_treino: 'The training field of the Crimson Lions: a dusty red-earth arena scorched by fire spells, burn marks and charred dummies, stone lion statues and braziers at the edges, crimson banners.',

  rosa_mansao: 'The mansion of the Blue Rose Knights: a refined blue-and-white stone terrace in front of an elegant mansion facade, a blue rose emblem on the floor, climbing blue roses, ornate lamp posts, trimmed hedges.',
  rosa_patio: 'The rose patio of the Blue Rose Knights: a circular garden courtyard with a white stone floor, countless blue roses and thorny vines in beds around the edges, a rose-pattern mosaic, a wrought-iron gazebo.',
  rosa_fonte: 'The fountain of the Blue Rose Knights: a large ornate stone fountain with blue-tinted water off-center, white marble paving, blue roses in planters, wrought-iron benches, petals scattered.',
  rosa_palanque: 'The stage of the Blue Rose Knights: a theatrical wooden stage with deep blue velvet curtains at the top, spotlights and rose garlands, a polished stage floor in the center, theater lamps, rose petals.',
  rosa_quartos: 'in: elegant bedrooms of the Blue Rose Knights: a soft blue-and-cream carpet, canopy beds with blue rose-patterned curtains, vanity mirrors, vases of blue roses, a chaise lounge.',

  louva_quartel: 'The rustic barracks of the Green Mantis: a hard-packed dirt yard among simple log buildings with mossy roofs, green banners with a mantis emblem, wooden palisade, firewood piles, forest at the edges.',
  louva_arena: 'The dueling arena of the Green Mantis: a round fighting ring of beaten earth bordered with wooden posts and rope, leaf-green banners, simple wooden benches around, claw marks in the ground, forest trees behind.',
  louva_taverna: 'in: the tavern of the Green Mantis: a rough wooden floor, barrels, long tables and benches, a hearth, hanging dried herbs, green lanterns, trophies of animal skulls, a counter.',
  louva_quartos: 'in: the dorms of the Green Mantis: a wooden-plank cabin floor with bunk beds and hammocks at the edges, green blankets, trunks, hanging weapons, woven rugs.',
  louva_mata: 'The green thicket of the Green Mantis: a vivid green forest floor of tall grass and bushes with sunlit patches, big trees with tangled roots, a faint trail in the center, hidden camouflage nets and leaf-covered traps at the edges.',

  pavoes_palacio: 'The Coral Palace of the Coral Peacocks: a coral-pink and turquoise palace terrace with peacock feather motifs, a big peacock tail emblem in the center, ornate pastel columns, flowers, exotic birds\' perches.',
  pavoes_festas: 'in: the party hall of the Coral Peacocks: a dazzling ballroom with a polished coral-and-gold dance floor, confetti and streamers, a stage at the top edge, mirror balls and lanterns, buffet tables.',
  pavoes_quartos: 'in: the colorful bedrooms of the Coral Peacocks: soft pink-and-teal carpets, plush beds with feather canopies, vanity tables, wardrobes spilling fabrics, peacock-feather decorations.',
  pavoes_treino: 'The training field of the Coral Peacocks: a neat coral-sand training ground with striped colorful mats, peacock-feather banners, practice dummies, decorative columns and flower beds along the edges.',

  orcas_quartos: 'in: the barracks rooms of the Purple Orcas: a ship-like wooden floor with purple blankets on bunks at the edges, sea chests, nets and anchors on the walls, round porthole windows, lantern light.',
  orcas_praia: 'The beach of the Purple Orcas: a pebbly sand shore with waves along one edge, an overturned wooden boat, fishing nets, anchors, driftwood, purple flags on poles, rocks.',
  orcas_porto: 'The port of the Purple Orcas: a wide wooden harbor dock with moored ships\' hulls at the edge, rope coils, barrels, crates, cranes, purple orca banners, dark sea water around.',
  orcas_fortaleza: 'The sea fortress of the Purple Orcas: a courtyard of dark stone and purple-tinted flags inside coastal walls, cannons at the battlements, anchor emblem on the floor, waves crashing outside the walls.',
  orcas_refeitorio: 'in: the dining hall of the Purple Orcas: long wooden ship-plank tables with fish dishes and tankards, barrels, hanging nets and lanterns, anchor-shaped chandelier, a purple banner.',

  cervo_quartel: 'The lakeside headquarters of the Azure Deer: a serene stone terrace on the edge of a clear blue lake, light-blue banners with a deer emblem, a wooden dock at one edge, reeds, trees, white stone buildings.',
  cervo_atelie: 'in: the painting atelier of the Azure Deer: a wooden floor splashed with paint, easels with canvases and paint jars along the edges, a big blank canvas on the floor, rolled paper, brushes, colorful stains.',
  cervo_refeitorio: 'in: the dining hall of the Azure Deer: a calm light-wood hall with a long table set with blue-and-white dishes, big windows overlooking a lake, a light blue rug, flower vases.',
  cervo_quartos: 'in: the bedrooms of the Azure Deer: soft blue-and-white room with simple beds with pale blue sheets at the edges, a rug with a deer emblem, small desks, folded paintings, curtains.',
  cervo_treino: 'The training field of the Azure Deer: a grassy lakeside training ground with a few wooden dummies, a shallow stream crossing one side, flat stones, blue banners, willow trees at the edges.',
};

// CENARIOS_REFS="print1.png;print2.png": prints do anime do lugar, usados no lugar das artes de exemplo (cores e formas de lá; a câmera continua de cima)
const PRINTS = (process.env.CENARIOS_REFS || '').split(';').filter(Boolean);
const ARTE_DE_EXEMPLO = ['assets/dungeons/santuario/chao.jpg', 'assets/dungeons/ruinas/chao.jpg']; // sem o trevo gigante do battle_map.jpg: a IA copiava

function gerarUm([id]) {
  return new Promise(resolve => {
    const png = path.join(TEMP, `${id}.png`);
    const jpg = path.join(RAIZ, DIR, `${id}.jpg`);
    const descr = LUGARES[id];
    if (!descr) { console.error(`${id}: sem descrição`); return resolve(false); }
    const converter = async () => {
      const img = await loadImage(png);
      const c = createCanvas(1536, 1024);
      const ctx = c.getContext('2d');
      const k = Math.max(1536 / img.width, 1024 / img.height);
      ctx.drawImage(img, (1536 - img.width * k) / 2, (1024 - img.height * k) / 2, img.width * k, img.height * k);
      fs.mkdirSync(path.dirname(jpg), { recursive: true });
      fs.writeFileSync(jpg, c.toBuffer('image/jpeg', 86));
      console.log(`pronto: ${id}`);
      resolve(true);
    };
    if (fs.existsSync(png)) return converter().catch(e => { console.error(id, e.message); resolve(false); });
    const interior = descr.startsWith('in:');
    const pedido = `${interior ? 'Interior floor plan, roofless cutaway seen from above. ' : ''}Place: ${descr.replace(/^in:\s*/, '')}\n${ESTILO}${PRINTS.length ? ' The attached images are real anime screenshots of this very place: copy their colors, light, rock shapes and mood faithfully, but redraw the place from directly above.' : ''}`;
    const p = spawn(process.execPath, [path.join(__dirname, 'gerar-arte.js'), png, pedido, ...(PRINTS.length ? PRINTS : ARTE_DE_EXEMPLO.map(f => path.join(RAIZ, f)))], { stdio: 'ignore', cwd: RAIZ });
    p.on('close', () => (fs.existsSync(png) ? converter().catch(e => { console.error(id, e.message); resolve(false); }) : (console.error(`falhou: ${id}`), resolve(false))));
  });
}

(async () => {
  fs.mkdirSync(TEMP, { recursive: true });
  const filtros = process.argv.slice(2);
  const fila = CANAIS.filter(([id]) => (!filtros.length || filtros.some(f => id.startsWith(f))) && !fs.existsSync(path.join(RAIZ, DIR, `${id}.jpg`)));
  console.log(`${fila.length} cenário(s) para gerar`);
  let feitos = 0;
  await Promise.all(Array.from({ length: PARALELO }, async () => { while (fila.length) { if (await gerarUm(fila.shift())) feitos++; } }));
  console.log(`terminou: ${feitos} gerado(s)`);
})();
