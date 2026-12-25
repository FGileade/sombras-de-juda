import type { LevelDefinition } from '../types';
import { createGrid, drawBorder, fillRect, setTile } from './builder';

export function buildLevel3Bethlehem(): LevelDefinition {
  const w = 26;
  const h = 20;
  const tiles = createGrid(w, h, 'sand');
  drawBorder(tiles, 'wall');

  // Valley of Rephaim approach + Bethlehem gate plaza
  fillRect(tiles, 2, 2, 22, 16, 'dirt');
  fillRect(tiles, 12, 3, 12, 14, 'cobble');
  fillRect(tiles, 1, 13, 10, 6, 'grass');

  // Fortified Philistine inner barricade wall with gate at (13, 10) and breach at (13, 4)
  fillRect(tiles, 13, 2, 1, 16, 'wall');
  setTile(tiles, 13, 10, 'cobble'); // Main gate
  setTile(tiles, 13, 4, 'dirt'); // Narrow northern breach!
  setTile(tiles, 13, 5, 'dirt');

  // Low stone cover near gate & market
  fillRect(tiles, 7, 8, 3, 1, 'low_wall');
  fillRect(tiles, 16, 7, 3, 1, 'low_wall');
  fillRect(tiles, 17, 13, 3, 1, 'low_wall');

  return {
    id: 3,
    slug: 'bethlehem',
    title: 'A Cisterna de Belém',
    subtitle: 'A incursão lendária dos Três Valentes pelo acampamento filisteu',
    scriptureRef: '2 Samuel 23:13–17',
    scriptureQuote:
      '“Romperam aqueles três valentes pelo arraial dos filisteus, e tiraram água da cisterna de Belém, junto à porta.” — 2 Sm 23:16',
    briefing:
      'Os filisteus ocuparam Belém e acamparam no Vale de Refaim. Da caverna de Adulão, Davi suspirou pela água da cisterna de sua terra natal. Comande os valentes Abisai, Eleazar e o batedor Sama para sabotar o shofar filisteu, atravessar o arraial inimigo ao entardecer, encher o odre na Cisterna de Belém e regressar a salvo!',
    tacticalTip:
      'DICA TÁTICA: Sama chegou ao esquadrão! Use Laço de Corda (Q) nas rotas de patrulha, Olho de Águia (W) para mapear todos os cones e Sabotagem (E) no shofar de alarme!',
    timeOfDay: 'dusk',
    width: w,
    height: h,
    tiles,
    cameraStart: { x: 6.5, y: 14.5 },
    nonLethalDoctrine: false,
    heroes: [
      { id: 'abisai', x: 3.0, y: 15.8, facing: -0.5 },
      { id: 'eleazar', x: 4.2, y: 16.6, facing: -0.5 },
      { id: 'sama', x: 2.8, y: 14.3, facing: -0.5 },
    ],
    props: [
      // Philistine crimson war tents & Bethlehem limestone houses
      { id: 't3_1', type: 'tent', x: 6.5, y: 4.5, w: 2.2, h: 1.8, color: '#991b1b' },
      { id: 't3_2', type: 'tent', x: 8.5, y: 12.2, w: 2.0, h: 1.7, color: '#991b1b' },
      { id: 'h3_1', type: 'house', x: 22.0, y: 4.5, w: 2.4, h: 2.2, height: 2.5 },
      { id: 'h3_2', type: 'house', x: 22.0, y: 15.0, w: 2.4, h: 2.2, height: 2.4 },
      { id: 'wt_3', type: 'watchtower', x: 15.2, y: 3.2 },

      // Bethlehem Cistern (Well + Objective right beside it!)
      { id: 'well_beth', type: 'well', x: 21.0, y: 10.0 },
      {
        id: 'obj_well',
        type: 'objective',
        x: 19.6,
        y: 10.0,
        label: 'Cisterna de Belém (Encher Odre)',
        objectiveId: 'o1',
      },

      // Main gate & lever
      { id: 'gate_3', type: 'gate', x: 13.5, y: 10.5, w: 1.0, h: 1.0, open: false, linkId: 'g3' },
      { id: 'lever_3', type: 'lever', x: 11.2, y: 6.8, label: 'Guincho da Porta', linkId: 'g3' },

      // Alarm shofar (Sabotage target for Sama!)
      { id: 'horn_3', type: 'alarm_horn', x: 16.0, y: 10.5, sabotaged: false },

      // Amphora trap
      { id: 'amp_3', type: 'amphora_rack', x: 18.2, y: 11.5 },

      // Campfires & braziers
      { id: 'cf_3', type: 'campfire', x: 9.2, y: 9.2, lit: true, radius: 4.6 },
      { id: 'br_3a', type: 'brazier', x: 15.2, y: 8.0, lit: true },
      { id: 'br_3b', type: 'brazier', x: 19.2, y: 7.5, lit: true },

      // Cover bushes & wagons
      { id: 'b3_1', type: 'bush', x: 5.5, y: 14.2 },
      { id: 'b3_2', type: 'bush', x: 5.2, y: 8.8 },
      { id: 'b3_3', type: 'bush', x: 11.5, y: 14.5 },
      { id: 'b3_4', type: 'bush', x: 15.5, y: 5.5 },
      { id: 'b3_5', type: 'bush', x: 15.8, y: 15.2 },
      { id: 'b3_6', type: 'bush', x: 20.5, y: 13.0 },
      { id: 'wag_3', type: 'wagon', x: 10.5, y: 4.8, w: 1.5, h: 0.9 },
      { id: 'tr_3a', type: 'tree_olive', x: 3.5, y: 11.0 },
      { id: 'tr_3b', type: 'tree_olive', x: 19.5, y: 16.5 },

      // Extraction back to Adullam canyon mouth!
      {
        id: 'ext_3',
        type: 'extraction',
        x: 3.5,
        y: 15.8,
        radius: 2.1,
        label: 'Retorno a Adulão',
      },
    ],
    enemies: [
      {
        id: 'e3_1',
        name: 'Sentinela Filisteu',
        archetype: 'guard',
        faction: 'philistine',
        x: 6.8,
        y: 10.5,
        facing: 0.4,
        waypoints: [
          { x: 6.8, y: 10.5, wait: 2.2, lookAngle: 0.4 },
          { x: 6.8, y: 12.8, wait: 2.2, lookAngle: -0.6 },
        ],
      },
      {
        id: 'e3_2',
        name: 'Batedor de Refaim',
        archetype: 'scout',
        faction: 'philistine',
        x: 11.8,
        y: 8.5,
        facing: 2.6,
        waypoints: [
          { x: 11.8, y: 8.5, wait: 2.0, lookAngle: 2.7 },
          { x: 11.8, y: 4.5, wait: 2.2, lookAngle: 0.2 },
        ],
      },
      {
        id: 'e3_3',
        name: 'Vigia da Torre',
        archetype: 'lookout',
        faction: 'philistine',
        x: 15.5,
        y: 4.8,
        facing: 2.2,
        waypoints: [{ x: 15.5, y: 4.8, wait: 2.6, lookAngle: 2.2 }],
      },
      {
        id: 'e3_4',
        name: 'Capitão Filisteu',
        archetype: 'captain',
        faction: 'philistine',
        x: 17.5,
        y: 9.8,
        facing: 3.1,
        waypoints: [
          { x: 17.5, y: 9.8, wait: 2.4, lookAngle: 3.1 },
          { x: 17.5, y: 12.2, wait: 2.2, lookAngle: 1.5 },
        ],
      },
      {
        id: 'e3_5',
        name: 'Guarda da Cisterna',
        archetype: 'guard',
        faction: 'philistine',
        x: 19.6,
        y: 8.4,
        facing: 1.8,
        waypoints: [
          { x: 19.6, y: 8.4, wait: 2.4, lookAngle: 2.0 },
          { x: 19.6, y: 12.2, wait: 2.2, lookAngle: -1.4 },
        ],
      },
      {
        id: 'e3_6',
        name: 'Patrulha da Muralha',
        archetype: 'guard',
        faction: 'philistine',
        x: 15.0,
        y: 15.5,
        facing: 3.0,
        waypoints: [
          { x: 15.0, y: 15.5, wait: 2.0, lookAngle: -1.5 },
          { x: 18.8, y: 15.5, wait: 2.0, lookAngle: -1.8 },
        ],
      },
      {
        id: 'e3_7',
        name: 'Lanceiro do Norte',
        archetype: 'guard',
        faction: 'philistine',
        x: 18.2,
        y: 5.5,
        facing: 1.5,
        waypoints: [
          { x: 18.2, y: 5.5, wait: 2.2, lookAngle: 1.5 },
          { x: 20.5, y: 6.2, wait: 2.2, lookAngle: 2.4 },
        ],
      },
    ],
    objectives: [
      {
        id: 'o1',
        description: 'Tirar água da Cisterna junto à Porta de Belém (2 Sm 23:16)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_well',
      },
      {
        id: 'o2',
        description: 'Retornar com os Três Valentes à zona de extração de Adulão',
        completed: false,
        type: 'extract',
      },
      {
        id: 'o3',
        description: 'Bônus: Completar a incursão sem disparar o shofar filisteu',
        completed: false,
        optional: true,
        type: 'no_alarm',
      },
    ],
  };
}
