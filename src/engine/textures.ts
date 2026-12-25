import type { TileType } from '../types';
import { ELEV_PX, TILE_H, TILE_W } from './iso';

// Deterministic pseudo-random helper for painterly organic texture baking
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface TileSpriteSet {
  variants: HTMLCanvasElement[];
  anchorX: number;
  anchorY: number;
}

export class HDTextureAtlas {
  private tileCache = new Map<TileType, TileSpriteSet>();

  constructor() {
    this.bakeAllTiles();
  }

  public getTileSprite(type: TileType, tx: number, ty: number): { img: HTMLCanvasElement; ax: number; ay: number } {
    const set = this.tileCache.get(type);
    if (!set) {
      const fallback = this.tileCache.get('sand')!;
      return { img: fallback.variants[0], ax: fallback.anchorX, ay: fallback.anchorY };
    }
    const idx = Math.abs((tx * 31 + ty * 17) % set.variants.length);
    return { img: set.variants[idx], ax: set.anchorX, ay: set.anchorY };
  }

  private bakeAllTiles(): void {
    const flatTypes: TileType[] = [
      'sand',
      'cobble',
      'grass',
      'stone_floor',
      'dirt',
      'carpet',
      'cave_floor',
    ];
    for (const type of flatTypes) {
      const variants: HTMLCanvasElement[] = [];
      for (let v = 0; v < 4; v++) {
        variants.push(this.bakeFlatTile(type, v));
      }
      this.tileCache.set(type, {
        variants,
        anchorX: TILE_W * 0.5,
        anchorY: 2,
      });
    }

    const elevSpecs: Array<{ type: TileType; elev: number }> = [
      { type: 'low_wall', elev: 0.58 },
      { type: 'wall', elev: 1.58 },
      { type: 'cliff', elev: 1.92 },
    ];
    for (const spec of elevSpecs) {
      const variants: HTMLCanvasElement[] = [];
      const extraH = Math.ceil(spec.elev * ELEV_PX) + 8;
      for (let v = 0; v < 3; v++) {
        variants.push(this.bakeElevatedTile(spec.type, spec.elev, extraH, v));
      }
      this.tileCache.set(spec.type, {
        variants,
        anchorX: TILE_W * 0.5,
        anchorY: extraH,
      });
    }
  }

