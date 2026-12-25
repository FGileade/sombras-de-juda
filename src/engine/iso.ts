import type { Prop, TileType, Vec2 } from '../types';

export const TILE_W = 84;
export const TILE_H = 42;
export const ELEV_PX = 26;

export function worldToScreen(wx: number, wy: number, wz = 0): Vec2 {
  return {
    x: (wx - wy) * (TILE_W * 0.5),
    y: (wx + wy) * (TILE_H * 0.5) - wz * ELEV_PX,
  };
}

export function screenToWorld(sx: number, sy: number): Vec2 {
  const halfW = TILE_W * 0.5;
  const halfH = TILE_H * 0.5;
  return {
    x: (sx / halfW + sy / halfH) * 0.5,
    y: (sy / halfH - sx / halfW) * 0.5,
  };
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * clamp(t, 0, 1));
}

export function isTileBlockingMove(tile: TileType): boolean {
  return tile === 'water' || tile === 'cliff' || tile === 'wall' || tile === 'low_wall';
}

export function isTileBlockingHighLOS(tile: TileType): boolean {
  return tile === 'cliff' || tile === 'wall';
}

export function isTileBlockingLowLOS(tile: TileType): boolean {
  return tile === 'cliff' || tile === 'wall' || tile === 'low_wall';
}

export function isPropBlockingMove(prop: Prop): boolean {
  switch (prop.type) {
    case 'house':
    case 'tent':
    case 'watchtower':
    case 'well':
    case 'wagon':
    case 'rock':
    case 'campfire':
    case 'tree_olive':
    case 'tree_palm':
    case 'tree_cypress':
    case 'saul_sleeping':
      return true;
    case 'gate':
      return !prop.open;
    default:
      return false;
  }
}

export function isPropBlockingLOS(prop: Prop): boolean {
  switch (prop.type) {
    case 'house':
    case 'tent':
    case 'watchtower':
    case 'rock':
      return true;
    case 'gate':
      return !prop.open;
    default:
      return false;
  }
}

export function isPropBlockingLowLOS(prop: Prop): boolean {
  if (isPropBlockingLOS(prop)) return true;
  return prop.type === 'wagon' || prop.type === 'well';
}

export function pointInPropFootprint(wx: number, wy: number, prop: Prop, padding = 0): boolean {
  const pw = prop.w ?? 1;
  const ph = prop.h ?? 1;
  const halfW = pw * 0.5 + padding;
  const halfH = ph * 0.5 + padding;
  return (
    wx >= prop.x - halfW &&
    wx <= prop.x + halfW &&
    wy >= prop.y - halfH &&
    wy <= prop.y + halfH
  );
}

export interface WorldCollisionContext {
  width: number;
  height: number;
  tiles: TileType[][];
  props: Prop[];
}

export function isWalkableTile(ctx: WorldCollisionContext, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= ctx.width || ty >= ctx.height) return false;
  const tile = ctx.tiles[ty][tx];
  if (isTileBlockingMove(tile)) return false;
  const cx = tx + 0.5;
  const cy = ty + 0.5;
  for (const prop of ctx.props) {
    if (!isPropBlockingMove(prop)) continue;
    // Trees and campfires have tighter collision radius so paths stay navigable
    if (
      prop.type === 'tree_olive' ||
      prop.type === 'tree_palm' ||
      prop.type === 'tree_cypress' ||
      prop.type === 'campfire'
    ) {
      if (Math.hypot(cx - prop.x, cy - prop.y) < 0.42) return false;
    } else if (pointInPropFootprint(cx, cy, prop, -0.08)) {
      return false;
    }
  }
  return true;
}

export function isWalkablePoint(ctx: WorldCollisionContext, wx: number, wy: number): boolean {
  if (wx < 0.25 || wy < 0.25 || wx >= ctx.width - 0.25 || wy >= ctx.height - 0.25) return false;
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  const tile = ctx.tiles[ty][tx];
  if (isTileBlockingMove(tile)) return false;
  for (const prop of ctx.props) {
    if (!isPropBlockingMove(prop)) continue;
    if (
      prop.type === 'tree_olive' ||
      prop.type === 'tree_palm' ||
      prop.type === 'tree_cypress' ||
      prop.type === 'campfire'
    ) {
      if (Math.hypot(wx - prop.x, wy - prop.y) < 0.45) return false;
    } else if (pointInPropFootprint(wx, wy, prop, 0.08)) {
      return false;
    }
  }
  return true;
}

