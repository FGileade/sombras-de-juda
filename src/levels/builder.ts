import type { TileType } from '../types';

export function createGrid(w: number, h: number, base: TileType): TileType[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => base));
}

export function fillRect(
  grid: TileType[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tile: TileType
): void {
  const maxH = grid.length;
  const maxW = grid[0].length;
  for (let ty = Math.max(0, y); ty < Math.min(maxH, y + h); ty++) {
    for (let tx = Math.max(0, x); tx < Math.min(maxW, x + w); tx++) {
      grid[ty][tx] = tile;
    }
  }
}

export function drawBorder(grid: TileType[][], tile: TileType): void {
  const h = grid.length;
  const w = grid[0].length;
  for (let x = 0; x < w; x++) {
    grid[0][x] = tile;
    grid[h - 1][x] = tile;
  }
  for (let y = 0; y < h; y++) {
    grid[y][0] = tile;
    grid[y][w - 1] = tile;
  }
}

export function setTile(grid: TileType[][], x: number, y: number, tile: TileType): void {
  if (y >= 0 && y < grid.length && x >= 0 && x < grid[0].length) {
    grid[y][x] = tile;
  }
}