  private traceDiamond(ctx: CanvasRenderingContext2D, cx: number, topY: number): void {
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx + TILE_W * 0.5, topY + TILE_H * 0.5);
    ctx.lineTo(cx, topY + TILE_H);
    ctx.lineTo(cx - TILE_W * 0.5, topY + TILE_H * 0.5);
    ctx.closePath();
  }

  private bakeFlatTile(type: TileType, variant: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = TILE_W + 4;
    c.height = TILE_H + 4;
    const ctx = c.getContext('2d')!;
    const cx = c.width * 0.5;
    const topY = 2;
    const rng = seededRand((type.charCodeAt(0) * 997 + variant * 131) ^ 0x5f3759df);

    ctx.save();
    this.traceDiamond(ctx, cx, topY);
    ctx.clip();

    // Base painterly gradient
    const g = ctx.createLinearGradient(cx - 24, topY, cx + 24, topY + TILE_H);
    switch (type) {
      case 'sand':
        g.addColorStop(0, '#d8b47c');
        g.addColorStop(0.5, '#c9a168');
        g.addColorStop(1, '#b88e54');
        break;
      case 'cobble':
        g.addColorStop(0, '#afa38e');
        g.addColorStop(0.5, '#9b8f7b');
        g.addColorStop(1, '#857a67');
        break;
      case 'grass':
        g.addColorStop(0, '#7d9553');
        g.addColorStop(0.5, '#6a8245');
        g.addColorStop(1, '#586e37');
        break;
      case 'stone_floor':
        g.addColorStop(0, '#cbbba0');
        g.addColorStop(0.5, '#b9a88b');
        g.addColorStop(1, '#a69478');
        break;
      case 'dirt':
        g.addColorStop(0, '#ab8a62');
        g.addColorStop(0.5, '#997852');
        g.addColorStop(1, '#866643');
        break;
      case 'carpet':
        g.addColorStop(0, '#9e352a');
        g.addColorStop(0.5, '#882a21');
        g.addColorStop(1, '#702019');
        break;
      case 'cave_floor':
        g.addColorStop(0, '#625a52');
        g.addColorStop(0.5, '#524b44');
        g.addColorStop(1, '#433d37');
        break;
      default:
        g.addColorStop(0, '#c8a36c');
        g.addColorStop(1, '#b08b55');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);

    // Organic brushwork / mineral grain speckles
    for (let i = 0; i < 42; i++) {
      const px = rng() * c.width;
      const py = rng() * c.height;
      const rw = 2 + rng() * 6;
      const rh = 1 + rng() * 3;
      const light = rng() > 0.5;
      ctx.fillStyle = light ? 'rgba(255, 245, 220, 0.085)' : 'rgba(35, 22, 10, 0.09)';
      ctx.beginPath();
      ctx.ellipse(px, py, rw, rh, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Specific architectural / natural tile surface detail
    if (type === 'cobble') {
      // Individual bevelled limestone flagstones
      const stones = [
        { x: cx - 16, y: topY + 14, w: 18, h: 9 },
        { x: cx + 4, y: topY + 11, w: 17, h: 9 },
        { x: cx - 8, y: topY + 24, w: 20, h: 10 },
        { x: cx + 14, y: topY + 21, w: 15, h: 8 },
        { x: cx - 22, y: topY + 23, w: 14, h: 8 },
      ];
      for (const s of stones) {
        ctx.fillStyle = rng() > 0.45 ? 'rgba(230,220,198,0.16)' : 'rgba(72,62,48,0.16)';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.w * 0.5, s.h * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(42,34,24,0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else if (type === 'stone_floor') {
      // Ornate Judean sanctuary ashlar masonry with golden mortar gleam
      ctx.strokeStyle = 'rgba(68, 54, 34, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - 21, topY + 10.5);
      ctx.lineTo(cx + 21, topY + 31.5);
      ctx.moveTo(cx + 21, topY + 10.5);
      ctx.lineTo(cx - 21, topY + 31.5);
      ctx.stroke();
      // Inset medallion diamond
      ctx.strokeStyle = 'rgba(245, 224, 175, 0.25)';
      ctx.beginPath();
      ctx.moveTo(cx, topY + 8);
      ctx.lineTo(cx + 22, topY + 21);
      ctx.lineTo(cx, topY + 34);
      ctx.lineTo(cx - 22, topY + 21);
      ctx.closePath();
      ctx.stroke();
    } else if (type === 'carpet') {
      // Woven gold brocade border & geometric diamond emblem
      ctx.strokeStyle = 'rgba(245, 198, 92, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, topY + 5);
      ctx.lineTo(cx + 32, topY + 21);
      ctx.lineTo(cx, topY + 37);
      ctx.lineTo(cx - 32, topY + 21);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(235, 185, 78, 0.32)';
      ctx.beginPath();
      ctx.moveTo(cx, topY + 14);
      ctx.lineTo(cx + 12, topY + 21);
      ctx.lineTo(cx, topY + 28);
      ctx.lineTo(cx - 12, topY + 21);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'sand') {
      // Wind-swept Judean desert ripples & tiny pebbles
      ctx.strokeStyle = 'rgba(248, 224, 175, 0.24)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        const ry = topY + 12 + i * 9 + rng() * 3;
        ctx.beginPath();
        ctx.moveTo(cx - 20, ry);
        ctx.quadraticCurveTo(cx, ry - 4, cx + 20, ry + 1);
        ctx.stroke();
      }
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = 'rgba(110, 76, 40, 0.35)';
        ctx.beginPath();
        ctx.arc(cx + (rng() - 0.5) * 44, topY + 8 + rng() * 26, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'grass') {
      // Layered grass blades & occasional desert chamomile dot
      for (let i = 0; i < 14; i++) {
        const bx = cx + (rng() - 0.5) * 52;
        const by = topY + 8 + rng() * 28;
        ctx.strokeStyle = rng() > 0.4 ? 'rgba(154, 188, 92, 0.55)' : 'rgba(62, 84, 34, 0.48)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (rng() - 0.5) * 4, by - 4 - rng() * 4);
        ctx.stroke();
      }
      if (variant === 2) {
        ctx.fillStyle = 'rgba(252, 240, 178, 0.72)';
        ctx.beginPath();
        ctx.arc(cx + 8, topY + 19, 1.8, 0, Math.PI * 2);
        ctx.arc(cx - 10, topY + 25, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'dirt') {
      // Worn footpath pebbles and dry earth cracks
      ctx.strokeStyle = 'rgba(58, 38, 20, 0.25)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx - 12, topY + 18);
      ctx.lineTo(cx - 2, topY + 23);
      ctx.lineTo(cx + 11, topY + 19);
      ctx.stroke();
    } else if (type === 'cave_floor') {
      // Damp limestone cave cracks & mineral sheen
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - 16, topY + 20);
      ctx.lineTo(cx, topY + 14);
      ctx.lineTo(cx + 18, topY + 24);
      ctx.stroke();
    }

    ctx.restore();

    // Only draw masonry tile seams on architectural floors (cobble, stone_floor, carpet)
    // Organic terrain (sand, dirt, grass, cave_floor) stays seamless and painterly!
    if (type === 'carpet' || type === 'cobble' || type === 'stone_floor') {
      this.traceDiamond(ctx, cx, topY);
      ctx.strokeStyle =
        type === 'carpet'
          ? 'rgba(235, 185, 85, 0.34)'
          : 'rgba(42, 34, 24, 0.24)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    return c;
  }

  private bakeElevatedTile(
    type: TileType,
    elev: number,
    extraH: number,
    variant: number
  ): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = TILE_W + 6;
    c.height = TILE_H + extraH + 6;
    const ctx = c.getContext('2d')!;
    const cx = c.width * 0.5;
    const baseTopY = extraH;
    const zPx = elev * ELEV_PX;
    const rng = seededRand((type.charCodeAt(0) * 613 + variant * 277) ^ 0x123456);

    const tN = { x: cx, y: baseTopY - zPx };
    const tE = { x: cx + TILE_W * 0.5, y: baseTopY + TILE_H * 0.5 - zPx };
    const tS = { x: cx, y: baseTopY + TILE_H - zPx };
    const tW = { x: cx - TILE_W * 0.5, y: baseTopY + TILE_H * 0.5 - zPx };
    const bE = { x: cx + TILE_W * 0.5, y: baseTopY + TILE_H * 0.5 };
    const bS = { x: cx, y: baseTopY + TILE_H };
    const bW = { x: cx - TILE_W * 0.5, y: baseTopY + TILE_H * 0.5 };

    const isCliff = type === 'cliff';
    const isLow = type === 'low_wall';

    // Left sunlit face (W -> S)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tW.x, tW.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.lineTo(bW.x, bW.y);
    ctx.closePath();
    const lg = ctx.createLinearGradient(tW.x, tW.y, bS.x, bS.y);
    if (isCliff) {
      lg.addColorStop(0, '#9c7049');
      lg.addColorStop(0.55, '#825a38');
      lg.addColorStop(1, '#684528');
    } else {
      lg.addColorStop(0, '#b3a082');
      lg.addColorStop(1, '#8c7a5f');
    }
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.clip();
    this.drawFaceStonework(ctx, tW, tS, bS, bW, isCliff, isLow, rng, false);
    ctx.restore();

    // Right shadowed face (S -> E)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tS.x, tS.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(bE.x, bE.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.closePath();
    const rg = ctx.createLinearGradient(tS.x, tS.y, bE.x, bE.y);
    if (isCliff) {
      rg.addColorStop(0, '#724d2f');
      rg.addColorStop(0.6, '#5c3c22');
      rg.addColorStop(1, '#472d18');
    } else {
      rg.addColorStop(0, '#85745b');
      rg.addColorStop(1, '#61523f');
    }
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.clip();
    this.drawFaceStonework(ctx, tS, tE, bE, bS, isCliff, isLow, rng, true);
    ctx.restore();

    // Top cap face
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tN.x, tN.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.lineTo(tW.x, tW.y);
    ctx.closePath();
    const tg = ctx.createLinearGradient(tN.x, tN.y, tS.x, tS.y);
    if (isCliff) {
      tg.addColorStop(0, '#cca06e');
      tg.addColorStop(1, '#ab8052');
    } else {
      tg.addColorStop(0, '#dcd0b6');
      tg.addColorStop(1, '#bfb093');
    }
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.clip();
    // Surface weathering on top face
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,248,230,0.12)' : 'rgba(52,36,20,0.12)';
      ctx.beginPath();
      ctx.ellipse(
        cx + (rng() - 0.5) * 56,
        tN.y + 4 + rng() * (TILE_H - 8),
        3 + rng() * 5,
        1.5 + rng() * 2.5,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();

    // Crisp rim highlights & shadow outlines
    ctx.strokeStyle = 'rgba(28, 20, 12, 0.48)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tW.x, tW.y);
    ctx.lineTo(bW.x, bW.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.lineTo(bE.x, bE.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.moveTo(tS.x, tS.y);
    ctx.lineTo(bS.x, bS.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 245, 222, 0.34)';
    ctx.beginPath();
    ctx.moveTo(tW.x, tW.y);
    ctx.lineTo(tN.x, tN.y);
    ctx.lineTo(tE.x, tE.y);
    ctx.lineTo(tS.x, tS.y);
    ctx.closePath();
    ctx.stroke();

    return c;
  }

  private drawFaceStonework(
    ctx: CanvasRenderingContext2D,
    tl: { x: number; y: number },
    tr: { x: number; y: number },
    br: { x: number; y: number },
    bl: { x: number; y: number },
    isCliff: boolean,
    isLow: boolean,
    rng: () => number,
    darkSide: boolean
  ): void {
    const courses = isLow ? 2 : isCliff ? 5 : 4;
    for (let r = 1; r < courses; r++) {
      const t = r / courses;
      const lx = tl.x + (bl.x - tl.x) * t;
      const ly = tl.y + (bl.y - tl.y) * t;
      const rx = tr.x + (br.x - tr.x) * t;
      const ry = tr.y + (br.y - tr.y) * t;
      ctx.strokeStyle = isCliff
        ? darkSide
          ? 'rgba(30, 16, 8, 0.42)'
          : 'rgba(55, 32, 14, 0.36)'
        : 'rgba(38, 28, 18, 0.34)';
      ctx.lineWidth = isCliff ? 1.5 : 1.0;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      if (isCliff) {
        ctx.quadraticCurveTo((lx + rx) * 0.5, (ly + ry) * 0.5 + (rng() - 0.5) * 6, rx, ry);
      } else {
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();

      // Masonry vertical joints
      if (!isCliff) {
        const joints = r % 2 === 0 ? [0.33, 0.68] : [0.22, 0.54, 0.82];
        const nextT = Math.min(1, (r + 1) / courses);
        for (const j of joints) {
          const topX = lx + (rx - lx) * j;
          const topY = ly + (ry - ly) * j;
          const botLx = tl.x + (bl.x - tl.x) * nextT;
          const botLy = tl.y + (bl.y - tl.y) * nextT;
          const botRx = tr.x + (br.x - tr.x) * nextT;
          const botRy = tr.y + (br.y - tr.y) * nextT;
          ctx.beginPath();
          ctx.moveTo(topX, topY);
          ctx.lineTo(botLx + (botRx - botLx) * j, botLy + (botRy - botLy) * j);
          ctx.stroke();
        }
      }
    }

    // Occasional moss / weathering near base of masonry wall
    if (!isCliff && rng() > 0.35) {
      const mx = (bl.x + br.x) * 0.5 + (rng() - 0.5) * 14;
      const my = (bl.y + br.y) * 0.5 - 3;
      ctx.fillStyle = 'rgba(72, 96, 46, 0.32)';
      ctx.beginPath();
      ctx.ellipse(mx, my, 7, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