export function isPointBlockingLOS(
  ctx: WorldCollisionContext,
  wx: number,
  wy: number,
  checkLowCover = false
): boolean {
  if (wx < 0 || wy < 0 || wx >= ctx.width || wy >= ctx.height) return true;
  const tx = Math.floor(wx);
  const ty = Math.floor(wy);
  const tile = ctx.tiles[ty][tx];
  if (checkLowCover ? isTileBlockingLowLOS(tile) : isTileBlockingHighLOS(tile)) {
    return true;
  }
  for (const prop of ctx.props) {
    const blocks = checkLowCover ? isPropBlockingLowLOS(prop) : isPropBlockingLOS(prop);
    if (blocks && pointInPropFootprint(wx, wy, prop, -0.02)) {
      return true;
    }
  }
  return false;
}

export function hasLineOfSight(
  ctx: WorldCollisionContext,
  from: Vec2,
  to: Vec2,
  checkLowCover = false
): boolean {
  const totalDist = dist(from, to);
  if (totalDist < 0.15) return true;
  const steps = Math.ceil(totalDist / 0.18);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = from.x + (to.x - from.x) * t;
    const py = from.y + (to.y - from.y) * t;
    if (isPointBlockingLOS(ctx, px, py, checkLowCover)) {
      return false;
    }
  }
  return true;
}

