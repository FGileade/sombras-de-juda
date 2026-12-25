import type {
  Enemy,
  Footprint,
  Hero,
  LevelDefinition,
  NoiseRipple,
  Particle,
  Projectile,
  Prop,
  SkillSlot,
  SpeechBark,
  TimeOfDay,
  Vec2,
} from '../types';
import { getEffectiveVisionRange } from './ai';
import { HERO_DEFS } from './heroes';
import {
  computeVisionPolygon,
  dist,
  TILE_H,
  TILE_W,
  worldToScreen,
  type WorldCollisionContext,
} from './iso';
import { HDTextureAtlas } from './textures';

export interface CameraState {
  x: number;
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
  footprints: Footprint[];
  barks: SpeechBark[];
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

export class IsometricRenderer {
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private atlas: HDTextureAtlas;
  private stripePatternGreen: CanvasPattern | null = null;
  private stripePatternYellow: CanvasPattern | null = null;
  private stripePatternRed: CanvasPattern | null = null;

  constructor() {
    this.lightCanvas = document.createElement('canvas');
    const lctx = this.lightCanvas.getContext('2d');
    if (!lctx) throw new Error('2D context unavailable');
    this.lightCtx = lctx;
    this.atlas = new HDTextureAtlas();
    this.initStripePatterns();
  }

  private initStripePatterns(): void {
    this.stripePatternGreen = this.createStripePattern('rgba(74, 222, 128, 0.28)', 'rgba(74, 222, 128, 0.05)');
    this.stripePatternYellow = this.createStripePattern('rgba(250, 204, 21, 0.34)', 'rgba(250, 204, 21, 0.06)');
    this.stripePatternRed = this.createStripePattern('rgba(248, 113, 113, 0.38)', 'rgba(248, 113, 113, 0.07)');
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

    // Rich atmospheric sky/void backdrop gradient
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    const [topCol, botCol] = this.getBackdropColors(level.timeOfDay);
    bg.addColorStop(0, topCol);
    bg.addColorStop(1, botCol);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Apply camera transform
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1) Textured HD Ground Tiles + Animated Water Caustics
    this.drawGroundTiles(ctx, level, time);

    // 2) Sand/Dirt Footprints (Desperados stealth detail!)
    this.drawFootprints(ctx, data.footprints);

    // 3) Ground Markers (extraction zones, objective rings, snares, noise ripples)
    this.drawGroundOverlays(ctx, data);

    // 4) Enemy Patrol Route Preview (for hovered/pinned enemies or Eagle Eye)
    this.drawPatrolRoutes(ctx, data);

    // 5) Raycasted Dual-Zone Vision Cones on ground plane
    this.drawVisionCones(ctx, data);

    // 6) Depth-Sorted 3D World (textured walls/cliffs, architectural props, articulated characters)
    this.drawDepthSortedWorld(ctx, data);

    // 7) Hero Movement Paths & Tactical Showdown Queued Plan Arrows ABOVE canopies
    this.drawPathsAndPlans(ctx, data);

    // 8) Projectiles, Particles & Speech Bark Bubbles
    this.drawProjectiles(ctx, data.projectiles);
    this.drawParticles(ctx, data.particles);
    this.drawSpeechBarks(ctx, data.barks);

    // 9) Skill Targeting Reticle
    this.drawTargetingReticle(ctx, data);

    ctx.restore();

    // 10) Dynamic Atmospheric Lighting & Warm Fire Halos
    this.drawAtmosphereLighting(ctx, width, height, data);

    // 11) Tactical Showdown Frame / Alarm Vignette / Box Selection
    this.drawScreenOverlays(ctx, width, height, data);
  }

