import type { LevelDefinition } from '../types';
import { createGrid, drawBorder, fillRect, setTile } from './builder';

export function buildLevel1Gibeah(): LevelDefinition {
  const w = 22;
  const h = 18;
  const tiles = createGrid(w, h, 'dirt');
  drawBorder(tiles, 'wall');

  // Limestone cobbled streets of Gibeah
  fillRect(tiles, 2, 2, 18, 14, 'cobble');
  // Olive garden corridor on south/west flank
  fillRect(tiles, 1, 10, 8, 7, 'grass');
  fillRect(tiles, 14, 1, 7, 6, 'grass');
  // Central courtyard stone mosaic
  fillRect(tiles, 8, 6, 7, 6, 'stone_floor');

  // City courtyard dividing wall with gate opening at (14, 9) and side olive-alley gap at (14, 15)
  fillRect(tiles, 14, 2, 1, 13, 'wall');
  setTile(tiles, 14, 9, 'cobble'); // Gate tile
  setTile(tiles, 14, 14, 'grass');
  setTile(tiles, 14, 15, 'grass'); // Stealth garden passage!

  // Low stone parapets for crouch-stealth cover!
  fillRect(tiles, 5, 7, 3, 1, 'low_wall');
  fillRect(tiles, 10, 4, 1, 3, 'low_wall');
  fillRect(tiles, 10, 12, 3, 1, 'low_wall');
  fillRect(tiles, 17, 8, 2, 1, 'low_wall');

  return {
    id: 1,
    slug: 'gibeah',
    title: 'A Fuga de Gibeá',
    subtitle: 'As vielas vigiadas na noite da perseguição',
    scriptureRef: '1 Samuel 19:11–18',
    scriptureQuote:
      '“Então Mical desceu a Davi por uma janela; e ele se foi, fugiu e escapou.” — 1 Sm 19:12',
    briefing:
      'O rei Saul cercou a casa de Davi em Gibeá com vigias noturnos. Mical preparou a fuga pela janela dos fundos usando o boneco na cama como disfarce. Conduza Davi e Abisai pelas vielas sombrias sem derramar sangue de Israel, apague braseiros, distraia os sentinelas com pedras ou a harpa e alcance a Estrada de Ramá.',
    tacticalTip:
      'DICA TÁTICA: Agachado (C), você fica invisível na zona listrada dos cones de visão e dentro de arbustos. Clique com o botão direito em um guarda para fixar seu cone, e use ESPAÇO para o Modo Tático!',
    timeOfDay: 'night',
    width: w,
    height: h,
    tiles,
    cameraStart: { x: 7.5, y: 11.5 },
    nonLethalDoctrine: true,
    heroes: [
      { id: 'davi', x: 3.0, y: 14.5, facing: -0.6 },
      { id: 'abisai', x: 4.5, y: 15.2, facing: -0.6 },
    ],
    props: [
      // David's house & neighboring Judean limestone homes
      { id: 'h_david', type: 'house', x: 3.2, y: 12.0, w: 2.2, h: 2.0, height: 2.3 },
      { id: 'h_north', type: 'house', x: 6.5, y: 3.2, w: 2.4, h: 2.0, height: 2.4 },
      { id: 'h_east', type: 'house', x: 18.2, y: 13.0, w: 2.2, h: 2.2, height: 2.2 },

      // Objective 1: Michal's signal / Decoy window check near David's house alley
      {
        id: 'obj_window',
        type: 'objective',
        x: 6.2,
        y: 10.2,
        label: 'Sinal de Mical (Terafim)',
        objectiveId: 'o1',
      },

      // Courtyard gate & lever
      { id: 'gate_1', type: 'gate', x: 14.5, y: 9.5, w: 1.0, h: 1.0, open: false, linkId: 'g1' },
      {
        id: 'lever_1',
        type: 'lever',
        x: 12.2,
        y: 5.2,
        label: 'Alavanca do Portão',
        linkId: 'g1',
      },

      // Interactive Amphora trap along central patrol
      { id: 'amp_1', type: 'amphora_rack', x: 11.5, y: 9.2 },

      // Braziers (extinguishable to create darkness!)
      { id: 'br_1', type: 'brazier', x: 7.2, y: 13.2, lit: true, radius: 3.8 },
      { id: 'br_2', type: 'brazier', x: 11.2, y: 7.5, lit: true, radius: 3.8 },
      { id: 'br_3', type: 'brazier', x: 16.5, y: 9.5, lit: true, radius: 3.8 },

      // Olive bushes for stealth cover & hiding bound guards
      { id: 'bush_1', type: 'bush', x: 4.5, y: 10.5 },
      { id: 'bush_2', type: 'bush', x: 8.5, y: 13.8 },
      { id: 'bush_3', type: 'bush', x: 9.2, y: 5.5 },
      { id: 'bush_4', type: 'bush', x: 13.0, y: 14.8 },
      { id: 'bush_5', type: 'bush', x: 16.5, y: 5.5 },
      { id: 'bush_6', type: 'bush', x: 18.5, y: 10.0 },

      // Trees & props
      { id: 'tr_1', type: 'tree_olive', x: 2.5, y: 15.8 },
      { id: 'tr_2', type: 'tree_olive', x: 16.2, y: 3.0 },
      { id: 'tr_3', type: 'tree_cypress', x: 19.5, y: 3.5 },
      { id: 'well_1', type: 'well', x: 9.5, y: 9.5 },
      { id: 'wag_1', type: 'wagon', x: 17.0, y: 11.2, w: 1.4, h: 0.9 },

      // Extraction zone: Road to Ramah
      {
        id: 'ext_1',
        type: 'extraction',
        x: 19.5,
        y: 5.5,
        radius: 1.9,
        label: 'Estrada para Ramá',
      },
    ],
    enemies: [
      {
        id: 'e1_1',
        name: 'Vigia da Porta',
        archetype: 'guard',
        faction: 'saul',
        x: 7.5,
        y: 11.2,
        facing: 2.9,
        waypoints: [
          { x: 7.5, y: 11.2, wait: 2.4, lookAngle: 3.0 },
          { x: 7.5, y: 8.6, wait: 2.2, lookAngle: 1.5 },
        ],
      },
      {
        id: 'e1_2',
        name: 'Patrulha do Pátio',
        archetype: 'guard',
        faction: 'saul',
        x: 11.5,
        y: 8.8,
        facing: 1.5,
        waypoints: [
          { x: 11.5, y: 8.5, wait: 2.0, lookAngle: 2.6 },
          { x: 11.5, y: 11.2, wait: 2.2, lookAngle: 0.5 },
          { x: 13.0, y: 11.2, wait: 1.8, lookAngle: -1.4 },
        ],
      },
      {
        id: 'e1_3',
        name: 'Guarda da Alavanca',
        archetype: 'lookout',
        faction: 'saul',
        x: 12.6,
        y: 3.6,
        facing: 1.8,
        waypoints: [{ x: 12.6, y: 3.6, wait: 3.0, lookAngle: 1.7 }],
      },
      {
        id: 'e1_4',
        name: 'Sentinela do Beco',
        archetype: 'guard',
        faction: 'saul',
        x: 15.8,
        y: 14.5,
        facing: 3.0,
        waypoints: [
          { x: 15.8, y: 14.5, wait: 2.5, lookAngle: 3.0 },
          { x: 15.8, y: 11.2, wait: 2.0, lookAngle: -1.5 },
        ],
      },
      {
        id: 'e1_5',
        name: 'Guarda da Estrada',
        archetype: 'guard',
        faction: 'saul',
        x: 17.5,
        y: 6.2,
        facing: 2.2,
        waypoints: [
          { x: 17.5, y: 6.2, wait: 2.4, lookAngle: 2.3 },
          { x: 16.0, y: 8.2, wait: 2.2, lookAngle: 0.2 },
        ],
      },
    ],
    objectives: [
      {
        id: 'o1',
        description: 'Confirmar o sinal de Mical na viela da casa (1 Sm 19:12)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_window',
      },
      {
        id: 'o2',
        description: 'Escapar com Davi e Abisai até a Estrada de Ramá',
        completed: false,
        type: 'extract',
      },
      {
        id: 'o3',
        description: 'Bônus: Escapar sem disparar nenhum alarme',
        completed: false,
        optional: true,
        type: 'no_alarm',
      },
    ],
  };
}
