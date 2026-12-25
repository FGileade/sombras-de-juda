import type {
  Enemy,
  Hero,
  LevelDefinition,
  NoiseRipple,
  Particle,
  Projectile,
  Prop,
  SkillSlot,
  TileType,
  TimeOfDay,
  Vec2,
} from '../types';
import { getEffectiveVisionRange } from './ai';
import { HERO_DEFS } from './heroes';
import {
  computeVisionPolygon,
  dist,
  ELEV_PX,
  TILE_H,
  TILE_W,
  worldToScreen,
  type WorldCollisionContext,
} from './iso';

export interface CameraState {
  x: number; // screen-space offset in world isometric pixels
  y: number;
  zoom: number;
}

export interface RenderContextData {
  level: LevelDefinition;
  heroes: Hero[];
  enemies: Enemy[];
  props: Prop[];
  ripples: NoiseRipple[];
  particles: Particle[];
  projectiles: Projectile[];
  camera: CameraState;
  time: number;
  tacticalMode: boolean;
  showAllCones: boolean;
  hoveredWorld: Vec2 | null;
  hoveredEnemyId: string | null;
  hoveredPropId: string | null;
  activeSkillSlot: SkillSlot | null;
  primaryHero: Hero | null;
  selectionBox: { x1: number; y1: number; x2: number; y2: number } | null;
  eagleEyeActive: boolean;
  alarmLevel: number;
}

const TILE_PALETTES: Record<
  TileType,
  { base: string; alt: string; stroke: string; elev?: number; top?: string; left?: string; right?: string }
> = {
  sand: { base: '#caa571', alt: '#c29b66', stroke: 'rgba(90,62,32,0.16)' },
  cobble: { base: '#9e927f', alt: '#928673', stroke: 'rgba(42,36,28,0.28)' },
  grass: { base: '#6f854b', alt: '#647a43', stroke: 'rgba(38,52,24,0.2)' },
  stone_floor: { base: '#b9aa8d', alt: '#afa082', stroke: 'rgba(72,58,38,0.28)' },
  dirt: { base: '#9d7d57', alt: '#93734e', stroke: 'rgba(62,42,22,0.18)' },
  water: { base: '#2b6a7c', alt: '#255f70', stroke: 'rgba(180,235,245,0.22)' },
  shallow: { base: '#578d92', alt: '#4e8388', stroke: 'rgba(205,235,235,0.25)' },
  carpet: { base: '#8c3128', alt: '#7e2a22', stroke: 'rgba(225,180,95,0.38)' },
  cave_floor: { base: '#544d46', alt: '#4b453e', stroke: 'rgba(24,20,18,0.32)' },
  low_wall: {
    base: '#9f8f76',
    alt: '#95856c',
    stroke: 'rgba(45,35,22,0.45)',
    elev: 0.55,
    top: '#c4b397',
    left: '#8e7d63',
    right: '#6d5e48',
  },
  wall: {
    base: '#9b8b72',
    alt: '#908068',
    stroke: 'rgba(35,28,18,0.55)',
    elev: 1.55,
    top: '#c8b89b',
    left: '#99876c',
    right: '#6e5e49',
  },
  cliff: {
    base: '#8a6949',
    alt: '#7e5f41',
    stroke: 'rgba(38,24,12,0.5)',
    elev: 1.9,
    top: '#b98f63',
    left: '#87603e',
    right: '#5e4028',
  },
};

export class IsometricRenderer {
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private stripePatternGreen: CanvasPattern | null = null;
  private stripePatternYellow: CanvasPattern | null = null;
  private stripePatternRed: CanvasPattern | null = null;

  constructor() {
    this.lightCanvas = document.createElement('canvas');
    const lctx = this.lightCanvas.getContext('2d');
    if (!lctx) throw new Error('2D context unavailable');
    this.lightCtx = lctx;
    this.initStripePatterns();
  }

  private initStripePatterns(): void {
    this.stripePatternGreen = this.createStripePattern('rgba(74, 222, 128, 0.24)', 'rgba(74, 222, 128, 0.04)');
    this.stripePatternYellow = this.createStripePattern('rgba(250, 204, 21, 0.30)', 'rgba(250, 204, 21, 0.05)');
    this.stripePatternRed = this.createStripePattern('rgba(248, 113, 113, 0.34)', 'rgba(248, 113, 113, 0.06)');
  }