  private getBackdropColors(tod: TimeOfDay): [string, string] {
    switch (tod) {
      case 'midnight':
        return ['#060b16', '#101a2e'];
      case 'night':
        return ['#0a1222', '#17233b'];
      case 'dawn':
        return ['#261b1c', '#3e2920'];
      case 'dusk':
        return ['#241517', '#3b211a'];
      case 'day':
        return ['#2d2318', '#423322'];
    }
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
        const top = worldToScreen(x, y, 0);

        if (tile === 'water' || tile === 'shallow') {
          this.drawAnimatedWaterTile(ctx, x, y, tile === 'shallow', time);
          continue;
        }

        // Elevated tiles still draw a sand/dirt ground base beneath them so zero seams ever appear
        const baseType =
          tile === 'wall' || tile === 'low_wall' || tile === 'cliff' ? 'dirt' : tile;
        const sprite = this.atlas.getTileSprite(baseType, x, y);
        ctx.drawImage(sprite.img, top.x - sprite.ax, top.y - sprite.ay);

        // Soft cast shadow from north-west adjacent wall/cliff onto walkable ground
        if (baseType === tile) {
          const nwWall =
            (x > 0 && (level.tiles[y][x - 1] === 'wall' || level.tiles[y][x - 1] === 'cliff')) ||
            (y > 0 && (level.tiles[y - 1][x] === 'wall' || level.tiles[y - 1][x] === 'cliff'));
          if (nwWall) {
            this.drawIsoDiamond(ctx, x, y, 0, 1);
            ctx.fillStyle = 'rgba(12, 8, 4, 0.16)';
            ctx.fill();
          }
        }
      }
    }
  }

  private drawAnimatedWaterTile(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    shallow: boolean,
    time: number
  ): void {
    const c = worldToScreen(x + 0.5, y + 0.5, 0);
    this.drawIsoDiamond(ctx, x, y, 0, 1);
    const g = ctx.createLinearGradient(c.x - 30, c.y - 14, c.x + 30, c.y + 14);
    if (shallow) {
      g.addColorStop(0, '#629ca1');
      g.addColorStop(0.5, '#4e8a90');
      g.addColorStop(1, '#3e777e');
    } else {
      g.addColorStop(0, '#2a7488');
      g.addColorStop(0.5, '#1e5d70');
      g.addColorStop(1, '#16495a');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // Specular animated caustics & shoreline shimmer
    const wave = Math.sin(time * 2.6 + x * 1.3 + y * 0.8) * 4;
    const wave2 = Math.cos(time * 2.1 + x * 0.7 - y * 1.1) * 3;
    ctx.strokeStyle = shallow ? 'rgba(225, 248, 250, 0.45)' : 'rgba(160, 232, 248, 0.36)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c.x - 16 + wave, c.y - 3);
    ctx.quadraticCurveTo(c.x + wave * 0.5, c.y - 7, c.x + 15 + wave, c.y - 2);
    ctx.moveTo(c.x - 10 + wave2, c.y + 6);
    ctx.quadraticCurveTo(c.x + 2 + wave2, c.y + 3, c.x + 12 + wave2, c.y + 7);
    ctx.stroke();

    if (shallow) {
      // Stepping stones hint so players immediately recognize wadeable ford!
      ctx.fillStyle = 'rgba(205, 190, 160, 0.45)';
      ctx.beginPath();
      ctx.ellipse(c.x - 8, c.y + 1, 6, 3, 0.2, 0, Math.PI * 2);
      ctx.ellipse(c.x + 9, c.y - 3, 5, 2.6, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFootprints(ctx: CanvasRenderingContext2D, footprints: Footprint[]): void {
    for (const fp of footprints) {
      const alpha = Math.max(0, (1 - fp.age / fp.maxAge) * 0.48);
      const pos = worldToScreen(fp.x, fp.y, 0.01);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(fp.facing - Math.PI * 0.25);
      ctx.fillStyle = `rgba(52, 34, 18, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(-3, -2, 3.2, 1.6, 0, 0, Math.PI * 2);
      ctx.ellipse(3, 2, 3.2, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPatrolRoutes(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { enemies, hoveredEnemyId, eagleEyeActive, time } = data;
    for (const e of enemies) {
      if (e.state === 'bound' || e.state === 'hidden') continue;
      if (e.waypoints.length < 2) continue;
      if (!(e.pinnedCone || e.id === hoveredEnemyId || eagleEyeActive)) continue;

      ctx.save();
      ctx.beginPath();
      e.waypoints.forEach((wp, idx) => {
        const p = worldToScreen(wp.x, wp.y, 0.04);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      const first = worldToScreen(e.waypoints[0].x, e.waypoints[0].y, 0.04);
      ctx.lineTo(first.x, first.y);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -time * 14;
      ctx.stroke();
      ctx.setLineDash([]);

      for (const wp of e.waypoints) {
        const p = worldToScreen(wp.x, wp.y, 0.04);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.78)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawGroundOverlays(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const { props, ripples, time, hoveredPropId } = data;

    for (const p of props) {
      if (p.type === 'extraction' || p.type === 'objective') {
        if (p.triggered) continue;
        const pos = worldToScreen(p.x, p.y, 0.02);
        const pulse = 0.88 + Math.sin(time * 3.5) * 0.12;
        const r = (p.radius ?? 1.25) * TILE_W * 0.42;
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.scale(1, 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
        ctx.fillStyle =
          p.type === 'extraction' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(245, 194, 73, 0.24)';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = p.type === 'extraction' ? '#38bdf8' : '#f5c249';
        ctx.setLineDash([8, 5]);
        ctx.lineDashOffset = -time * 12;
        ctx.stroke();
        ctx.restore();

        if (p.type === 'extraction') {
          this.drawFloatingTag(ctx, pos.x, pos.y - 24, `★ ${p.label ?? 'Extração'}`, '#7dd3fc');
        }
      } else if (p.type === 'snare' && !p.triggered) {
        const pos = worldToScreen(p.x, p.y, 0.02);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = '#e5c07b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(229,192,123,0.5)';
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
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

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
      ctx.globalAlpha = alpha * 0.88;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, pxR * 0.7, 0, Math.PI * 2);
      ctx.globalAlpha = alpha * 0.42;
      ctx.lineWidth = 1.6;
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
        ? 'rgba(248, 113, 113, 0.9)'
        : isYellow
        ? 'rgba(250, 204, 21, 0.88)'
        : 'rgba(74, 222, 128, 0.8)';
      const innerFill = isRed
        ? 'rgba(239, 68, 68, 0.34)'
        : isYellow
        ? 'rgba(234, 179, 8, 0.30)'
        : 'rgba(34, 197, 94, 0.25)';
      const outerPattern = isRed
        ? this.stripePatternRed
        : isYellow
        ? this.stripePatternYellow
        : this.stripePatternGreen;

      this.traceWorldPoly(ctx, outerPoly);
      ctx.fillStyle = outerPattern ?? innerFill;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = enemy.pinnedCone || enemy.id === hoveredEnemyId ? 2.2 : 1.4;
      ctx.stroke();

      this.traceWorldPoly(ctx, innerPoly);
      ctx.fillStyle = innerFill;
      ctx.fill();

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
        ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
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

      if (hero.path.length > 0 && hero.selected) {
        ctx.save();
        ctx.beginPath();
        const start = worldToScreen(hero.x, hero.y, 0.08);
        ctx.moveTo(start.x, start.y);
        for (const pt of hero.path) {
          const sp = worldToScreen(pt.x, pt.y, 0.08);
          ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = hero.crouching ? 'rgba(134, 239, 172, 0.85)' : 'rgba(250, 204, 21, 0.88)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -time * 20;
        ctx.stroke();

        const last = worldToScreen(hero.path[hero.path.length - 1].x, hero.path[hero.path.length - 1].y, 0.08);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(last.x, last.y, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = def.accentColor;
        ctx.fill();
        ctx.strokeStyle = '#140f09';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      if (hero.plannedAction) {
        const plan = hero.plannedAction;
        const from = worldToScreen(hero.x, hero.y, 0.16);
        const to = worldToScreen(plan.targetPos.x, plan.targetPos.y, 0.16);
        ctx.save();
        ctx.beginPath();
        const midX = (from.x + to.x) * 0.5;
        const midY = (from.y + to.y) * 0.5 - 28;
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo(midX, midY, to.x, to.y);
        ctx.strokeStyle = tacticalMode ? '#fde047' : 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = -time * 30;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(to.x, to.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 14, 9, 0.94)';
        ctx.fill();
        ctx.strokeStyle = def.accentColor;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 13px Inter, sans-serif';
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

    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const tile = level.tiles[y][x];
        if (tile !== 'wall' && tile !== 'low_wall' && tile !== 'cliff') continue;
        const top = worldToScreen(x, y, 0);
        const sprite = this.atlas.getTileSprite(tile, x, y);
        items.push({
          depth: x + y + 0.5,
          draw: () => ctx.drawImage(sprite.img, top.x - sprite.ax, top.y - sprite.ay),
        });
      }
    }

    for (const p of props) {
      if (p.type === 'extraction' || p.type === 'snare') continue;
      items.push({
        depth: p.x + p.y,
        draw: () => this.drawProp(ctx, p, time, p.id === hoveredPropId),
      });
    }

    for (const e of enemies) {
      if (e.state === 'hidden' || e.carriedByHeroId) continue;
      items.push({
        depth: e.x + e.y + 0.08,
        draw: () => this.drawEnemy(ctx, e, time, e.id === hoveredEnemyId),
      });
    }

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

    if (baseZ === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.moveTo(bW.x + 8, bW.y + 5);
      ctx.lineTo(bS.x + 15, bS.y + 7);
      ctx.lineTo(bE.x + 20, bE.y + 4);
      ctx.lineTo(bE.x, bE.y);
      ctx.lineTo(bS.x, bS.y);
      ctx.lineTo(bW.x, bW.y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(tW.x, tW.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.lineTo(bW.x, bW.y);
    ctx.closePath();
    ctx.fillStyle = leftColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(28,20,12,0.48)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tS.x, tS.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(bE.x, bE.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.closePath();
    ctx.fillStyle = rightColor;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tN.x, tN.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(tW.x, tW.y);
    ctx.closePath();
    ctx.fillStyle = topColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,220,0.34)';
    ctx.stroke();
  }

  private drawProp(ctx: CanvasRenderingContext2D, p: Prop, time: number, hovered: boolean): void {
    const pos = worldToScreen(p.x, p.y, 0);

    switch (p.type) {
      case 'house': {
        const w = p.w ?? 2.2;
        const h = p.h ?? 2.2;
        const zh = p.height ?? 2.4;
        this.drawIsoBox(ctx, p.x, p.y, w, h, zh, '#dfd0b4', '#c2ab88', '#968062');
        this.drawIsoBox(ctx, p.x, p.y, w * 0.88, h * 0.88, 0.16, '#b8a282', '#9e896b', '#7d6b52', zh);

        // Exposed Iron-Age Judean cedar roof beam ends along right eaves
        for (let i = -1; i <= 1; i++) {
          const bm = worldToScreen(p.x + w * 0.5, p.y + i * h * 0.28, zh - 0.18);
          ctx.fillStyle = '#5c3c22';
          ctx.fillRect(bm.x - 1, bm.y - 2, 7, 4);
        }

        // Woven linen rooftop pergola canopy
        const p1 = worldToScreen(p.x - w * 0.28, p.y - h * 0.25, zh + 0.55);
        const p2 = worldToScreen(p.x + w * 0.24, p.y - h * 0.25, zh + 0.55);
        const p3 = worldToScreen(p.x + w * 0.24, p.y + h * 0.15, zh + 0.45);
        const p4 = worldToScreen(p.x - w * 0.28, p.y + h * 0.15, zh + 0.45);
        ctx.fillStyle = 'rgba(166, 98, 56, 0.82)';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.lineTo(p4.x, p4.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5c3c22';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Arched wooden doorway with bronze studs
        const door = worldToScreen(p.x + w * 0.12, p.y + h * 0.5, 0.55);
        ctx.fillStyle = '#3f2614';
        ctx.beginPath();
        ctx.roundRect(door.x - 10, door.y - 14, 18, 26, [9, 9, 0, 0]);
        ctx.fill();
        ctx.strokeStyle = '#735334';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Warm lit shuttered window + subtle light spill
        const win = worldToScreen(p.x + w * 0.5, p.y + h * 0.05, 1.38);
        const wg = ctx.createRadialGradient(win.x, win.y, 1, win.x, win.y, 20);
        wg.addColorStop(0, 'rgba(255, 208, 92, 0.5)');
        wg.addColorStop(1, 'rgba(255, 170, 50, 0)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(win.x, win.y, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(win.x - 6, win.y - 6, 12, 12);
        ctx.strokeStyle = '#4a321a';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(win.x - 6, win.y - 6, 12, 12);
        ctx.beginPath();
        ctx.moveTo(win.x, win.y - 6);
        ctx.lineTo(win.x, win.y + 6);
        ctx.stroke();
        break;
      }

      case 'tent': {
        const w = p.w ?? 1.9;
        const h = p.h ?? 1.7;
        const mainColor = p.color ?? '#9d3b2c';
        const darkColor = '#4f1e17';
        const peak = worldToScreen(p.x, p.y, 2.15);
        const cN = worldToScreen(p.x - w * 0.5, p.y - h * 0.5, 0.38);
        const cE = worldToScreen(p.x + w * 0.5, p.y - h * 0.5, 0.38);
        const cS = worldToScreen(p.x + w * 0.5, p.y + h * 0.5, 0.38);
        const cW = worldToScreen(p.x - w * 0.5, p.y + h * 0.5, 0.38);
        const bS = worldToScreen(p.x + w * 0.5, p.y + h * 0.5, 0);
        const bW = worldToScreen(p.x - w * 0.5, p.y + h * 0.5, 0);
        const bE = worldToScreen(p.x + w * 0.5, p.y - h * 0.5, 0);

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(pos.x + 10, pos.y + 5, w * 28, h * 14, 0, 0, Math.PI * 2);
        ctx.fill();

        // Taut guy-ropes to wooden stakes
        ctx.strokeStyle = 'rgba(218, 198, 158, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cW.x, cW.y);
        ctx.lineTo(bW.x - 10, bW.y + 4);
        ctx.moveTo(cE.x, cE.y);
        ctx.lineTo(bE.x + 10, bE.y + 4);
        ctx.moveTo(cS.x, cS.y);
        ctx.lineTo(bS.x, bS.y + 9);
        ctx.stroke();

        // Skirting walls + dark tent entrance flap
        ctx.fillStyle = '#ddd0b4';
        ctx.beginPath();
        ctx.moveTo(cW.x, cW.y);
        ctx.lineTo(cS.x, cS.y);
        ctx.lineTo(bS.x, bS.y);
        ctx.lineTo(bW.x, bW.y);
        ctx.closePath();
        ctx.fill();

        // Open dark doorway triangle on front-left wall
        const midFrontTop = { x: (cW.x + cS.x) * 0.5, y: (cW.y + cS.y) * 0.5 };
        const midFrontBot = { x: (bW.x + bS.x) * 0.5, y: (bW.y + bS.y) * 0.5 };
        ctx.fillStyle = '#1f1510';
        ctx.beginPath();
        ctx.moveTo(midFrontTop.x, midFrontTop.y - 2);
        ctx.lineTo(midFrontBot.x - 8, midFrontBot.y - 2);
        ctx.lineTo(midFrontBot.x + 8, midFrontBot.y + 3);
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

        // Pitched woven canopy with gold stripe ribs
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
          ctx.strokeStyle = 'rgba(245, 212, 130, 0.42)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // Fluttering gold pennant
        ctx.strokeStyle = '#6b4c28';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(peak.x, peak.y);
        ctx.lineTo(peak.x, peak.y - 18);
        ctx.stroke();
        const flutter = Math.sin(time * 4.5 + p.x) * 3.5;
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.moveTo(peak.x, peak.y - 18);
        ctx.lineTo(peak.x + 16, peak.y - 15 + flutter);
        ctx.lineTo(peak.x, peak.y - 10);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'watchtower': {
        this.drawIsoBox(ctx, p.x, p.y, 1.35, 1.35, 2.85, '#a88152', '#82603a', '#604528');
        // Timber cross-braces
        const tl = worldToScreen(p.x - 0.65, p.y + 0.65, 2.4);
        const br = worldToScreen(p.x + 0.65, p.y + 0.65, 0.2);
        const tr = worldToScreen(p.x + 0.65, p.y + 0.65, 2.4);
        const bl = worldToScreen(p.x - 0.65, p.y + 0.65, 0.2);
        ctx.strokeStyle = '#473019';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tl.x, tl.y);
        ctx.lineTo(br.x, br.y);
        ctx.moveTo(tr.x, tr.y);
        ctx.lineTo(bl.x, bl.y);
        ctx.stroke();
        // Top lookout parapet platform
        this.drawIsoBox(ctx, p.x, p.y, 1.65, 1.65, 0.42, '#c49b68', '#967146', '#6e5130', 2.85);
        break;
      }

      case 'bush': {
        const sway = Math.sin(time * 2.1 + p.x * 1.7) * 1.8;
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 4, 25, 12.5, 0, 0, Math.PI * 2);
        ctx.fill();

        const blobs = [
          { dx: -12, dy: -6, r: 12, c: '#324a23' },
          { dx: 11, dy: -5, r: 11.5, c: '#3f5b2d' },
          { dx: 0, dy: -13, r: 13.5, c: '#54733c' },
          { dx: -5, dy: -3, r: 10.5, c: '#486633' },
          { dx: 6, dy: -10, r: 9.5, c: '#6e904d' },
          { dx: -2, dy: -16, r: 7.5, c: '#81a45c' },
        ];
        for (const b of blobs) {
          ctx.fillStyle = b.c;
          ctx.beginPath();
          ctx.arc(pos.x + b.dx + sway, pos.y + b.dy, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if ((p.hiddenBodies ?? 0) > 0) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 30, `${p.hiddenBodies} oculto(s)`, '#fde68a');
        }
        break;
      }

      case 'tree_olive':
      case 'tree_palm':
      case 'tree_cypress': {
        const sway = Math.sin(time * 1.8 + p.x) * 2.4;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(pos.x + 10, pos.y + 4, 28, 14, 0, 0, Math.PI * 2);
        ctx.fill();

        if (p.type === 'tree_olive') {
          ctx.strokeStyle = '#5c4128';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.quadraticCurveTo(pos.x - 5, pos.y - 20, pos.x + 2, pos.y - 38);
          ctx.stroke();

          const canopy = [
            { dx: -16, dy: -41, r: 17, c: '#435934' },
            { dx: 15, dy: -39, r: 16, c: '#50693f' },
            { dx: 0, dy: -52, r: 19, c: '#647f4f' },
            { dx: -8, dy: -49, r: 13, c: '#7e9968' },
            { dx: 7, dy: -53, r: 11, c: '#92ad7b' },
          ];
          for (const c of canopy) {
            ctx.fillStyle = c.c;
            ctx.beginPath();
            ctx.arc(pos.x + c.dx + sway, pos.y + c.dy, c.r, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (p.type === 'tree_palm') {
          ctx.strokeStyle = '#7e5c3a';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.quadraticCurveTo(pos.x + 9, pos.y - 30, pos.x + 4 + sway * 0.6, pos.y - 62);
          ctx.stroke();
          const topX = pos.x + 4 + sway * 0.6;
          const topY = pos.y - 62;
          // Golden date bunches under crown
          ctx.fillStyle = '#c27829';
          ctx.beginPath();
          ctx.arc(topX - 4, topY + 6, 4.5, 0, Math.PI * 2);
          ctx.arc(topX + 5, topY + 7, 4, 0, Math.PI * 2);
          ctx.fill();
          for (let i = 0; i < 7; i++) {
            const ang = (i / 7) * Math.PI * 2 + 0.25;
            ctx.strokeStyle = i % 2 === 0 ? '#447536' : '#639b4e';
            ctx.lineWidth = 4.8;
            ctx.beginPath();
            ctx.moveTo(topX, topY);
            ctx.quadraticCurveTo(
              topX + Math.cos(ang) * 20,
              topY + Math.sin(ang) * 8 - 10,
              topX + Math.cos(ang) * 35 + sway,
              topY + Math.sin(ang) * 15 + 9
            );
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#4e3824';
          ctx.fillRect(pos.x - 3.5, pos.y - 16, 7, 16);
          ctx.fillStyle = '#243f29';
          ctx.beginPath();
          ctx.moveTo(pos.x + sway, pos.y - 74);
          ctx.quadraticCurveTo(pos.x + 15, pos.y - 35, pos.x + 10, pos.y - 12);
          ctx.lineTo(pos.x - 10, pos.y - 12);
          ctx.quadraticCurveTo(pos.x - 15, pos.y - 35, pos.x + sway, pos.y - 74);
          ctx.fill();
          ctx.fillStyle = '#34583b';
          ctx.beginPath();
          ctx.moveTo(pos.x - 2 + sway, pos.y - 68);
          ctx.quadraticCurveTo(pos.x - 8, pos.y - 36, pos.x - 3, pos.y - 14);
          ctx.lineTo(pos.x + 4, pos.y - 14);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'brazier':
      case 'campfire': {
        const isCamp = p.type === 'campfire';
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 3, isCamp ? 22 : 13, isCamp ? 11 : 6.5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isCamp) {
          ctx.fillStyle = '#5c422c';
          ctx.fillRect(pos.x - 13, pos.y - 4, 26, 5);
          ctx.fillStyle = '#7c6f60';
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(pos.x + Math.cos(a) * 15, pos.y + Math.sin(a) * 7.5, 4.2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = '#59442b';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(pos.x - 8, pos.y + 2);
          ctx.lineTo(pos.x, pos.y - 17);
          ctx.lineTo(pos.x + 8, pos.y + 2);
          ctx.stroke();
          ctx.fillStyle = '#785a34';
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y - 18, 11, 5.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#c4984c';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (p.lit !== false) {
          const flick = Math.sin(time * 13 + p.x * 5) * 3.2;
          const fy = isCamp ? pos.y - 7 : pos.y - 21;
          const sz = isCamp ? 1.5 : 1.05;

          const grad = ctx.createRadialGradient(pos.x, fy, 2, pos.x, fy, 36 * sz);
          grad.addColorStop(0, 'rgba(255, 200, 75, 0.62)');
          grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pos.x, fy, 36 * sz, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.moveTo(pos.x - 8 * sz, fy + 2);
          ctx.quadraticCurveTo(pos.x + flick, fy - 25 * sz, pos.x + 8 * sz, fy + 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.moveTo(pos.x - 4 * sz, fy + 2);
          ctx.quadraticCurveTo(pos.x - flick * 0.5, fy - 15 * sz, pos.x + 4 * sz, fy + 2);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(200,205,215,0.48)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y - 18);
          ctx.quadraticCurveTo(pos.x + Math.sin(time * 2.2) * 6, pos.y - 31, pos.x + 2, pos.y - 44);
          ctx.stroke();
        }
        break;
      }

      case 'amphora_rack': {
        if (p.triggered) {
          ctx.fillStyle = '#a05232';
          for (let i = 0; i < 7; i++) {
            const a = i * 0.95;
            ctx.fillRect(pos.x + Math.cos(a) * 15 - 3, pos.y + Math.sin(a) * 8 - 2, 7, 4);
          }
          break;
        }
        this.drawIsoBox(ctx, p.x, p.y, 0.95, 0.72, 0.45, '#8c653e', '#6f4f2f', '#543a21');
        const jars = [
          { dx: -8, dy: -17 },
          { dx: 8, dy: -17 },
          { dx: 0, dy: -28 },
        ];
        for (const j of jars) {
          ctx.fillStyle = '#c8663d';
          ctx.beginPath();
          ctx.ellipse(pos.x + j.dx, pos.y + j.dy, 6.5, 8.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#6e2d16';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          // Ceramic rim highlight
          ctx.fillStyle = '#e59a6e';
          ctx.fillRect(pos.x + j.dx - 3, pos.y + j.dy - 9, 6, 2.5);
        }
        if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 45, 'Ânforas (Derrubar sobre guardas)', '#fbbf24');
        }
        break;
      }

      case 'gate': {
        if (p.open) {
          this.drawIsoBox(ctx, p.x - 0.46, p.y, 0.25, 0.25, 1.45, '#8b653c', '#6e4e2d', '#543b20');
          this.drawIsoBox(ctx, p.x + 0.46, p.y, 0.25, 0.25, 1.45, '#8b653c', '#6e4e2d', '#543b20');
        } else {
          this.drawIsoBox(ctx, p.x, p.y, p.w ?? 1.0, p.h ?? 1.0, 1.5, '#8a6239', '#6e4c2a', '#4e351c');
          ctx.fillStyle = '#eab308';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - 19, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'lever': {
        ctx.fillStyle = '#5c4d3c';
        ctx.fillRect(pos.x - 9, pos.y - 8, 18, 10);
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y - 6);
        ctx.lineTo(pos.x + (p.triggered ? 11 : -11), pos.y - 24);
        ctx.stroke();
        if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 36, p.label ?? 'Alavanca do Portão', '#fbbf24');
        }
        break;
      }

      case 'alarm_horn': {
        ctx.strokeStyle = '#6b4c28';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        ctx.lineTo(pos.x, pos.y - 26);
        ctx.stroke();
        ctx.strokeStyle = p.sabotaged ? '#64748b' : '#f3e2b3';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(pos.x + 4, pos.y - 25, 9.5, 0.6, Math.PI * 1.45);
        ctx.stroke();
        if (p.sabotaged) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 42, 'Shofar Sabotado', '#94a3b8');
        } else if (hovered) {
          this.drawFloatingTag(ctx, pos.x, pos.y - 42, 'Shofar de Alarme (Sabotar c/ Sama)', '#f87171');
        }
        break;
      }

      case 'well': {
        this.drawIsoBox(ctx, p.x, p.y, 1.2, 1.2, 0.68, '#c4b8a4', '#9a8d79', '#736757');
        const top = worldToScreen(p.x, p.y, 0.69);
        ctx.fillStyle = '#164c5e';
        ctx.beginPath();
        ctx.ellipse(top.x, top.y, 17, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Timber bucket hoist arch above the cistern
        ctx.strokeStyle = '#6b4c2a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(top.x - 16, top.y);
        ctx.lineTo(top.x - 16, top.y - 28);
        ctx.lineTo(top.x + 16, top.y - 28);
        ctx.lineTo(top.x + 16, top.y);
        ctx.stroke();
        ctx.strokeStyle = '#d6c198';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(top.x, top.y - 28);
        ctx.lineTo(top.x, top.y - 4);
        ctx.stroke();
        break;
      }

      case 'wagon': {
        this.drawIsoBox(ctx, p.x, p.y, p.w ?? 1.5, p.h ?? 0.9, 0.72, '#ab814e', '#86633a', '#614626');
        // Wooden spoked wheels
        ctx.strokeStyle = '#472e17';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(pos.x - 12, pos.y + 3, 7, 0, Math.PI * 2);
        ctx.arc(pos.x + 12, pos.y + 3, 7, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }

      case 'rock': {
        const w = p.w ?? 1.1;
        const h = p.h ?? 1.0;
        this.drawIsoBox(ctx, p.x, p.y, w, h, p.height ?? 1.15, '#b2916c', '#8b6d4e', '#634c35');
        break;
      }

      case 'saul_sleeping': {
        const rug = worldToScreen(p.x, p.y, 0.05);
        ctx.fillStyle = '#7f1d1d';
        ctx.beginPath();
        ctx.ellipse(rug.x, rug.y, 28, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(rug.x - 2, rug.y - 4, 16, 7.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4a373';
        ctx.beginPath();
        ctx.arc(rug.x - 15, rug.y - 6, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rug.x - 15, rug.y - 8, 5.5, Math.PI, Math.PI * 2);
        ctx.stroke();
        this.drawFloatingTag(ctx, rug.x, rug.y - 26, 'Rei Saul (Não ferir!)', '#fbbf24');
        break;
      }

      case 'objective': {
        if (p.triggered) break;
        const bob = Math.sin(time * 3.2) * 4.5;
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y - 4, 13, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y - 34 + bob);
        ctx.lineTo(pos.x + 11, pos.y - 23 + bob);
        ctx.lineTo(pos.x, pos.y - 12 + bob);
        ctx.lineTo(pos.x - 11, pos.y - 23 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        this.drawFloatingTag(ctx, pos.x, pos.y - 46 + bob * 0.5, p.label ?? 'Objetivo', '#fde047');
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
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(15, 11, 7, 0.86)';
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y - 10, w, 19, 4);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - 0.5);
    ctx.restore();
  }

  private drawHero(ctx: CanvasRenderingContext2D, hero: Hero, time: number): void {
    const def = HERO_DEFS[hero.id];
    const pos = worldToScreen(hero.x, hero.y, 0);
    const moving = hero.path.length > 0;
    const stride = moving ? Math.sin(hero.animTime * 2.5) * 5.2 : 0;
    const crouchDrop = hero.crouching ? 8 : 0;

    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 15, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring
    if (hero.selected) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 21 + Math.sin(time * 5) * 1.3, 0, Math.PI * 2);
      ctx.strokeStyle = def.accentColor;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    if (hero.inBush && hero.crouching) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();
    }

    if (hero.shieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 18, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const bodyY = pos.y - 19 + crouchDrop;
    const cloakFlutter = moving ? Math.sin(time * 9 + hero.x) * 2.5 : Math.sin(time * 2) * 0.8;

    // Articulated sandaled legs
    ctx.strokeStyle = '#4a3220';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x - 3.5, bodyY + 7);
    ctx.lineTo(pos.x - 5 + stride, pos.y + 1);
    ctx.moveTo(pos.x + 3.5, bodyY + 7);
    ctx.lineTo(pos.x + 5 - stride, pos.y + 1);
    ctx.stroke();

    // Flowing layered cloak behind torso
    ctx.fillStyle = def.cloakColor;
    ctx.beginPath();
    ctx.moveTo(pos.x - 10, bodyY - 6);
    ctx.quadraticCurveTo(pos.x - 13 + cloakFlutter, bodyY + 10, pos.x - 6 + cloakFlutter, bodyY + 13);
    ctx.lineTo(pos.x + 7 + cloakFlutter, bodyY + 13);
    ctx.quadraticCurveTo(pos.x + 13, bodyY + 8, pos.x + 10, bodyY - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hero.selected ? 'rgba(253, 224, 71, 0.6)' : 'rgba(15, 10, 6, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Tunic & leather baldric sash
    ctx.fillStyle = def.tunicColor;
    ctx.beginPath();
    ctx.ellipse(pos.x, bodyY - 1, 7.5, hero.crouching ? 7.5 : 9.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b4222';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(pos.x - 6, bodyY - 7);
    ctx.lineTo(pos.x + 6, bodyY + 5);
    ctx.stroke();

    // Facing weapon / signature gear
    const fx = Math.cos(hero.facing - Math.PI * 0.25);
    const fy = Math.sin(hero.facing - Math.PI * 0.25) * 0.5;
    ctx.strokeStyle = def.accentColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(pos.x + fx * 6, bodyY + fy * 4);
    ctx.lineTo(pos.x + fx * 18, bodyY - 3 + fy * 9);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#d8a175';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 13, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,18,10,0.4)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Distinct silhouette headwear per hero
    if (hero.id === 'abisai') {
      ctx.fillStyle = '#223326';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 14, 7.5, Math.PI * 0.85, Math.PI * 2.15);
      ctx.fill();
    } else if (hero.id === 'sama') {
      ctx.fillStyle = '#d9b86c';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 14, 7.5, Math.PI * 0.82, Math.PI * 2.18);
      ctx.fill();
      ctx.strokeStyle = '#735629';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x - 7, bodyY - 15);
      ctx.lineTo(pos.x + 7, bodyY - 15);
      ctx.stroke();
    } else if (hero.id === 'eleazar') {
      // Scarred bronze pauldron + dark braided beard
      ctx.fillStyle = '#b47134';
      ctx.beginPath();
      ctx.ellipse(pos.x - 8, bodyY - 6, 4.8, 4.2, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#332419';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 15, 6.6, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(pos.x - 3, bodyY - 9, 6, 4);
    } else {
      // Davi wavy hair + golden Judean headband
      ctx.fillStyle = '#2a1d15';
      ctx.beginPath();
      ctx.arc(pos.x, bodyY - 15, 7.2, Math.PI * 0.88, Math.PI * 2.12);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pos.x - 6.5, bodyY - 15);
      ctx.lineTo(pos.x + 6.5, bodyY - 15);
      ctx.stroke();
    }

    if (hero.carryingEnemyId) {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(pos.x, bodyY - 22, 13, 5.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hero.hp < hero.maxHp) {
      const bw = 32;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(pos.x - bw * 0.5, bodyY - 31, bw, 4.5);
      ctx.fillStyle = hero.hp > 40 ? '#4ade80' : '#ef4444';
      ctx.fillRect(pos.x - bw * 0.5, bodyY - 31, bw * (hero.hp / hero.maxHp), 4.5);
    }

    if (hero.selected) {
      ctx.font = '700 10.5px Cinzel, serif';
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.fillText(hero.name.toUpperCase(), pos.x, bodyY - (hero.hp < hero.maxHp ? 36 : 27));
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, time: number, hovered: boolean): void {
    const pos = worldToScreen(enemy.x, enemy.y, 0);

    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 2, 14.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    if (enemy.state === 'stunned' || enemy.state === 'bound') {
      ctx.fillStyle = enemy.faction === 'philistine' ? '#7f1d1d' : '#475569';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - 2, 14, 6.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cfa07a';
      ctx.beginPath();
      ctx.arc(pos.x - 12, pos.y - 4, 5, 0, Math.PI * 2);
      ctx.fill();
      if (enemy.state === 'bound') {
        ctx.strokeStyle = '#e5c07b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(pos.x - 4, pos.y - 7);
        ctx.lineTo(pos.x - 1, pos.y + 3);
        ctx.moveTo(pos.x + 3, pos.y - 7);
        ctx.lineTo(pos.x + 6, pos.y + 3);
        ctx.stroke();
      } else {
        const starA = time * 4;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(pos.x - 12 + Math.cos(starA) * 8, pos.y - 14 + Math.sin(starA) * 3.5, 2.5, 0, Math.PI * 2);
        ctx.arc(pos.x - 12 - Math.cos(starA) * 8, pos.y - 14 - Math.sin(starA) * 3.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hovered) {
        this.drawFloatingTag(
          ctx,
          pos.x,
          pos.y - 24,
          enemy.state === 'bound' ? 'Amarrado (Clique p/ carregar)' : 'Atordoado (Finalize c/ E)',
          '#fde68a'
        );
      }
      return;
    }

    const moving = enemy.path.length > 0;
    const stride = moving ? Math.sin(enemy.animTime * 2.4) * 4.8 : 0;
    const bodyY = pos.y - 19;

    if (hovered || enemy.pinnedCone) {
      ctx.save();
      ctx.translate(pos.x, pos.y + 1);
      ctx.scale(1, 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.strokeStyle = enemy.pinnedCone ? '#facc15' : '#f87171';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // Legs
    ctx.strokeStyle = '#332419';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x - 3.5, bodyY + 7);
    ctx.lineTo(pos.x - 4.5 + stride, pos.y + 1);
    ctx.moveTo(pos.x + 3.5, bodyY + 7);
    ctx.lineTo(pos.x + 4.5 - stride, pos.y + 1);
    ctx.stroke();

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
    ctx.ellipse(pos.x, bodyY, enemy.archetype === 'captain' ? 12 : 10, 12.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = enemy.archetype === 'captain' ? 2.5 : 1.3;
    ctx.stroke();

    // Round bronze buckler on Captains / Guards
    if (enemy.archetype === 'captain' || enemy.faction === 'philistine') {
      ctx.fillStyle = enemy.archetype === 'captain' ? '#ca8a04' : '#78350f';
      ctx.beginPath();
      ctx.ellipse(pos.x - 9, bodyY + 1, 5.5, 7, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Spear / Bow facing
    const sx = Math.cos(enemy.facing - Math.PI * 0.25);
    const sy = Math.sin(enemy.facing - Math.PI * 0.25) * 0.5;
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(pos.x - sx * 7, bodyY + 5 - sy * 4);
    ctx.lineTo(pos.x + sx * 22, bodyY - 14 + sy * 11);
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.arc(pos.x + sx * 22, bodyY - 14 + sy * 11, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Head & Bronze Helmet
    ctx.fillStyle = '#cf9a72';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 13, 6.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = enemy.archetype === 'captain' ? '#ca8a04' : '#64748b';
    ctx.beginPath();
    ctx.arc(pos.x, bodyY - 15, 7, Math.PI, Math.PI * 2);
    ctx.fill();

    if (enemy.archetype === 'captain' || enemy.faction === 'philistine') {
      ctx.fillStyle = enemy.archetype === 'captain' ? '#facc15' : '#dc2626';
      ctx.beginPath();
      ctx.moveTo(pos.x - 4.5, bodyY - 21);
      ctx.lineTo(pos.x, bodyY - 30);
      ctx.lineTo(pos.x + 4.5, bodyY - 21);
      ctx.closePath();
      ctx.fill();
    }

    if (enemy.state === 'alert' || enemy.state === 'alarm_run') {
      ctx.font = '900 19px Cinzel, serif';
      ctx.fillStyle = '#ef4444';
      ctx.textAlign = 'center';
      ctx.fillText(enemy.state === 'alarm_run' ? '📯!' : '!', pos.x, bodyY - 31);
    } else if (enemy.distractedByHarp) {
      ctx.font = '700 15px Inter, sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'center';
      ctx.fillText('♫', pos.x, bodyY - 30 + Math.sin(time * 5) * 2.5);
    } else if (enemy.state === 'suspicious' || enemy.state === 'investigating') {
      ctx.font = '800 17px Cinzel, serif';
      ctx.fillStyle = '#facc15';
      ctx.textAlign = 'center';
      ctx.fillText('?', pos.x, bodyY - 31);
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
      this.drawFloatingTag(ctx, pos.x, bodyY - 42, `${enemy.name} • ${roleLabel}`, '#fca5a5');
    }
  }

  private drawSpeechBarks(ctx: CanvasRenderingContext2D, barks: SpeechBark[]): void {
    for (const b of barks) {
      const pos = worldToScreen(b.x, b.y, 1.85);
      const fade = Math.min(1, (b.life - b.age) * 2.2);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.font = 'italic 600 11.5px "Crimson Pro", Georgia, serif';
      const w = ctx.measureText(b.text).width + 16;
      const bx = pos.x - w * 0.5;
      const by = pos.y - 24;
      ctx.fillStyle = 'rgba(22, 16, 11, 0.92)';
      ctx.beginPath();
      ctx.roundRect(bx, by, w, 22, 6);
      ctx.fill();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, pos.x, by + 11);
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: Projectile[]): void {
    for (const p of projectiles) {
      const arcZ = Math.sin(p.progress * Math.PI) * 1.45;
      const pos = worldToScreen(p.x, p.y, 0.55 + arcZ);
      ctx.save();
      if (p.kind === 'stone') {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        const ang = Math.atan2(p.targetY - p.startY, p.targetX - p.startX) - Math.PI * 0.25;
        ctx.translate(pos.x, pos.y);
        ctx.rotate(ang);
        ctx.strokeStyle = p.kind === 'spear' ? '#f59e0b' : '#f87171';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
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
        ctx.font = '700 16px Inter, sans-serif';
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

    ctx.save();
    ctx.translate(heroPos.x, heroPos.y);
    ctx.scale(1, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, skill.range * TILE_W * 0.48, 0, Math.PI * 2);
    ctx.strokeStyle = inRange ? 'rgba(250, 204, 21, 0.5)' : 'rgba(248, 113, 113, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(targetPos.x, targetPos.y);
    ctx.scale(1, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.strokeStyle = inRange ? skill.color : '#ef4444';
    ctx.lineWidth = 2.8;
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
      midnight: 'rgba(6, 12, 28, 0.50)',
      night: 'rgba(10, 18, 38, 0.40)',
      dawn: 'rgba(92, 48, 22, 0.13)',
      dusk: 'rgba(72, 28, 18, 0.22)',
    };
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = tintMap[tod];
    lctx.fillRect(0, 0, width, height);

    lctx.globalCompositeOperation = 'destination-out';
    for (const p of props) {
      if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
        const sp = worldToScreen(p.x, p.y, 0.35);
        const sx = (sp.x - camera.x) * camera.zoom + width * 0.5;
        const sy = (sp.y - camera.y) * camera.zoom + height * 0.5;
        const flick = 1 + Math.sin(time * 9 + p.x * 3) * 0.05;
        const r = (p.radius ?? (p.type === 'campfire' ? 4.8 : 3.6)) * TILE_W * 0.54 * camera.zoom * flick;
        const g = lctx.createRadialGradient(sx, sy, r * 0.08, sx, sy, r);
        g.addColorStop(0, 'rgba(0,0,0,0.96)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.62)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(sx, sy, r, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    ctx.drawImage(this.lightCanvas, 0, 0);

    if (tod === 'night' || tod === 'midnight' || tod === 'dusk') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const p of props) {
        if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
          const sp = worldToScreen(p.x, p.y, 0.35);
          const sx = (sp.x - camera.x) * camera.zoom + width * 0.5;
          const sy = (sp.y - camera.y) * camera.zoom + height * 0.5;
          const r = (p.type === 'campfire' ? 148 : 112) * camera.zoom;
          const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
          g.addColorStop(0, 'rgba(255, 168, 62, 0.25)');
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

      ctx.strokeStyle = 'rgba(245, 194, 73, 0.78)';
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
            : t === 'shallow'
            ? '#3e777e'
            : t === 'grass'
            ? '#3d522c'
            : t === 'carpet'
            ? '#702019'
            : '#6f5c43';
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }

    for (const p of props) {
      if ((p.type === 'objective' || p.type === 'extraction') && !p.triggered) {
        ctx.fillStyle = p.type === 'extraction' ? '#38bdf8' : '#facc15';
        ctx.beginPath();
        ctx.arc(p.x * sx, p.y * sy, 4.2, 0, Math.PI * 2);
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

    for (const e of enemies) {
      if (e.state === 'hidden' || e.state === 'bound') continue;
      ctx.fillStyle = e.state === 'alert' || e.state === 'alarm_run' ? '#ef4444' : '#f97316';
      ctx.beginPath();
      ctx.arc(e.x * sx, e.y * sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const hero of heroes) {
      if (!hero.alive) continue;
      ctx.fillStyle = hero.selected ? '#fde047' : '#4ade80';
      ctx.beginPath();
      ctx.arc(hero.x * sx, hero.y * sy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
