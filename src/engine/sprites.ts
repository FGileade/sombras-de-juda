import propBushUrl from '../assets/prop_bush.webp';
import propHouseUrl from '../assets/prop_house.webp';
import propTentBlueUrl from '../assets/prop_tent_blue.webp';
import propTentRedUrl from '../assets/prop_tent_red.webp';
import propTreeOliveUrl from '../assets/prop_tree_olive.webp';
import propWatchtowerUrl from '../assets/prop_watchtower.webp';

export interface SpriteBank {
  house: HTMLImageElement;
  tentRed: HTMLImageElement;
  tentBlue: HTMLImageElement;
  watchtower: HTMLImageElement;
  treeOlive: HTMLImageElement;
  bush: HTMLImageElement;
}

function loadImg(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

export function createSpriteBank(): SpriteBank {
  return {
    house: loadImg(propHouseUrl),
    tentRed: loadImg(propTentRedUrl),
    tentBlue: loadImg(propTentBlueUrl),
    watchtower: loadImg(propWatchtowerUrl),
    treeOlive: loadImg(propTreeOliveUrl),
    bush: loadImg(propBushUrl),
  };
}
