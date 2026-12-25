import type { LevelDefinition } from '../types';
import { createGrid, drawBorder, fillRect, setTile } from './builder';

export function buildLevel2Nob(): LevelDefinition {
  const w = 24;
  const h = 19;
  const tiles = createGrid(w, h, 'sand');
  drawBorder(tiles, 'wall');

  // Priestly Sanctuary courtyard of Nob
  fillRect(tiles, 2, 2, 20, 15, 'stone_floor');
  fillRect(tiles, 1, 12, 8, 6, 'grass');
  fillRect(tiles, 16, 1, 7, 5, 'grass');

  // Inner Sanctuary carpet hall (where bread & Goliath's sword rest)
  fillRect(tiles, 9, 3, 6, 5, 'carpet');
  fillRect(tiles, 8, 2, 8, 1, 'wall');
  fillRect(tiles, 8, 2, 1, 7, 'wall');
  fillRect(tiles, 15, 2, 1, 7, 'wall');
  fillRect(tiles, 8, 8, 8, 1, 'wall');
  setTile(tiles, 11, 8, 'stone_floor');
  setTile(tiles, 12, 8, 'stone_floor');
  setTile(tiles, 15, 5, 'stone_floor'); // Side sanctuary entrance!

  // Low courtyard walls & cloisters
  fillRect(tiles, 4, 9, 3, 1, 'low_wall');
  fillRect(tiles, 17, 9, 3, 1, 'low_wall');
  fillRect(tiles, 10, 13, 4, 1, 'low_wall');

  return {
    id: 2,
    slug: 'nob',
    title: 'O Santuário de Nobe',
    subtitle: 'Os pães sagrados e a espada de Golias sob o olhar de Doegue',
    scriptureRef: '1 Samuel 21:1–9',
    scriptureQuote:
      '“A espada de Golias, o filisteu, está aqui enrolada num pano atrás do éfode.” — 1 Sm 21:9',
    briefing:
      'Na alvorada em Nobe, o sacerdote Aimeleque oferece sustento a Davi, mas Doegue, o edomita, e seus informantes vigiam o pátio do santuário. Com a chegada do valente Eleazar — único capaz de subjugar Capitães blindados silenciosamente — recolha os Pães Consagrados e a Espada de Golias, e parta para Adulão.',
    tacticalTip:
      'DICA TÁTICA: Use o Assobio (Q) de Eleazar para atrair um guarda isolado e Subjugar Capitão (E) contra oficiais com elmo dourado. Não deixe corpos à vista!',
    timeOfDay: 'dawn',
    width: w,
    height: h,
    tiles,
    cameraStart: { x: 6.5, y: 13.5 },
    nonLethalDoctrine: false,
    heroes: [
      { id: 'davi', x: 2.8, y: 15.5, facing: -0.7 },
      { id: 'abisai', x: 4.2, y: 16.0, facing: -0.7 },
      { id: 'eleazar', x: 3.5, y: 14.2, facing: -0.7 },
    ],
    props: [
      // Sanctuary linen tents & priestly houses
      { id: 't_sanc1', type: 'tent', x: 5.0, y: 4.5, w: 2.2, h: 1.8, color: '#2b547e' },
      { id: 't_sanc2', type: 'tent', x: 19.5, y: 13.5, w: 2.1, h: 1.8, color: '#6b2d5c' },
      { id: 'h_priest', type: 'house', x: 19.5, y: 5.5, w: 2.2, h: 2.0, height: 2.2 },

      // Objectives
      {
        id: 'obj_bread',
        type: 'objective',
        x: 10.5,
        y: 5.0,
        label: 'Pães Consagrados',
        objectiveId: 'o1',
      },
      {
        id: 'obj_sword',
        type: 'objective',
        x: 13.5,
        y: 4.8,
        label: 'Espada de Golias',
        objectiveId: 'o2',
      },

      // Alarm horn in courtyard
      { id: 'horn_2', type: 'alarm_horn', x: 16.5, y: 11.2, sabotaged: false },

      // Amphora rack trap near Doeg's patrol
      { id: 'amp_2', type: 'amphora_rack', x: 12.5, y: 10.6 },

      // Braziers
      { id: 'br_2a', type: 'brazier', x: 9.5, y: 9.5, lit: true },
      { id: 'br_2b', type: 'brazier', x: 14.5, y: 9.5, lit: true },

      // Bushes & trees
      { id: 'b2_1', type: 'bush', x: 5.5, y: 12.2 },
      { id: 'b2_2', type: 'bush', x: 7.5, y: 7.5 },
      { id: 'b2_3', type: 'bush', x: 16.8, y: 7.2 },
      { id: 'b2_4', type: 'bush', x: 14.8, y: 14.8 },
      { id: 'b2_5', type: 'bush', x: 18.0, y: 2.8 },
      { id: 'tr_2a', type: 'tree_cypress', x: 3.0, y: 6.5 },
      { id: 'tr_2b', type: 'tree_cypress', x: 21.0, y: 9.5 },
      { id: 'tr_2c', type: 'tree_olive', x: 7.0, y: 15.8 },
      { id: 'well_2', type: 'well', x: 8.5, y: 12.0 },
      { id: 'wag_2', type: 'wagon', x: 15.0, y: 13.0, w: 1.5, h: 0.9 },

      // Extraction to Cave of Adullam
      {
        id: 'ext_2',
        type: 'extraction',
        x: 21.2,
        y: 2.8,
        radius: 1.9,
        label: 'Trilha de Adulão',
      },
    ],
    enemies: [
      {
        id: 'e2_1',
        name: 'Espião de Doegue',
        archetype: 'guard',
        faction: 'doeg',
        x: 6.5,
        y: 10.5,
        facing: 1.5,
        waypoints: [
          { x: 6.5, y: 10.5, wait: 2.2, lookAngle: 1.6 },
          { x: 6.5, y: 6.5, wait: 2.4, lookAngle: 0.1 },
        ],
      },
      {
        id: 'e2_2',
        name: 'Capitão de Doegue',
        archetype: 'captain',
        faction: 'doeg',
        x: 11.8,
        y: 10.8,
        facing: 1.5,
        waypoints: [
          { x: 11.8, y: 10.8, wait: 2.4, lookAngle: 1.6 },
          { x: 14.2, y: 10.8, wait: 2.0, lookAngle: -1.5 },
        ],
      },
      {
        id: 'e2_3',
        name: 'Vigia do Éfode',
        archetype: 'lookout',
        faction: 'doeg',
        x: 12.0,
        y: 6.5,
        facing: 1.6,
        waypoints: [{ x: 12.0, y: 6.5, wait: 2.8, lookAngle: 1.6 }],
      },
      {
        id: 'e2_4',
        name: 'Batedor Edomita',
        archetype: 'scout',
        faction: 'doeg',
        x: 16.5,
        y: 9.8,
        facing: 2.4,
        waypoints: [
          { x: 16.5, y: 9.8, wait: 2.0, lookAngle: 2.4 },
          { x: 16.5, y: 5.5, wait: 2.2, lookAngle: -0.4 },
        ],
      },
      {
        id: 'e2_5',
        name: 'Sentinela do Pátio Leste',
        archetype: 'guard',
        faction: 'doeg',
        x: 17.8,
        y: 14.5,
        facing: 3.1,
        waypoints: [
          { x: 17.8, y: 14.5, wait: 2.2, lookAngle: 3.1 },
          { x: 13.0, y: 15.2, wait: 2.2, lookAngle: -1.6 },
        ],
      },
      {
        id: 'e2_6',
        name: 'Guarda da Saída',
        archetype: 'guard',
        faction: 'doeg',
        x: 19.2,
        y: 3.2,
        facing: 2.6,
        waypoints: [
          { x: 19.2, y: 3.2, wait: 2.5, lookAngle: 2.6 },
          { x: 17.2, y: 3.2, wait: 2.5, lookAngle: 1.2 },
        ],
      },
    ],
    objectives: [
      {
        id: 'o1',
        description: 'Recolher os Pães Consagrados no Santuário (1 Sm 21:6)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_bread',
      },
      {
        id: 'o2',
        description: 'Recuperar a Espada de Golias atrás do Éfode (1 Sm 21:9)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_sword',
      },
      {
        id: 'o3',
        description: 'Fugir com todos os heróis pela Trilha de Adulão',
        completed: false,
        type: 'extract',
      },
      {
        id: 'o4',
        description: 'Bônus: Sair de Nobe sem disparar alarmes',
        completed: false,
        optional: true,
        type: 'no_alarm',
      },
    ],
  };
}
