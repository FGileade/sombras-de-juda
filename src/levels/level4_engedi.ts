import type { LevelDefinition } from '../types';
import { createGrid, drawBorder, fillRect, setTile } from './builder';

export function buildLevel4EnGedi(): LevelDefinition {
  const w = 26;
  const h = 21;
  const tiles = createGrid(w, h, 'sand');
  drawBorder(tiles, 'cliff');

  // Oasis river cutting vertically through En-Gedi canyon with two shallow fords!
  fillRect(tiles, 10, 1, 2, 19, 'water');
  fillRect(tiles, 10, 6, 2, 2, 'shallow'); // Northern ford
  fillRect(tiles, 10, 14, 2, 2, 'shallow'); // Southern ford

  // Lush oasis greenery along riverbanks
  fillRect(tiles, 8, 2, 2, 17, 'grass');
  fillRect(tiles, 12, 2, 2, 17, 'grass');

  // Limestone Cave of En-Gedi in northeast sector
  fillRect(tiles, 17, 2, 7, 7, 'cave_floor');
  fillRect(tiles, 16, 2, 1, 7, 'cliff');
  fillRect(tiles, 16, 8, 8, 1, 'cliff');
  setTile(tiles, 16, 5, 'cave_floor');
  setTile(tiles, 16, 6, 'cave_floor'); // Cave mouth entrance!

  // Canyon rock outcrops & crouch cover
  fillRect(tiles, 5, 8, 2, 2, 'cliff');
  fillRect(tiles, 15, 13, 3, 1, 'low_wall');
  fillRect(tiles, 6, 13, 2, 1, 'low_wall');

  return {
    id: 4,
    slug: 'engedi',
    title: 'A Caverna de En-Gedi',
    subtitle: 'Misericórdia nos rochedos das cabras monteses',
    scriptureRef: '1 Samuel 24:1–15',
    scriptureQuote:
      '“O Senhor me guarde de estender a mão contra o meu senhor, pois é o ungido do Senhor.” — 1 Sm 24:6',
    briefing:
      'Saul persegue Davi pelos desfiladeiros e oásis de En-Gedi com três mil homens escolhidos, e entra sozinho na caverna. Com todo o grupo reunido (Davi, Abisai, Eleazar e Sama), atravesse o riacho do oásis sem alertar a escolta, corte silenciosamente a ponta do manto de Saul dentro da caverna sem feri-lo e suba ao Rochedo Superior!',
    tacticalTip:
      'DICA TÁTICA: Atravessar o vau raso em pé faz barulho na água — passe agachado (C)! Use o Modo Tático (ESPAÇO) para coordenar todos os 4 heróis simultaneamente!',
    timeOfDay: 'day',
    width: w,
    height: h,
    tiles,
    cameraStart: { x: 6.5, y: 15.5 },
    nonLethalDoctrine: true,
    heroes: [
      { id: 'davi', x: 2.8, y: 16.5, facing: -0.4 },
      { id: 'abisai', x: 4.0, y: 17.2, facing: -0.4 },
      { id: 'eleazar', x: 2.6, y: 15.0, facing: -0.4 },
      { id: 'sama', x: 4.2, y: 15.4, facing: -0.4 },
    ],
    props: [
      // King Saul resting inside En-Gedi cave + Robe objective!
      { id: 'saul_4', type: 'saul_sleeping', x: 21.5, y: 4.8 },
      {
        id: 'obj_robe',
        type: 'objective',
        x: 20.0,
        y: 5.2,
        label: 'Cortar Ponta do Manto de Saul',
        objectiveId: 'o1',
      },

      // Royal camp tents near canyon mouth
      { id: 't4_1', type: 'tent', x: 15.5, y: 11.0, w: 2.0, h: 1.7, color: '#334155' },
      { id: 't4_2', type: 'tent', x: 6.0, y: 4.2, w: 2.0, h: 1.7, color: '#334155' },

      // Alarm horn & Amphora supply trap
      { id: 'horn_4', type: 'alarm_horn', x: 14.5, y: 9.0, sabotaged: false },
      { id: 'amp_4', type: 'amphora_rack', x: 14.2, y: 6.2 },

      // Date palms & canyon boulders
      { id: 'p4_1', type: 'tree_palm', x: 8.8, y: 4.0 },
      { id: 'p4_2', type: 'tree_palm', x: 8.6, y: 11.2 },
      { id: 'p4_3', type: 'tree_palm', x: 13.0, y: 16.5 },
      { id: 'p4_4', type: 'tree_palm', x: 13.2, y: 3.5 },
      { id: 'rk_1', type: 'rock', x: 18.5, y: 15.5, w: 1.4, h: 1.2, height: 1.3 },
      { id: 'rk_2', type: 'rock', x: 22.0, y: 12.2, w: 1.5, h: 1.3, height: 1.4 },

      // Oasis reeds / bushes
      { id: 'b4_1', type: 'bush', x: 8.5, y: 15.5 },
      { id: 'b4_2', type: 'bush', x: 8.8, y: 7.8 },
      { id: 'b4_3', type: 'bush', x: 13.0, y: 12.8 },
      { id: 'b4_4', type: 'bush', x: 13.4, y: 7.5 },
      { id: 'b4_5', type: 'bush', x: 18.2, y: 7.0 },
      { id: 'b4_6', type: 'bush', x: 20.5, y: 16.5 },

      // Extraction: High Canyon Overlook (south-east cliff ledge)
      {
        id: 'ext_4',
        type: 'extraction',
        x: 22.5,
        y: 17.5,
        radius: 2.0,
        label: 'Rochedo Superior (Clamar a Saul)',
      },
    ],
    enemies: [
      {
        id: 'e4_1',
        name: 'Sentinela do Riacho',
        archetype: 'guard',
        faction: 'saul',
        x: 8.6,
        y: 12.2,
        facing: -1.4,
        waypoints: [
          { x: 8.6, y: 12.2, wait: 2.4, lookAngle: -1.4 },
          { x: 8.6, y: 9.2, wait: 2.4, lookAngle: 0.4 },
        ],
      },
      {
        id: 'e4_2',
        name: 'Batedor das Palmeiras',
        archetype: 'scout',
        faction: 'saul',
        x: 8.0,
        y: 5.5,
        facing: 1.6,
        waypoints: [
          { x: 8.0, y: 5.5, wait: 2.0, lookAngle: 1.6 },
          { x: 5.5, y: 6.5, wait: 2.0, lookAngle: 0.2 },
        ],
      },
      {
        id: 'e4_3',
        name: 'Vigia do Vau Sul',
        archetype: 'lookout',
        faction: 'saul',
        x: 14.5,
        y: 15.2,
        facing: 3.1,
        waypoints: [{ x: 14.5, y: 15.2, wait: 2.6, lookAngle: 3.0 }],
      },
      {
        id: 'e4_4',
        name: 'Capitão da Escolta',
        archetype: 'captain',
        faction: 'saul',
        x: 14.2,
        y: 6.2,
        facing: 2.2,
        waypoints: [
          { x: 14.2, y: 6.2, wait: 2.4, lookAngle: 2.4 },
          { x: 14.0, y: 9.8, wait: 2.4, lookAngle: 0.2 },
        ],
      },
      {
        id: 'e4_5',
        name: 'Guarda da Boca da Caverna',
        archetype: 'guard',
        faction: 'saul',
        x: 17.5,
        y: 4.2,
        facing: 2.6,
        waypoints: [
          { x: 17.5, y: 4.2, wait: 2.6, lookAngle: 2.7 },
          { x: 18.8, y: 6.8, wait: 2.2, lookAngle: -1.8 },
        ],
      },
      {
        id: 'e4_6',
        name: 'Patrulha do Desfiladeiro',
        archetype: 'guard',
        faction: 'saul',
        x: 19.8,
        y: 11.5,
        facing: 1.5,
        waypoints: [
          { x: 19.8, y: 11.5, wait: 2.0, lookAngle: 1.5 },
          { x: 19.8, y: 16.5, wait: 2.2, lookAngle: 3.1 },
        ],
      },
      {
        id: 'e4_7',
        name: 'Vigia do Rochedo',
        archetype: 'guard',
        faction: 'saul',
        x: 21.8,
        y: 15.2,
        facing: 2.6,
        waypoints: [
          { x: 21.8, y: 15.2, wait: 2.4, lookAngle: 2.5 },
          { x: 23.2, y: 14.0, wait: 2.2, lookAngle: 1.7 },
        ],
      },
    ],
    objectives: [
      {
        id: 'o1',
        description: 'Cortar a ponta do manto de Saul na caverna sem feri-lo (1 Sm 24:4)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_robe',
      },
      {
        id: 'o2',
        description: 'Reunir os 4 heróis no Rochedo Superior para clamar a Saul',
        completed: false,
        type: 'extract',
      },
      {
        id: 'o3',
        description: 'Bônus: Cumprir a missão em silêncio absoluto (sem alarmes)',
        completed: false,
        optional: true,
        type: 'no_alarm',
      },
    ],
  };
}