export function castVisionRay(
  ctx: WorldCollisionContext,
  origin: Vec2,
  angle: number,
  maxRange: number,
  checkLowCover = false
): Vec2 {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const step = 0.16;
  let d = 0.25;
  while (d < maxRange) {
    const px = origin.x + dx * d;
    const py = origin.y + dy * d;
    if (isPointBlockingLOS(ctx, px, py, checkLowCover)) {
      // Binary refine for clean edges against walls
      let lo = d - step;
      let hi = d;
      for (let k = 0; k < 4; k++) {
        const mid = (lo + hi) * 0.5;
        if (isPointBlockingLOS(ctx, origin.x + dx * mid, origin.y + dy * mid, checkLowCover)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      return { x: origin.x + dx * lo, y: origin.y + dy * lo };
    }
    d += step;
  }
  return { x: origin.x + dx * maxRange, y: origin.y + dy * maxRange };
}

export function computeVisionPolygon(
  ctx: WorldCollisionContext,
  origin: Vec2,
  facing: number,
  halfAngle: number,
  range: number,
  rayCount = 26,
  checkLowCover = false
): Vec2[] {
  const pts: Vec2[] = [origin];
  for (let i = 0; i <= rayCount; i++) {
    const t = i / rayCount;
    const angle = facing - halfAngle + t * halfAngle * 2;
    pts.push(castVisionRay(ctx, origin, angle, range, checkLowCover));
  }
  return pts;
}

export function findNearestWalkableTile(
  ctx: WorldCollisionContext,
  wx: number,
  wy: number
): Vec2 | null {
  const startTx = clamp(Math.floor(wx), 0, ctx.width - 1);
  const startTy = clamp(Math.floor(wy), 0, ctx.height - 1);
  if (isWalkableTile(ctx, startTx, startTy)) {
    return { x: startTx + 0.5, y: startTy + 0.5 };
  }
  for (let r = 1; r <= 6; r++) {
    let best: Vec2 | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = startTx + dx;
        const ty = startTy + dy;
        if (isWalkableTile(ctx, tx, ty)) {
          const d = Math.hypot(tx + 0.5 - wx, ty + 0.5 - wy);
          if (d < bestD) {
            bestD = d;
            best = { x: tx + 0.5, y: ty + 0.5 };
          }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

export function findPath(
  ctx: WorldCollisionContext,
  start: Vec2,
  goal: Vec2
): Vec2[] {
  const goalSnap = isWalkablePoint(ctx, goal.x, goal.y)
    ? goal
    : findNearestWalkableTile(ctx, goal.x, goal.y);
  if (!goalSnap) return [];

  const startTx = clamp(Math.floor(start.x), 0, ctx.width - 1);
  const startTy = clamp(Math.floor(start.y), 0, ctx.height - 1);
  const goalTx = clamp(Math.floor(goalSnap.x), 0, ctx.width - 1);
  const goalTy = clamp(Math.floor(goalSnap.y), 0, ctx.height - 1);

  if (startTx === goalTx && startTy === goalTy) {
    return [goalSnap];
  }

  const size = ctx.width * ctx.height;
  const gScore = new Float32Array(size).fill(Infinity);
  const fScore = new Float32Array(size).fill(Infinity);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const openSet: number[] = [];

  const key = (tx: number, ty: number) => ty * ctx.width + tx;
  const startKey = key(startTx, startTy);
  const goalKey = key(goalTx, goalTy);

  gScore[startKey] = 0;
  fScore[startKey] = Math.hypot(goalTx - startTx, goalTy - startTy);
  openSet.push(startKey);

  let iterations = 0;
  const maxIterations = 2400;

  while (openSet.length > 0 && iterations < maxIterations) {
    iterations++;
    let bestIdx = 0;
    let bestF = fScore[openSet[0]];
    for (let i = 1; i < openSet.length; i++) {
      const f = fScore[openSet[i]];
      if (f < bestF) {
        bestF = f;
        bestIdx = i;
      }
    }
    const current = openSet[bestIdx];
    openSet[bestIdx] = openSet[openSet.length - 1];
    openSet.pop();

    if (current === goalKey) {
      const raw: Vec2[] = [];
      let curr = current;
      while (curr !== -1 && curr !== startKey) {
        const cx = curr % ctx.width;
        const cy = Math.floor(curr / ctx.width);
        raw.push({ x: cx + 0.5, y: cy + 0.5 });
        curr = cameFrom[curr];
      }
      raw.reverse();
      if (raw.length > 0) {
        raw[raw.length - 1] = goalSnap;
      }
      return smoothPath(ctx, start, raw);
    }

    if (closed[current]) continue;
    closed[current] = 1;

    const cx = current % ctx.width;
    const cy = Math.floor(current / ctx.width);

    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= ctx.width || ny >= ctx.height) continue;
      if (!isWalkableTile(ctx, nx, ny)) continue;
      // Prevent corner clipping on diagonals
      if (dx !== 0 && dy !== 0) {
        if (!isWalkableTile(ctx, cx + dx, cy) || !isWalkableTile(ctx, cx, cy + dy)) {
          continue;
        }
      }
      const nKey = key(nx, ny);
      if (closed[nKey]) continue;

      const shallowPenalty = ctx.tiles[ny][nx] === 'shallow' ? 0.35 : 0;
      const tentativeG = gScore[current] + cost + shallowPenalty;
      if (tentativeG < gScore[nKey]) {
        cameFrom[nKey] = current;
        gScore[nKey] = tentativeG;
        fScore[nKey] = tentativeG + Math.hypot(goalTx - nx, goalTy - ny);
        openSet.push(nKey);
      }
    }
  }

  return [];
}

function hasClearWalkLine(ctx: WorldCollisionContext, a: Vec2, b: Vec2): boolean {
  const d = dist(a, b);
  if (d < 0.2) return true;
  const steps = Math.ceil(d / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    if (!isWalkablePoint(ctx, px, py)) return false;
  }
  return true;
}

function smoothPath(ctx: WorldCollisionContext, start: Vec2, path: Vec2[]): Vec2[] {
  if (path.length <= 1) return path;
  const result: Vec2[] = [];
  let anchor = start;
  let i = 0;
  while (i < path.length) {
    let farthest = i;
    for (let j = Math.min(path.length - 1, i + 5); j > i; j--) {
      if (hasClearWalkLine(ctx, anchor, path[j])) {
        farthest = j;
        break;
      }
    }
    result.push(path[farthest]);
    anchor = path[farthest];
    i = farthest + 1;
  }
  return result;
}
