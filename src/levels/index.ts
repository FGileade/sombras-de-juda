import type { LevelDefinition } from '../types';
import { buildLevel1Gibeah } from './level1_gibeah';
import { buildLevel2Nob } from './level2_nob';
import { buildLevel3Bethlehem } from './level3_bethlehem';
import { buildLevel4EnGedi } from './level4_engedi';
import { buildLevel5Hachilah } from './level5_hachilah';

export function buildAllLevels(): LevelDefinition[] {
  return [
    buildLevel1Gibeah(),
    buildLevel2Nob(),
    buildLevel3Bethlehem(),
    buildLevel4EnGedi(),
    buildLevel5Hachilah(),
  ];
}
