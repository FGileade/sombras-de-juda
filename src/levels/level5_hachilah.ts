import type { LevelDefinition } from '../types';
import { createGrid, drawBorder, fillRect, setTile } from './builder';

export function buildLevel5Hachilah(): LevelDefinition {
  const w = 28;
  const h = 22;
  const tiles = createGrid(w, h, 'sand');
  drawBorder(tiles, 'cliff');

  // Fortified Hill of Hachilah circular military barricade (ma'gal)
  fillRect(tiles, 2, 2, 24, 18, 'dirt');
  fillRect(tiles, 8, 5, 13, 12, 'stone_floor');
  fillRect(tiles, 12, 8, 5, 6, 'carpet'); // Royal center where Saul & Abner sleep!

  // Outer wooden/stone barricade ring with 3 tactical entry gaps
  fillRect(tiles, 7, 4, 15, 1, 'wall');
  fillRect(tiles, 7, 17, 15, 1, 'wall');
  fillRect(tiles, 7, 4, 1, 14, 'wall');
  fillRect(tiles, 21, 4, 1, 14, 'wall');

  // West gate (controlled by lever), South breach, East secret gap
  setTile(tiles, 7, 11, 'dirt'); // West Gate tile
  setTile(tiles, 14, 17, 'dirt');
  setTile(tiles, 15, 17, 'dirt'); // South barricade gap
  setTile(tiles, 21, 7, 'dirt');
  setTile(tiles, 21, 8, 'dirt'); // East barricade gap

  // Inner low-wall wagon ring cover
  fillRect(tiles, 10, 7, 2, 1, 'low_wall');
  fillRect(tiles, 17, 7, 2, 1, 'low_wall');
  fillRect(tiles, 10, 14, 2, 1, 'low_wall');
  fillRect(tiles, 17, 14, 2, 1, 'low_wall');

  return {
    id: 5,
    slug: 'hachilah',
    title: 'A Colina de Haquilá',
    subtitle: 'A lança e a bilha no coração do arraial real',
    scriptureRef: '1 Samuel 26:1–16',
    scriptureQuote:
      '“Toma agora a lança que está à sua cabeceira e a bilha de água, e vamo-nos.” — 1 Sm 26:11',
    briefing:
      'Ato final! Na madrugada silenciosa na Colina de Haquilá, o rei Saul e o general Abner dormem no centro do arraial fortificado cercado por fogueiras, vigias de elite e oficiais. Empregue todas as habilidades dos quatro heróis e o Plano Coordenado para apagar braseiros, penetrar o círculo real sem ferir o rei, tomar a Lança e a Bilha de Água de Saul e recuar até o Cume Oposto!',
    tacticalTip:
      'DICA FINAL: Apagar braseiros (com Abisai W ou clicando neles) reduz a visão noturna dos guardas e os atrai para reacender o fogo — crie aberturas e sincronize golpes no Modo Tático (ESPAÇO)!',
    timeOfDay: 'midnight',
    width: w,
    height: h,
    tiles,
    cameraStart: { x: 6.0, y: 12.0 },
    nonLethalDoctrine: true,
    heroes: [
      { id: 'davi', x: 3.0, y: 10.5, facing: 0 },
      { id: 'abisai', x: 3.0, y: 12.2, facing: 0 },
      { id: 'eleazar', x: 4.3, y: 10.2, facing: 0 },
      { id: 'sama', x: 4.3, y: 12.5, facing: 0 },
    ],
    props: [
      // King Saul sleeping at the exact center of the fortified camp!
      { id: 'saul_5', type: 'saul_sleeping', x: 14.5, y: 11.0 },

      // Dual royal objectives right beside King Saul
      {
        id: 'obj_spear',
        type: 'objective',
        x: 13.2,
        y: 10.2,
        label: 'Lança Real de Saul',
        objectiveId: 'o1',
      },
      {
        id: 'obj_jug',
        type: 'objective',
        x: 15.8,
        y: 11.8,
        label: 'Bilha de Água de Saul',
        objectiveId: 'o2',
      },

      // Royal tents & watchtowers
      { id: 't5_1', type: 'tent', x: 14.5, y: 6.2, w: 2.2, h: 1.6, color: '#7f1d1d' },
      { id: 't5_2', type: 'tent', x: 10.0, y: 11.0, w: 1.8, h: 1.6, color: '#334155' },
      { id: 't5_3', type: 'tent', x: 19.2, y: 11.0, w: 1.8, h: 1.6, color: '#334155' },
      { id: 'wt_5a', type: 'watchtower', x: 8.5, y: 5.5 },
      { id: 'wt_5b', type: 'watchtower', x: 20.0, y: 16.0 },

      // West barricade gate + lever
      { id: 'gate_5', type: 'gate', x: 7.5, y: 11.5, w: 1.0, h: 1.0, open: false, linkId: 'g5' },
      { id: 'lever_5', type: 'lever', x: 6.0, y: 14.5, label: 'Trava da Paliçada', linkId: 'g5' },

      // Two alarm shofars!
      { id: 'horn_5a', type: 'alarm_horn', x: 11.5, y: 9.2, sabotaged: false },
      { id: 'horn_5b', type: 'alarm_horn', x: 18.0, y: 13.5, sabotaged: false },

      // Amphora rack trap
      { id: 'amp_5', type: 'amphora_rack', x: 14.5, y: 15.0 },

      // Campfires & Extinguishable Braziers!
      { id: 'cf_5a', type: 'campfire', x: 11.5, y: 12.8, lit: true, radius: 4.4 },
      { id: 'cf_5b', type: 'campfire', x: 17.8, y: 8.8, lit: true, radius: 4.4 },
      { id: 'br_5a', type: 'brazier', x: 9.2, y: 8.5, lit: true, radius: 3.6 },
      { id: 'br_5b', type: 'brazier', x: 14.5, y: 16.0, lit: true, radius: 3.6 },
      { id: 'br_5c', type: 'brazier', x: 19.8, y: 7.5, lit: true, radius: 3.6 },

      // Supply wagons forming the ma'gal ring
      { id: 'wag_5a', type: 'wagon', x: 5.8, y: 7.0, w: 1.4, h: 0.9 },
      { id: 'wag_5b', type: 'wagon', x: 23.0, y: 12.8, w: 1.4, h: 0.9 },

      // Bushes & desert rocks
      { id: 'b5_1', type: 'bush', x: 5.2, y: 10.2 },
      { id: 'b5_2', type: 'bush', x: 6.0, y: 17.5 },
      { id: 'b5_3', type: 'bush', x: 12.2, y: 18.5 },
      { id: 'b5_4', type: 'bush', x: 18.5, y: 18.5 },
      { id: 'b5_5', type: 'bush', x: 23.5, y: 7.5 },
      { id: 'b5_6', type: 'bush', x: 12.2, y: 6.2 },
      { id: 'b5_7', type: 'bush', x: 17.5, y: 15.2 },
      { id: 'tr_5a', type: 'tree_olive', x: 3.5, y: 5.5 },
      { id: 'tr_5b', type: 'tree_olive', x: 24.5, y: 17.5 },
      { id: 'rk_5', type: 'rock', x: 24.0, y: 4.2, w: 1.4, h: 1.2 },

      // Extraction: Opposite Hilltop (far east ridge!)
      {
        id: 'ext_5',
        type: 'extraction',
        x: 24.8,
        y: 9.5,
        radius: 2.1,
        label: 'Cume Oposto de Haquilá',
      },
    ],
    enemies: [
      {
        id: 'e5_1',
        name: 'Sentinela Oeste',
        archetype: 'guard',
        faction: 'saul',
        x: 5.8,
        y: 15.2,
        facing: 1.5,
        waypoints: [
          { x: 5.8, y: 15.2, wait: 2.4, lookAngle: 1.5 },
          { x: 5.8, y: 18.2, wait: 2.4, lookAngle: 0.2 },
        ],
      },
      {
        id: 'e5_2',
        name: 'Batedor da Paliçada',
        archetype: 'scout',
        faction: 'saul',
        x: 11.5,
        y: 18.8,
        facing: 3.0,
        waypoints: [
          { x: 10.0, y: 18.8, wait: 2.0, lookAngle: 2.8 },
          { x: 16.5, y: 18.8, wait: 2.0, lookAngle: -1.5 },
        ],
      },
      {
        id: 'e5_3',
        name: 'Vigia da Torre Norte',
        archetype: 'lookout',
        faction: 'saul',
        x: 9.8,
        y: 6.5,
        facing: 1.4,
        waypoints: [{ x: 9.8, y: 6.5, wait: 2.6, lookAngle: 1.4 }],
      },
      {
        id: 'e5_4',
        name: 'Capitão Abner (Guarda Real)',
        archetype: 'captain',
        faction: 'saul',
        x: 13.0,
        y: 8.6,
        facing: 1.5,
        waypoints: [
          { x: 12.2, y: 8.6, wait: 2.5, lookAngle: 1.6 },
          { x: 16.6, y: 8.6, wait: 2.5, lookAngle: 1.6 },
        ],
      },
      {
        id: 'e5_5',
        name: 'Capitão do Círculo Sul',
        archetype: 'captain',
        faction: 'saul',
        x: 14.5,
        y: 15.2,
        facing: -1.5,
        waypoints: [
          { x: 12.5, y: 15.2, wait: 2.2, lookAngle: 1.5 },
          { x: 16.8, y: 15.2, wait: 2.2, lookAngle: -1.5 },
        ],
      },
      {
        id: 'e5_6',
        name: 'Sentinela Real Interno',
        archetype: 'guard',
        faction: 'saul',
        x: 17.5,
        y: 11.2,
        facing: 3.1,
        waypoints: [
          { x: 17.5, y: 10.0, wait: 2.2, lookAngle: 3.0 },
          { x: 17.5, y: 13.2, wait: 2.2, lookAngle: 2.4 },
        ],
      },
      {
        id: 'e5_7',
        name: 'Batedor Leste',
        archetype: 'scout',
        faction: 'saul',
        x: 22.8,
        y: 8.0,
        facing: 1.8,
        waypoints: [
          { x: 22.8, y: 6.5, wait: 2.2, lookAngle: 2.2 },
          { x: 22.8, y: 11.2, wait: 2.2, lookAngle: -1.5 },
        ],
      },
      {
        id: 'e5_8',
        name: 'Vigia do Cume',
        archetype: 'lookout',
        faction: 'saul',
        x: 23.0,
        y: 15.5,
        facing: -1.8,
        waypoints: [{ x: 23.0, y: 15.5, wait: 2.8, lookAngle: -1.8 }],
      },
    ],
    objectives: [
      {
        id: 'o1',
        description: 'Tomar a Lança Real à cabeceira de Saul (1 Sm 26:11)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_spear',
      },
      {
        id: 'o2',
        description: 'Tomar a Bilha de Água de Saul sem feri-lo (1 Sm 26:12)',
        completed: false,
        type: 'interact',
        targetPropId: 'obj_jug',
      },
      {
        id: 'o3',
        description: 'Recuar com toda a equipe até o Cume Oposto de Haquilá',
        completed: false,
        type: 'extract',
      },
      {
        id: 'o4',
        description: 'Bônus: Infiltração Fantasma — zero alarmes disparados',
        completed: false,
        optional: true,
        type: 'no_alarm',
      },
    ],
  };
}