  private createStripePattern(colorA: string, colorB: string): CanvasPattern | null {
    const c = document.createElement('canvas');
    c.width = 14;
    c.height = 14;
    const g = c.getContext('2d');
    if (!g) return null;
    g.fillStyle = colorB;
    g.fillRect(0, 0, 14, 14);
    g.strokeStyle = colorA;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-4, 14);
    g.lineTo(14, -4);
    g.moveTo(4, 18);
    g.lineTo(18, 4);
    g.stroke();
    return g.createPattern(c, 'repeat');
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number, data: RenderContextData): void {
    const { level, camera, time } = data;
    ctx.save();

    // Sky / backdrop gradient by time of day
    ctx.fillStyle = this.getBackdropColor(level.timeOfDay);
    ctx.fillRect(0, 0, width, height);

    // Apply camera transform
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1) Draw ground tiles (flat tiles first)
    this.drawGroundTiles(ctx, level, time);

    // 2) Draw floor markers (extraction zones, objective rings, snares, noise ripples)
    this.drawGroundOverlays(ctx, data);

    // 3) Draw raycasted dual-zone vision cones on ground plane
    this.drawVisionCones(ctx, data);

    // 4) Depth-sorted 3D elements: elevated tiles (walls/cliffs/low_walls), props, heroes, enemies
    this.drawDepthSortedWorld(ctx, data);

    // 5) Draw hero movement paths & Tactical Showdown queued plan lines ABOVE canopies for full clarity
    this.drawPathsAndPlans(ctx, data);

    // 6) Projectiles & floating particles
    this.drawProjectiles(ctx, data.projectiles);
    this.drawParticles(ctx, data.particles);

    // 7) Skill targeting reticle on ground
    this.drawTargetingReticle(ctx, data);

    ctx.restore();

    // 8) Atmospheric Lighting & Darkness pass (with warm flickering torch cutouts!)
    this.drawAtmosphereLighting(ctx, width, height, data);

    // 9) Tactical Showdown sepia frame / Alarm pulse vignette / Box-selection rectangle
    this.drawScreenOverlays(ctx, width, height, data);
  }

  private getBackdropColor(tod: TimeOfDay): string {
    switch (tod) {
      case 'midnight':
        return '#0a101d';
      case 'night':
        return '#101829';
      case 'dawn':
        return '#2b2220';
      case 'dusk':
        return '#271a18';
      case 'day':
        return '#2e261d';
    }
  }

  private hash(x: number, y: number): number {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  private drawIsoDiamond(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    wz = 0,
    scale = 1
  ): void {
    const top = worldToScreen(wx, wy, wz);
    const right = worldToScreen(wx + scale, wy, wz);
    const bottom = worldToScreen(wx + scale, wy + scale, wz);
    const left = worldToScreen(wx, wy + scale, wz);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(left.x, left.y);
    ctx.closePath();
  }

  private drawGroundTiles(ctx: CanvasRenderingContext2D, level: LevelDefinition, time: number): void {
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const tile = level.tiles[y][x];
        const pal = TILE_PALETTES[tile];
        const h = this.hash(x, y);

        this.drawIsoDiamond(ctx, x, y, 0, 1);
        ctx.fillStyle = (x + y) % 2 === 0 ? pal.base : pal.alt;
        ctx.fill();
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // Rich procedural ground detailing
        const c = worldToScreen(x + 0.5, y + 0.5, 0);
        if (tile === 'water' || tile === 'shallow') {
          const wave = Math.sin(time * 2.4 + x * 1.1 + y * 0.9) * 3;
          ctx.strokeStyle = tile === 'water' ? 'rgba(170,230,245,0.34)' : 'rgba(220,245,245,0.38)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(c.x - 14 + wave, c.y - 2);
          ctx.quadraticCurveTo(c.x + wave, c.y - 6, c.x + 14 + wave, c.y - 2);
          ctx.stroke();
        } else if (tile === 'cobble') {
          ctx.strokeStyle = 'rgba(55,46,35,0.24)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(c.x - 16, c.y);
          ctx.lineTo(c.x + 16, c.y);
          ctx.moveTo(c.x, c.y - 8);
          ctx.lineTo(c.x, c.y + 8);
          ctx.stroke();
        } else if (tile === 'stone_floor') {
          if (h > 0.35) {
            ctx.strokeStyle = 'rgba(255,240,205,0.18)';
            ctx.lineWidth = 1;
            this.drawIsoDiamond(ctx, x + 0.16, y + 0.16, 0, 0.68);
            ctx.stroke();
          }
        } else if (tile === 'carpet') {
          ctx.strokeStyle = 'rgba(235,190,95,0.45)';
          ctx.lineWidth = 1.2;
          this.drawIsoDiamond(ctx, x + 0.18, y + 0.18, 0, 0.64);
          ctx.stroke();
        } else if (tile === 'grass' && h > 0.55) {
          ctx.strokeStyle = 'rgba(155,186,95,0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(c.x - 6, c.y + 3);
          ctx.lineTo(c.x - 8, c.y - 4);
          ctx.moveTo(c.x + 4, c.y + 4);
          ctx.lineTo(c.x + 6, c.y - 3);
          ctx.stroke();
        } else if (tile === 'sand' && h > 0.68) {
          ctx.fillStyle = 'rgba(130,90,46,0.18)';
          ctx.beginPath();
          ctx.ellipse(c.x + (h - 0.8) * 20, c.y, 7, 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawGroundOverlays(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { props, ripples, time, hoveredPropId } = data;

    for (const p of props) {
      if (p.type === 'extraction' || p.type === 'objective') {
        if (p.triggered) continue;
        const pos = worldToScreen(p.x, p.y, 0.02);
        const pulse = 0.85 + Math.sin(time * 3.5) * 0.15;
        const r = (p.radius ?? 1.25) * TILE_W * 0.42;
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.scale(1, 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
        ctx.fillStyle =
          p.type === 'extraction' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(245, 194, 73, 0.22)';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = p.type === 'extraction' ? '#38bdf8' : '#f5c249';
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'snare' && !p.triggered) {
        const pos = worldToScreen(p.x, p.y, 0.02);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = '#e5c07b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(229,192,123,0.45)';
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(14, 0);
        ctx.moveTo(0, -14);
        ctx.lineTo(0, 14);
        ctx.stroke();
        ctx.restore();
      } else if (p.id === hoveredPropId) {
        const pos = worldToScreen(p.x, p.y, 0.02);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Expanding sound ripples (Desperados noise visualization!)
    for (const r of ripples) {
      const pos = worldToScreen(r.x, r.y, 0.03);
      const alpha = Math.max(0, 1 - r.age / r.duration);
      const pxR = r.radius * TILE_W * 0.45;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, pxR, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, pxR * 0.72, 0, Math.PI * 2);
      ctx.globalAlpha = alpha * 0.4;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawVisionCones(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { level, enemies, props, showAllCones, hoveredEnemyId, eagleEyeActive } = data;
    const collisionCtx: WorldCollisionContext = {
      width: level.width,
      height: level.height,
      tiles: level.tiles,
      props,
    };

    for (const enemy of enemies) {
      if (enemy.state === 'stunned' || enemy.state === 'bound' || enemy.state === 'hidden') continue;

      const shouldDraw =
        showAllCones ||
        eagleEyeActive ||
        enemy.pinnedCone ||
        enemy.id === hoveredEnemyId ||
        enemy.state === 'suspicious' ||
        enemy.state === 'investigating' ||
        enemy.state === 'alert' ||
        enemy.state === 'alarm_run';

      if (!shouldDraw) continue;

      const range = getEffectiveVisionRange(enemy, props, level.timeOfDay);
      const innerFrac = enemy.archetype === 'scout' ? 0.68 : 0.56;
      const innerRange = range * innerFrac;

      const outerPoly = computeVisionPolygon(
        collisionCtx,
        enemy,
        enemy.facing,
        enemy.visionAngle,
        range,
        24,
        false
      );
      const innerPoly = computeVisionPolygon(
        collisionCtx,
        enemy,
        enemy.facing,
        enemy.visionAngle,
        innerRange,
        20,
        true
      );

      const isRed = enemy.state === 'alert' || enemy.state === 'alarm_run';
      const isYellow =
        !isRed &&
        (enemy.state === 'suspicious' || enemy.state === 'investigating' || enemy.suspicion > 0.15);

      const strokeColor = isRed
        ? 'rgba(248, 113, 113, 0.88)'
        : isYellow
        ? 'rgba(250, 204, 21, 0.85)'
        : 'rgba(74, 222, 128, 0.75)';
      const innerFill = isRed
        ? 'rgba(239, 68, 68, 0.34)'
        : isYellow
        ? 'rgba(234, 179, 8, 0.30)'
        : 'rgba(34, 197, 94, 0.24)';
      const outerPattern = isRed
        ? this.stripePatternRed
        : isYellow
        ? this.stripePatternYellow
        : this.stripePatternGreen;

      // Outer striped cone (safe when crouching!)
      this.traceWorldPoly(ctx, outerPoly);
      ctx.fillStyle = outerPattern ?? innerFill;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = enemy.pinnedCone || enemy.id === hoveredEnemyId ? 2.1 : 1.3;
      ctx.stroke();

      // Inner solid cone (instant danger even if crouched)
      this.traceWorldPoly(ctx, innerPoly);
      ctx.fillStyle = innerFill;
      ctx.fill();

      // Suspicion fill wave expanding outward from guard
      if (enemy.suspicion > 0.05 && !isRed) {
        const suspPoly = computeVisionPolygon(
          collisionCtx,
          enemy,
          enemy.facing,
          enemy.visionAngle,
          range * enemy.suspicion,
          16,
          false
        );
        this.traceWorldPoly(ctx, suspPoly);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.fill();
      }
    }
  }

  private traceWorldPoly(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
    if (pts.length === 0) return;
    ctx.beginPath();
    const p0 = worldToScreen(pts[0].x, pts[0].y, 0.03);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < pts.length; i++) {
      const pi = worldToScreen(pts[i].x, pts[i].y, 0.03);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.closePath();
  }

  private drawPathsAndPlans(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { heroes, tacticalMode, time } = data;
    for (const hero of heroes) {
      if (!hero.alive) continue;
      const def = HERO_DEFS[hero.id];

      // Active movement path
      if (hero.path.length > 0 && hero.selected) {
        ctx.save();
        ctx.beginPath();
        const start = worldToScreen(hero.x, hero.y, 0.06);
        ctx.moveTo(start.x, start.y);
        for (const pt of hero.path) {
          const sp = worldToScreen(pt.x, pt.y, 0.06);
          ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = hero.crouching ? 'rgba(134, 239, 172, 0.72)' : 'rgba(250, 204, 21, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -time * 18;
        ctx.stroke();

        const last = worldToScreen(hero.path[hero.path.length - 1].x, hero.path[hero.path.length - 1].y, 0.06);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(last.x, last.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = def.accentColor;
        ctx.fill();
        ctx.restore();
      }

      // Queued Showdown / Coordinated Plan line
      if (hero.plannedAction) {
        const plan = hero.plannedAction;
        const from = worldToScreen(hero.x, hero.y, 0.14);
        const to = worldToScreen(plan.targetPos.x, plan.targetPos.y, 0.14);
        ctx.save();
        ctx.beginPath();
        const midX = (from.x + to.x) * 0.5;
        const midY = (from.y + to.y) * 0.5 - 24;
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo(midX, midY, to.x, to.y);
        ctx.strokeStyle = tacticalMode ? '#fbbf24' : 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = -time * 28;
        ctx.stroke();
        ctx.setLineDash([]);

        // Target badge
        ctx.beginPath();
        ctx.arc(to.x, to.y, 13, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(24, 18, 12, 0.9)';
        ctx.fill();
        ctx.strokeStyle = def.accentColor;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const icon = plan.skillSlot ? def.skills[plan.skillSlot].icon : plan.type === 'interact' ? '★' : '➔';
        ctx.fillText(icon, to.x, to.y);
        ctx.restore();
      }
    }
  }

  private drawDepthSortedWorld(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { level, props, heroes, enemies, time, hoveredEnemyId, hoveredPropId } = data;
    const items: Array<{ depth: number; draw: () => void }> = [];

    // Elevated tiles (walls, cliffs, low_walls)
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const tile = level.tiles[y][x];
        const pal = TILE_PALETTES[tile];
        if (!pal.elev) continue;
        items.push({
          depth: x + y + 0.5,
          draw: () => this.drawElevatedTile(ctx, x, y, tile, pal.elev!),
        });
      }
    }

    // Props
    for (const p of props) {
      if (p.type === 'extraction' || p.type === 'snare') continue;
      items.push({
        depth: p.x + p.y,
        draw: () => this.drawProp(ctx, p, time, p.id === hoveredPropId),
      });
    }

    // Enemies
    for (const e of enemies) {
      if (e.state === 'hidden' || e.carriedByHeroId) continue;
      items.push({
        depth: e.x + e.y + 0.08,
        draw: () => this.drawEnemy(ctx, e, time, e.id === hoveredEnemyId),
      });
    }

    // Heroes
    for (const h of heroes) {
      if (!h.alive) continue;
      items.push({
        depth: h.x + h.y + 0.12,
        draw: () => this.drawHero(ctx, h, time),
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) {
      it.draw();
    }
  }

  private drawElevatedTile(
    ctx: CanvasRenderingContext2D,
    tx: number,
    ty: number,
    tile: TileType,
    elev: number
  ): void {
    const pal = TILE_PALETTES[tile];
    const topN = worldToScreen(tx, ty, elev);
    const topE = worldToScreen(tx + 1, ty, elev);
    const topS = worldToScreen(tx + 1, ty + 1, elev);
    const topW = worldToScreen(tx, ty + 1, elev);
    const botE = worldToScreen(tx + 1, ty, 0);
    const botS = worldToScreen(tx + 1, ty + 1, 0);
    const botW = worldToScreen(tx, ty + 1, 0);

    // Left face (W -> S)
    ctx.beginPath();
    ctx.moveTo(topW.x, topW.y);
    ctx.lineTo(topS.x, topS.y);
    ctx.lineTo(botS.x, botS.y);
    ctx.lineTo(botW.x, botW.y);
    ctx.closePath();
    ctx.fillStyle = pal.left!;
    ctx.fill();
    ctx.strokeStyle = 'rgba(28,20,12,0.42)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Right face (S -> E)
    ctx.beginPath();
    ctx.moveTo(topS.x, topS.y);
    ctx.lineTo(topE.x, topE.y);
    ctx.lineTo(botE.x, botE.y);
    ctx.lineTo(botS.x, botS.y);
    ctx.closePath();
    ctx.fillStyle = pal.right!;
    ctx.fill();
    ctx.stroke();

    // Stone masonry / strata highlight line
    if (tile === 'wall' || tile === 'cliff') {
      const midElev = elev * 0.52;
      const mW = worldToScreen(tx, ty + 1, midElev);
      const mS = worldToScreen(tx + 1, ty + 1, midElev);
      const mE = worldToScreen(tx + 1, ty, midElev);
      ctx.strokeStyle = tile === 'cliff' ? 'rgba(60,36,18,0.35)' : 'rgba(235,220,190,0.22)';
      ctx.beginPath();
      ctx.moveTo(mW.x, mW.y);
      ctx.lineTo(mS.x, mS.y);
      ctx.lineTo(mE.x, mE.y);
      ctx.stroke();
    }

    // Top face
    ctx.beginPath();
    ctx.moveTo(topN.x, topN.y);
    ctx.lineTo(topE.x, topE.y);
    ctx.lineTo(topS.x, topS.y);
    ctx.lineTo(topW.x, topW.y);
    ctx.closePath();
    ctx.fillStyle = pal.top!;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,218,0.28)';
    ctx.stroke();
  }

  private drawIsoBox(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number,
    zHeight: number,
    topColor: string,
    leftColor: string,
    rightColor: string,
    baseZ = 0
  ): void {
    const x0 = cx - w * 0.5;
    const y0 = cy - h * 0.5;
    const x1 = cx + w * 0.5;
    const y1 = cy + h * 0.5;

    const tN = worldToScreen(x0, y0, baseZ + zHeight);
    const tE = worldToScreen(x1, y0, baseZ + zHeight);
    const tS = worldToScreen(x1, y1, baseZ + zHeight);
    const tW = worldToScreen(x0, y1, baseZ + zHeight);

    const bE = worldToScreen(x1, y0, baseZ);
    const bS = worldToScreen(x1, y1, baseZ);
    const bW = worldToScreen(x0, y1, baseZ);

    // Shadow on ground
    if (baseZ === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.beginPath();
      ctx.moveTo(bW.x + 6, bW.y + 4);
      ctx.lineTo(bS.x + 12, bS.y + 6);
      ctx.lineTo(bE.x + 16, bE.y + 3);
      ctx.lineTo(bE.x, bE.y);
      ctx.lineTo(bS.x, bS.y);
      ctx.lineTo(bW.x, bW.y);
      ctx.closePath();
      ctx.fill();
    }

    // Left face
    ctx.beginPath();
    ctx.moveTo(tW.x, tW.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.lineTo(bW.x, bW.y);
    ctx.closePath();
    ctx.fillStyle = leftColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(28,20,12,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Right face
    ctx.beginPath();
    ctx.moveTo(tS.x, tS.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(bE.x, bE.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.closePath();
    ctx.fillStyle = rightColor;
    ctx.fill();
    ctx.stroke();

    // Top face
    ctx.beginPath();
    ctx.moveTo(tN.x, tN.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(tW.x, tW.y);
    ctx.closePath();
    ctx.fillStyle = topColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,220,0.3)';
    ctx.stroke();
  }

  private drawProp(ctx: CanvasRenderingContext2D, p: Prop, time: number, hovered: boolean): void {
    const pos = worldToScreen(p.x, p.y, 0);

    switch (p.type) {
      case 'house': {
        const w = p.w ?? 2.2;
        const h = p.h ?? 2.2;
        const zh = p.height ?? 2.4;
        this.drawIsoBox(ctx, p.x, p.y, w, h, zh, '#d6c4a5', '#b9a382', '#8f7b5e');
        // Parapet roof edge
        this.drawIsoBox(ctx, p.x, p.y, w * 0.86, h * 0.86, 0.14, '#ab987a', '#968265', '#78664e', zh);
        // Warm doorway & lit window on front faces
        const door = worldToScreen(p.x + w * 0.1, p.y + h * 0.5, 0.55);
        ctx.fillStyle = '#3b2616';
        ctx.beginPath();
        ctx.roundRect(door.x - 9, door.y - 12, 16, 24, [8, 8, 0, 0]);
        ctx.fill();
        const win = worldToScreen(p.x + w * 0.5, p.y + h * 0.05, 1.35);
        ctx.fillStyle = '#f5b841';
        ctx.fillRect(win.x - 6, win.y - 6, 11, 11);
        ctx.strokeStyle = '#4a321a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(win.x - 6, win.y - 6, 11, 11);
        break;
      }

      case 'tent': {
        const w = p.w ?? 1.9;
        const h = p.h ?? 1.7;
        const mainColor = p.color ?? '#9d3b2c';
        const darkColor = '#5d231b';
        const peak = worldToScreen(p.x, p.y, 2.05);
        const cN = worldToScreen(p.x - w * 0.5, p.y - h * 0.5, 0.35);
        const cE = worldToScreen(p.x + w * 0.5, p.y - h * 0.5, 0.35);
        const cS = worldToScreen(p.x + w * 0.5, p.y + h * 0.5, 0.35);
        const cW = worldToScreen(p.x - w * 0.5, p.y + h * 0.5, 0.35);
        const bS = worldToScreen(p.x + w * 0.5, p.y + h * 0.5, 0);
        const bW = worldToScreen(p.x - w * 0.5, p.y + h * 0.5, 0);
        const bE = worldToScreen(p.x + w * 0.5, p.y - h * 0.5, 0);

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.ellipse(pos.x + 8, pos.y + 4, w * 26, h * 13, 0, 0, Math.PI * 2);
        ctx.fill();

        // Tent lower skirting
        ctx.fillStyle = '#d9c8aa';
        ctx.beginPath();
        ctx.moveTo(cW.x, cW.y);
        ctx.lineTo(cS.x, cS.y);
        ctx.lineTo(bS.x, bS.y);
        ctx.lineTo(bW.x, bW.y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#b4a183';
        ctx.beginPath();
        ctx.moveTo(cS.x, cS.y);
        ctx.lineTo(cE.x, cE.y);
        ctx.lineTo(bE.x, bE.y);
        ctx.lineTo(bS.x, bS.y);
        ctx.closePath();
        ctx.fill();

        // Pitched woven canopy triangles
        const faces = [
          { pts: [peak, cN, cW], col: mainColor },
          { pts: [peak, cN, cE], col: darkColor },
          { pts: [peak, cW, cS], col: mainColor },
          { pts: [peak, cS, cE], col: darkColor },
        ];
        for (const f of faces) {
          ctx.beginPath();
          ctx.moveTo(f.pts[0].x, f.pts[0].y);
          ctx.lineTo(f.pts[1].x, f.pts[1].y);
          ctx.lineTo(f.pts[2].x, f.pts[2].y);
          ctx.closePath();
          ctx.fillStyle = f.col;
          ctx.fill();
          ctx.strokeStyle = 'rgba(240,210,140,0.35)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        // Banner finial
        ctx.strokeStyle = '#6b4c28';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(peak.x, peak.y);
        ctx.lineTo(peak.x, peak.y - 16);
        ctx.stroke();
        const flutter = Math.sin(time * 4 + p.x) * 3;
        ctx.fillStyle = '#e6b84c';
        ctx.beginPath();
        ctx.moveTo(peak.x, peak.y - 16);
        ctx.lineTo(peak.x + 14, peak.y - 13 + flutter);
        ctx.lineTo(peak.x, peak.y - 9);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'watchtower': {
        this.drawIsoBox(ctx, p.x, p.y, 1.3, 1.3, 2.9, '#9e784c', '#7a5a36', '#5c4226');
        this.drawIsoBox(ctx, p.x, p.y, 1.55, 1.55, 0.35, '#b68e5e', '#8b6840', '#694d2c', 2.9);
        break;
      }

      case 'bush': {
        const sway = Math.sin(time * 2.1 + p.x * 1.7) * 1.6;
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 4, 24, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        const blobs = [
          { dx: -11, dy: -6, r: 12, c: '#3f5a2d' },
          { dx: 10, dy: -5, r: 11, c: '#4a6835' },
          { dx: 0, dy: -12, r: 13, c: '#5d7c42' },
          { dx: -4, dy: -3, r: 10, c: '#4d6b36' },
          { dx: 6, dy: -9, r: 9, c: '#6c8d4d' },
        ];
        for (const b of blobs) {
          ctx.fillStyle = b.c;
          ctx.beginPath();
          ctx.arc(pos.x + b.dx + sway, pos.y + b.dy, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if ((p.hiddenBodies ?? 0) > 0) {
          ctx.fillStyle = '#fde68a';
          ctx.font = 'bold 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`(${p.hiddenBodies} oculto)`, pos.x, pos.y - 26);
        }
        break;
      }

      case 'tree_olive':
      case 'tree_palm':
      case 'tree_cypress': {
        const sway = Math.sin(time * 1.8 + p.x) * 2.2;
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.ellipse(pos.x + 8, pos.y + 4, 26, 13, 0, 0, Math.PI * 2);
        ctx.fill();

        if (p.type === 'tree_olive') {
          ctx.strokeStyle = '#5e442c';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.quadraticCurveTo(pos.x - 4, pos.y - 20, pos.x + 2, pos.y - 36);
          ctx.stroke();

          const canopy = [
            { dx: -14, dy: -40, r: 16, c: '#546b42' },
            { dx: 14, dy: -38, r: 15, c: '#5f784b' },
            { dx: 0, dy: -50, r: 18, c: '#708a5a' },
            { dx: -6, dy: -46, r: 12, c: '#869f6f' },
          ];
          for (const c of canopy) {
            ctx.fillStyle = c.c;
            ctx.beginPath();
            ctx.arc(pos.x + c.dx + sway, pos.y + c.dy, c.r, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (p.type === 'tree_palm') {
          ctx.strokeStyle = '#7c5b3b';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.quadraticCurveTo(pos.x + 8, pos.y - 28, pos.x + 4 + sway * 0.6, pos.y - 58);
          ctx.stroke();
          const topX = pos.x + 4 + sway * 0.6;
          const topY = pos.y - 58;
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + 0.3;
            ctx.strokeStyle = i % 2 === 0 ? '#4d7c3e' : '#63944e';
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(topX, topY);
            ctx.quadraticCurveTo(
              topX + Math.cos(ang) * 18,
              topY + Math.sin(ang) * 8 - 8,
              topX + Math.cos(ang) * 32 + sway,
              topY + Math.sin(ang) * 14 + 8
            );
            ctx.stroke();
          }
        } else {
          // Cypress
          ctx.fillStyle = '#4e3824';
          ctx.fillRect(pos.x - 3, pos.y - 16, 6, 16);
          ctx.fillStyle = '#2f4c34';
          ctx.beginPath();
          ctx.moveTo(pos.x + sway, pos.y - 68);
          ctx.quadraticCurveTo(pos.x + 14, pos.y - 34, pos.x + 9, pos.y - 12);
          ctx.lineTo(pos.x - 9, pos.y - 12);
          ctx.quadraticCurveTo(pos.x - 14, pos.y - 34, pos.x + sway, pos.y - 68);
          ctx.fill();
        }
        break;
      }

      case 'brazier':
      case 'campfire': {
        const isCamp = p.type === 'campfire';
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 3, isCamp ? 20 : 12, isCamp ? 10 : 6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isCamp) {
          // Ring of stones & logs
          ctx.fillStyle = '#5c422c';
          ctx.fillRect(pos.x - 12, pos.y - 4, 24, 5);
          ctx.fillStyle = '#75685a';
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(pos.x + Math.cos(a) * 14, pos.y + Math.sin(a) * 7, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Bronze tripod brazier
          ctx.strokeStyle = '#52402b';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(pos.x - 7, pos.y + 2);
          ctx.lineTo(pos.x, pos.y - 16);
          ctx.lineTo(pos.x + 7, pos.y + 2);
          ctx.stroke();
          ctx.fillStyle = '#6e5230';
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y - 17, 10, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        if (p.lit !== false) {
          const flick = Math.sin(time * 13 + p.x * 5) * 3;
          const fy = isCamp ? pos.y - 6 : pos.y - 20;
          const sz = isCamp ? 1.45 : 1.0;

          // Glow halo
          const grad = ctx.createRadialGradient(pos.x, fy, 2, pos.x, fy, 32 * sz);
          grad.addColorStop(0, 'rgba(255, 195, 70, 0.55)');
          grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pos.x, fy, 32 * sz, 0, Math.PI * 2);
          ctx.fill();

          // Outer flame
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.moveTo(pos.x - 8 * sz, fy + 2);
          ctx.quadraticCurveTo(pos.x + flick, fy - 24 * sz, pos.x + 8 * sz, fy + 2);
          ctx.closePath();
          ctx.fill();

          // Core flame
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.moveTo(pos.x - 4 * sz, fy + 2);
          ctx.quadraticCurveTo(pos.x - flick * 0.5, fy - 14 * sz, pos.x + 4 * sz, fy + 2);
          ctx.closePath();
          ctx.fill();
        } else {
          // Extinguished smoke curl
          ctx.strokeStyle = 'rgba(190,195,205,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 18);
          ctx.quadraticCurveTo(pos.x + Math.sin(time * 2) * 5, pos.y - 30, pos.x + 2, pos.y - 40);
          ctx.stroke();
        }
        break;
      }

      case 'amphora_rack': {
        if (p.triggered) {
          // Shattered terracotta debris
          ctx.fillStyle = '#a05232';
          for (let i = 0; i < 6; i++) {
            const a = i * 1.1;
            ctx.fillRect(pos.x + Math.cos(a) * 14 - 3, pos.y + Math.sin(a) * 7 - 2, 6, 4);
          }
          break;
        }
        this.drawIsoBox(ctx, p.x, p.y, 0.9, 0.7, 0.45, '#8c653e', '#6f4f2f', '#543a21');
        // Three stacked terracotta amphorae
        const jars = [
          { dx: -7, dy: -16 },
          { dx: 7, dy: -16 },
          { dx: 0, dy: -26 },
        ];
        for (const j of jars) {
          ctx.fillStyle = '#c4633c';
          ctx.beginPath();
          ctx.ellipse(pos.x + j.dx, pos.y + j.dy, 6, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#75331a';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 42, 'Ânforas (Atirar/Derrubar)', '#fbbf24');
        }
        break;
      }

      case 'gate': {
        if (p.open) {
          this.drawIsoBox(ctx, p.x - 0.45, p.y, 0.25, 0.25, 1.4, '#8b653c', '#6e4e2d', '#543b20');
          this.drawIsoBox(ctx, p.x + 0.45, p.y, 0.25, 0.25, 1.4, '#8b653c', '#6e4e2d', '#543b20');
        } else {
          this.drawIsoBox(ctx, p.x, p.y, p.w ?? 1.0, p.h ?? 1.0, 1.45, '#8a6239', '#6e4c2a', '#4e351c');
          ctx.fillStyle = '#d4af37';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - 18, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'lever': {
        ctx.fillStyle = '#5c4d3c';
        ctx.fillRect(pos.x - 8, pos.y - 8, 16, 10);
        ctx.strokeStyle = '#d9b566';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y - 6);
        ctx.lineTo(pos.x + (p.triggered ? 10 : -10), pos.y - 22);
        ctx.stroke();
        if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 34, p.label ?? 'Alavanca do Portão', '#fbbf24');
        }
        break;
      }

      case 'alarm_horn': {
        ctx.strokeStyle = '#6b4c28';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        ctx.lineTo(pos.x, pos.y - 24);
        ctx.stroke();
        // Curved Ram's Horn Shofar
        ctx.strokeStyle = p.sabotaged ? '#64748b' : '#f3e2b3';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(pos.x + 4, pos.y - 24, 9, 0.6, Math.PI * 1.45);
        ctx.stroke();
        if (p.sabotaged) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 40, 'Shofar Sabotado', '#94a3b8');
        } else if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 40, 'Shofar de Alarme (Sabotar c/ Sama)', '#f87171');
        }
        break;
      }

      case 'well': {
        this.drawIsoBox(ctx, p.x, p.y, 1.15, 1.15, 0.65, '#b6aa96', '#928571', '#6e6353');
        const top = worldToScreen(p.x, p.y, 0.66);
        ctx.fillStyle = '#1b4958';
        ctx.beginPath();
        ctx.ellipse(top.x, top.y, 16, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'wagon': {
        this.drawIsoBox(ctx, p.x, p.y, p.w ?? 1.5, p.h ?? 0.9, 0.72, '#a37b4b', '#815f38', '#614526');
        break;
      }

      case 'rock': {
        const w = p.w ?? 1.1;
        const h = p.h ?? 1.0;
        this.drawIsoBox(ctx, p.x, p.y, w, h, p.height ?? 1.1, '#a98966', '#84674a', '#5f4934');
        break;
      }

      case 'saul_sleeping': {
        // Royal crimson canopy rug & King Saul sleeping with spear & water jug!
        const rug = worldToScreen(p.x, p.y, 0.05);
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.ellipse(rug.x, rug.y, 26, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Sleeping figure in royal mantle
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(rug.x - 2, rug.y - 4, 15, 7, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4a373';
        ctx.beginPath();
        ctx.arc(rug.x - 14, rug.y - 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
        // Golden circlet crown
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rug.x - 14, rug.y - 8, 5, Math.PI, Math.PI * 2);
        ctx.stroke();
        this.drawFloatingTag(ctx, rug.x, rug.y - 24, 'Rei Saul (Não ferir!)', '#fbbf24');
        break;
      }

      case 'objective': {
        if (p.triggered) break;
        const bob = Math.sin(time * 3.2) * 4;
        // Pedestal / artifact
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y - 4, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        // Glowing golden diamond icon
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y - 32 + bob);
        ctx.lineTo(pos.x + 10, pos.y - 22 + bob);
        ctx.lineTo(pos.x, pos.y - 12 + bob);
        ctx.lineTo(pos.x - 10, pos.y - 22 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        this.drawFloatingTag(ctx, pos.x, pos.y - 44 + bob * 0.5, p.label ?? 'Objetivo', '#fde047');
        break;
      }
    }
  }

  private drawFloatingTag(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    color: string
  ): void {
    ctx.save();
    ctx.font = '600 11px Inter, sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(15, 12, 8, 0.82)';
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y - 10, w, 18, 4);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - 1);
    ctx.restore();
  }

  private drawHero(ctx: CanvasRenderingContext2D, hero: Hero, time: number): void {
    const def = HERO_DEFS[hero.id];
    const pos = worldToScreen(hero.x, hero.y, 0);
    const moving = hero.path.length > 0;
    const stride = moving ? Math.sin(hero.animTime * 2.5) * 4.5 : 0;
    const crouchDrop = hero.crouching ? 7 : 0;

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring
    if (hero.selected) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 18 + Math.sin(time * 5) * 1.2, 0, Math.PI * 2);
      ctx.strokeStyle = def.accentColor;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    // Stealth bush cloak aura
    if (hero.inBush && hero.crouching) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // Bronze Wall shield aura (Eleazar)
    if (hero.shieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 16, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const bodyY = pos.y - 16 + crouchDrop;

    // Legs
    ctx.strokeStyle = '#4a3525';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x - 3, bodyY + 6);
    ctx.lineTo(pos.x - 4 + stride, pos.y);
    ctx.moveTo(pos.x + 3, bodyY + 6);
    ctx.lineTo(pos.x + 4 - stride, pos.y);
    ctx.stroke();

    // Cloak & Tunic torso
    ctx.fillStyle = def.cloakColor;
    ctx.beginPath();
    ctx.ellipse(pos.x, bodyY, 9.5, hero.crouching ? 8.5 : 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = def.tunicColor;
    ctx.beginPath();
    ctx.ellipse(pos.x, bodyY - 1, 6.2, hero.crouching ? 6.5 : 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Facing indicator weapon/accent
    const fx = Math.cos(hero.facing - Math.PI * 0.25);
    const fy = Math.sin(hero.facing - Math.PI * 0.25) * 0.5;
    ctx.strokeStyle = def.accentColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pos.x + fx * 5, bodyY + fy * 4);
    ctx.lineTo(pos.x + fx * 15, bodyY - 2 + fy * 8);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#d49d72';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 11, 5.8, 0, Math.PI * 2);
    ctx.fill();

    // Distinct headwear per hero
    if (hero.id === 'abisai') {
      ctx.fillStyle = '#253528';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 12, 6.4, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
    } else if (hero.id === 'sama') {
      ctx.fillStyle = '#d4b46a';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 12, 6.4, Math.PI * 0.85, Math.PI * 2.15);
      ctx.fill();
    } else if (hero.id === 'eleazar') {
      ctx.fillStyle = '#9e6232';
      ctx.fillRect(pos.x - 8, bodyY - 8, 5, 6); // bronze pauldron
      ctx.fillStyle = '#36271c';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 13, 5.5, Math.PI, Math.PI * 2);
      ctx.fill();
    } else {
      // Davi wavy hair + headband
      ctx.fillStyle = '#2b1e16';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 13, 6.0, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      ctx.strokeStyle = '#e5b454';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x - 5.5, bodyY - 13);
      ctx.lineTo(pos.x + 5.5, bodyY - 13);
      ctx.stroke();
    }

    // Carrying unconscious enemy visually over shoulder!
    if (hero.carryingEnemyId) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(pos.x, bodyY - 19, 11, 4.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Name tag (subtle) & HP bar if hurt
    if (hero.hp < hero.maxHp) {
      const bw = 28;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(pos.x - bw * 0.5, bodyY - 27, bw, 4);
      ctx.fillStyle = hero.hp > 40 ? '#22c55e' : '#ef4444';
      ctx.fillRect(pos.x - bw * 0.5, bodyY - 27, bw * (hero.hp / hero.maxHp), 4);
    }

    if (hero.selected) {
      ctx.font = '700 10px Inter, sans-serif';
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.fillText(hero.name.toUpperCase(), pos.x, bodyY - (hero.hp < hero.maxHp ? 32 : 24));
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, time: number, hovered: boolean): void {
    const pos = worldToScreen(enemy.x, enemy.y, 0);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neutralized (stunned or bound) lying down!
    if (enemy.state === 'stunned' || enemy.state === 'bound') {
      ctx.fillStyle = enemy.faction === 'philistine' ? '#7f1d1d' : '#475569';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - 2, 13, 6, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cfa07a';
      ctx.beginPath();
      ctx.arc(pos.x - 11, pos.y - 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Rope coil or stars
      if (enemy.state === 'bound') {
        ctx.strokeStyle = '#e5c07b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pos.x - 4, pos.y - 6);
        ctx.lineTo(pos.x - 1, pos.y + 2);
        ctx.moveTo(pos.x + 2, pos.y - 6);
        ctx.lineTo(pos.x + 5, pos.y + 2);
        ctx.stroke();
      } else {
        const starA = time * 4;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(pos.x - 11 + Math.cos(starA) * 7, pos.y - 13 + Math.sin(starA) * 3, 2.3, 0, Math.PI * 2);
        ctx.arc(pos.x - 11 - Math.cos(starA) * 7, pos.y - 13 - Math.sin(starA) * 3, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hovered) {
        this.drawFloatingTag(
          ctx,
          pos.x,
          pos.y - 22,
          enemy.state === 'bound' ? 'Amarrado (Clique p/ carregar)' : 'Atordoado (Imobilize c/ E)',
          '#fde68a'
        );
      }
      return;
    }

    const moving = enemy.path.length > 0;
    const stride = moving ? Math.sin(enemy.animTime * 2.4) * 4 : 0;
    const bodyY = pos.y - 16;

    // Hover highlight ring
    if (hovered || enemy.pinnedCone) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.strokeStyle = enemy.pinnedCone ? '#facc15' : '#f87171';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Legs
    ctx.strokeStyle = '#332419';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(pos.x - 3, bodyY + 6);
    ctx.lineTo(pos.x - 4 + stride, pos.y);
    ctx.moveTo(pos.x + 3, bodyY + 6);
    ctx.lineTo(pos.x + 4 - stride, pos.y);
    ctx.stroke();

    // Armor colors by faction & archetype
    const tunicColor =
      enemy.faction === 'philistine'
        ? '#991b1b'
        : enemy.faction === 'doeg'
        ? '#581c87'
        : '#334155';
    const trimColor =
      enemy.archetype === 'captain'
        ? '#eab308'
        : enemy.archetype === 'lookout'
        ? '#38bdf8'
        : '#cbd5e1';

    ctx.fillStyle = tunicColor;
    ctx.beginPath();
    ctx.ellipse(pos.x, bodyY, enemy.archetype === 'captain' ? 10.5 : 8.8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = enemy.archetype === 'captain' ? 2.2 : 1.1;
    ctx.stroke();

    // Spear / Bow facing direction
    const sx = Math.cos(enemy.facing - Math.PI * 0.25);
    const sy = Math.sin(enemy.facing - Math.PI * 0.25) * 0.5;
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pos.x - sx * 6, bodyY + 4 - sy * 4);
    ctx.lineTo(pos.x + sx * 19, bodyY - 12 + sy * 10);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(pos.x + sx * 19, bodyY - 12 + sy * 10, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Head & Helmet
    ctx.fillStyle = '#cf9a72';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 11, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = enemy.archetype === 'captain' ? '#ca8a04' : '#64748b';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 13, 6.0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Captain plume or Philistine feathered crest
    if (enemy.archetype === 'captain' || enemy.faction === 'philistine') {
      ctx.fillStyle = enemy.archetype === 'captain' ? '#facc15' : '#dc2626';
      ctx.beginPath();
      ctx.moveTo(pos.x - 4, bodyY - 18);
      ctx.lineTo(pos.x, bodyY - 26);
      ctx.lineTo(pos.x + 4, bodyY - 18);
      ctx.closePath();
      ctx.fill();
    }

    // Overhead status icon
    if (enemy.state === 'alert' || enemy.state === 'alarm_run') {
      ctx.font = '900 18px Cinzel, serif';
      ctx.fillStyle = '#ef4444';
      ctx.textAlign = 'center';
      ctx.fillText(enemy.state === 'alarm_run' ? '📯!' : '!', pos.x, bodyY - 26);
    } else if (enemy.distractedByHarp) {
      ctx.font = '700 14px Inter, sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'center';
      ctx.fillText('♫', pos.x, bodyY - 25 + Math.sin(time * 5) * 2);
    } else if (enemy.state === 'suspicious' || enemy.state === 'investigating') {
      ctx.font = '800 16px Cinzel, serif';
      ctx.fillStyle = '#facc15';
      ctx.textAlign = 'center';
      ctx.fillText('?', pos.x, bodyY - 26);
    }

    if (hovered) {
      const roleLabel =
        enemy.archetype === 'captain'
          ? 'Capitão (Use Eleazar E ou 2 heróis)'
          : enemy.archetype === 'lookout'
          ? 'Vigia de Longo Alcance'
          : enemy.archetype === 'scout'
          ? 'Batedor (Vê em arbustos de perto)'
          : 'Sentinela';
      this.drawFloatingTag(ctx, pos.x, bodyY - 36, `${enemy.name} • ${roleLabel}`, '#fca5a5');
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: Projectile[]): void {
    for (const p of projectiles) {
      const arcZ = Math.sin(p.progress * Math.PI) * 1.4;
      const pos = worldToScreen(p.x, p.y, 0.55 + arcZ);
      ctx.save();
      if (p.kind === 'stone') {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        const ang = Math.atan2(p.targetY - p.startY, p.targetX - p.startX) - Math.PI * 0.25;
        ctx.translate(pos.x, pos.y);
        ctx.rotate(ang);
        ctx.strokeStyle = p.kind === 'spear' ? '#f59e0b' : '#f87171';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const pt of particles) {
      const pos = worldToScreen(pt.x, pt.y, pt.z);
      const lifeRatio = Math.max(0, 1 - pt.age / pt.life);
      ctx.save();
      ctx.globalAlpha = pt.alpha * lifeRatio;
      if (pt.kind === 'text' && pt.text) {
        ctx.font = '700 13px Cinzel, serif';
        ctx.fillStyle = pt.color;
        ctx.textAlign = 'center';
        ctx.fillText(pt.text, pos.x, pos.y);
      } else if (pt.kind === 'note') {
        ctx.font = '700 15px Inter, sans-serif';
        ctx.fillStyle = pt.color;
        ctx.fillText('♪', pos.x, pos.y);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawTargetingReticle(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { activeSkillSlot, primaryHero, hoveredWorld } = data;
    if (!activeSkillSlot || !primaryHero || !hoveredWorld) return;
    const skill = HERO_DEFS[primaryHero.id].skills[activeSkillSlot];
    const heroPos = worldToScreen(primaryHero.x, primaryHero.y, 0.05);
    const targetPos = worldToScreen(hoveredWorld.x, hoveredWorld.y, 0.05);
    const inRange = dist(primaryHero, hoveredWorld) <= skill.range;

    // Range circle around hero
    ctx.save();
    ctx.translate(heroPos.x, heroPos.y);
    ctx.scale(1, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, skill.range * TILE_W * 0.48, 0, Math.PI * 2);
    ctx.strokeStyle = inRange ? 'rgba(250, 204, 21, 0.45)' : 'rgba(248, 113, 113, 0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.restore();

    // Target cursor ring
    ctx.save();
    ctx.translate(targetPos.x, targetPos.y);
    ctx.scale(1, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.strokeStyle = inRange ? skill.color : '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawAtmosphereLighting(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    data: RenderContextData
  ): void {
    const { level, props, camera, time } = data;
    const tod = level.timeOfDay;
    if (tod === 'day') return;

    if (this.lightCanvas.width !== width || this.lightCanvas.height !== height) {
      this.lightCanvas.width = width;
      this.lightCanvas.height = height;
    }
    const lctx = this.lightCtx;
    lctx.clearRect(0, 0, width, height);

    const tintMap: Record<Exclude<TimeOfDay, 'day'>, string> = {
      midnight: 'rgba(6, 12, 28, 0.54)',
      night: 'rgba(10, 18, 38, 0.44)',
      dawn: 'rgba(92, 48, 22, 0.14)',
      dusk: 'rgba(72, 28, 18, 0.24)',
    };
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = tintMap[tod];
    lctx.fillRect(0, 0, width, height);

    // Punch warm flickering radial cutouts around every lit brazier & campfire!
    lctx.globalCompositeOperation = 'destination-out';
    for (const p of props) {
      if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
        const sp = worldToScreen(p.x, p.y, 0.35);
        const sx = (sp.x - camera.x) * camera.zoom + width * 0.5;
        const sy = (sp.y - camera.y) * camera.zoom + height * 0.5;
        const flick = 1 + Math.sin(time * 9 + p.x * 3) * 0.05;
        const r = (p.radius ?? (p.type === 'campfire' ? 4.8 : 3.6)) * TILE_W * 0.52 * camera.zoom * flick;
        const g = lctx.createRadialGradient(sx, sy, r * 0.08, sx, sy, r);
        g.addColorStop(0, 'rgba(0,0,0,0.95)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.6)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(sx, sy, r, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    ctx.drawImage(this.lightCanvas, 0, 0);

    // Additive warm fire bloom glow
    if (tod === 'night' || tod === 'midnight' || tod === 'dusk') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const p of props) {
        if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
          const sp = worldToScreen(p.x, p.y, 0.35);
          const sx = (sp.x - camera.x) * camera.zoom + width * 0.5;
          const sy = (sp.y - camera.y) * camera.zoom + height * 0.5;
          const r = (p.type === 'campfire' ? 140 : 105) * camera.zoom;
          const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
          g.addColorStop(0, 'rgba(255, 165, 60, 0.24)');
          g.addColorStop(1, 'rgba(255, 120, 20, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawScreenOverlays(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    data: RenderContextData
  ): void {
    const { tacticalMode, alarmLevel, selectionBox, time } = data;

    if (tacticalMode) {
      // Ornate sepia tactical vignette
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.32,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.65
      );
      grad.addColorStop(0, 'rgba(217, 164, 65, 0)');
      grad.addColorStop(1, 'rgba(120, 72, 18, 0.36)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(245, 194, 73, 0.72)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, width - 8, height - 8);
    } else if (alarmLevel >= 2) {
      const pulse = 0.16 + Math.sin(time * 7) * 0.08;
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse + 0.35})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, width - 8, height - 8);
    }

    if (selectionBox) {
      const x = Math.min(selectionBox.x1, selectionBox.x2);
      const y = Math.min(selectionBox.y1, selectionBox.y2);
      const w = Math.abs(selectionBox.x2 - selectionBox.x1);
      const h = Math.abs(selectionBox.y2 - selectionBox.y1);
      ctx.fillStyle = 'rgba(245, 194, 73, 0.15)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#f5c249';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x, y, w, h);
    }
  }

  public renderMinimap(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    data: RenderContextData
  ): void {
    const { level, heroes, enemies, props } = data;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#14110d';
    ctx.fillRect(0, 0, w, h);

    const sx = w / level.width;
    const sy = h / level.height;

    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const t = level.tiles[y][x];
        ctx.fillStyle =
          t === 'wall' || t === 'cliff'
            ? '#3c3126'
            : t === 'water'
            ? '#1d5a6d'
            : t === 'grass'
            ? '#3d522c'
            : '#6f5c43';
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }

    // Objectives & extraction
    for (const p of props) {
      if ((p.type === 'objective' || p.type === 'extraction') && !p.triggered) {
        ctx.fillStyle = p.type === 'extraction' ? '#38bdf8' : '#facc15';
        ctx.beginPath();
        ctx.arc(p.x * sx, p.y * sy, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'house' || p.type === 'tent') {
        ctx.fillStyle = '#292119';
        ctx.fillRect(
          (p.x - (p.w ?? 1.5) * 0.5) * sx,
          (p.y - (p.h ?? 1.5) * 0.5) * sy,
          (p.w ?? 1.5) * sx,
          (p.h ?? 1.5) * sy
        );
      }
    }

    // Enemies
    for (const e of enemies) {
      if (e.state === 'hidden' || e.state === 'bound') continue;
      ctx.fillStyle = e.state === 'alert' || e.state === 'alarm_run' ? '#ef4444' : '#f97316';
      ctx.beginPath();
      ctx.arc(e.x * sx, e.y * sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Heroes
    for (const hero of heroes) {
      if (!hero.alive) continue;
      ctx.fillStyle = hero.selected ? '#fde047' : '#4ade80';
      ctx.beginPath();
      ctx.arc(hero.x * sx, hero.y * sy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
