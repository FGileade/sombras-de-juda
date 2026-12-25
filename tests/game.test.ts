import { describe, expect, it } from 'vitest';
import { checkEnemyVisionOfHero, createEnemyFromDef, getEffectiveVisionRange } from '../src/engine/ai';
import { SoundEngine } from '../src/engine/audio';
import {
  computeVisionPolygon,
  findPath,
  hasLineOfSight,
  isWalkablePoint,
  screenToWorld,
  worldToScreen,
} from '../src/engine/iso';
import { GameEngine } from '../src/game/GameEngine';
import { buildAllLevels } from '../src/levels';

describe('Isometric Math, LOS & Pathfinding', () => {
  it('round-trips worldToScreen and screenToWorld accurately', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 5.5, y: 12.25 },
      { x: 19.3, y: 3.7 },
    ];
    for (const p of pts) {
      const s = worldToScreen(p.x, p.y, 0);
      const w = screenToWorld(s.x, s.y);
      expect(w.x).toBeCloseTo(p.x, 5);
      expect(w.y).toBeCloseTo(p.y, 5);
    }
  });

  it('computes raycasted vision polygon clipped by walls', () => {
    const levels = buildAllLevels();
    const engine = new GameEngine(levels, new SoundEngine());
    const ctx = engine.getCollisionContext();
    const poly = computeVisionPolygon(ctx, { x: 12.5, y: 9.5 }, 0, 0.5, 6.0, 16, false);
    expect(poly.length).toBe(18);
    // Wall is at x=14, so rays facing east (angle 0) must not penetrate x > 14.2
    const centerRay = poly[9];
    expect(centerRay.x).toBeLessThanOrEqual(14.2);
  });

  it('distinguishes standing vs crouching behind low_wall and outer vision cone', () => {
    const levels = buildAllLevels();
    const engine = new GameEngine(levels, new SoundEngine());
    engine.loadLevel(0, 'playing');
    const ctx = engine.getCollisionContext();

    // Put hero and enemy on opposite sides of low_wall at (5..7, 7)
    const enemy = createEnemyFromDef({
      id: 'test_e',
      name: 'Teste',
      archetype: 'guard',
      faction: 'saul',
      x: 6.5,
      y: 5.5,
      facing: Math.PI / 2, // looking south toward y=8.5
      waypoints: [],
    });
    const hero = engine.heroes[0];
    hero.x = 6.5;
    hero.y = 8.5;
    hero.inBush = false;

    // Standing: sees over low_wall
    hero.crouching = false;
    expect(hasLineOfSight(ctx, enemy, hero, false)).toBe(true);
    const standingVis = checkEnemyVisionOfHero(ctx, enemy, hero, engine.props, 'day');
    expect(standingVis.canSee).toBe(true);

    // Crouching: hidden behind low_wall!
    hero.crouching = true;
    expect(hasLineOfSight(ctx, enemy, hero, true)).toBe(false);
    const crouchVis = checkEnemyVisionOfHero(ctx, enemy, hero, engine.props, 'day');
    expect(crouchVis.canSee).toBe(false);
  });

  it('hides crouched heroes inside the outer striped vision cone zone', () => {
    const levels = buildAllLevels();
    const engine = new GameEngine(levels, new SoundEngine());
    engine.loadLevel(1, 'playing'); // Nob open stone courtyard
    const ctx = engine.getCollisionContext();
    const enemy = createEnemyFromDef({
      id: 'test_outer',
      name: 'Guarda',
      archetype: 'guard',
      faction: 'doeg',
      x: 4.5,
      y: 12.5,
      facing: 0,
      waypoints: [],
    });
    const range = getEffectiveVisionRange(enemy, engine.props, 'day');
    const hero = engine.heroes[0];
    hero.x = 4.5 + range * 0.78; // Clearly in outer striped zone (> 56%)
    hero.y = 12.5;
    hero.inBush = false;

    hero.crouching = false;
    expect(checkEnemyVisionOfHero(ctx, enemy, hero, engine.props, 'day').canSee).toBe(true);

    hero.crouching = true;
    expect(checkEnemyVisionOfHero(ctx, enemy, hero, engine.props, 'day').canSee).toBe(false);
  });
});

describe('All Five Biblical Missions — Integrity & Solvability', () => {
  const levels = buildAllLevels();

  it('defines exactly 5 unique missions with biblical Scripture references', () => {
    expect(levels.length).toBe(5);
    const slugs = new Set(levels.map((l) => l.slug));
    expect(slugs.size).toBe(5);
    for (const lvl of levels) {
      expect(lvl.scriptureRef.length).toBeGreaterThan(4);
      expect(lvl.scriptureQuote.length).toBeGreaterThan(15);
      expect(lvl.heroes.length).toBeGreaterThanOrEqual(2);
      expect(lvl.enemies.length).toBeGreaterThanOrEqual(5);
      expect(lvl.objectives.some((o) => o.type === 'interact')).toBe(true);
      expect(lvl.objectives.some((o) => o.type === 'extract')).toBe(true);
    }
  });

  for (let i = 0; i < 5; i++) {
    it(`Level ${i + 1} (${levels[i].title}) has walkable spawns, patrols, and reachable objectives/extraction`, () => {
      const engine = new GameEngine(levels, new SoundEngine());
      engine.loadLevel(i, 'playing');
      const ctx = engine.getCollisionContext();

      // Every hero starts on a walkable spot
      for (const h of engine.heroes) {
        expect(isWalkablePoint(ctx, h.x, h.y)).toBe(true);
      }

      // Every enemy starts on a walkable spot and has walkable waypoints
      for (const e of engine.enemies) {
        expect(isWalkablePoint(ctx, e.x, e.y)).toBe(true);
        for (const wp of e.waypoints) {
          expect(isWalkablePoint(ctx, wp.x, wp.y)).toBe(true);
        }
      }

      // Verify heroes are safely unobserved at spawn for the first 12 seconds (full patrol cycle)
      for (let step = 0; step < 240; step++) {
        engine.update(0.05);
      }
      expect(engine.alarmLevel).toBe(0);
      expect(engine.stats.timesSpotted).toBe(0);

      // Open any lever-locked gates to verify full map connectivity
      for (const p of engine.props) {
        if (p.type === 'gate') p.open = true;
      }

      const startHero = engine.heroes[0];
      const objProps = engine.props.filter((p) => p.type === 'objective' || p.type === 'extraction');
      expect(objProps.length).toBeGreaterThanOrEqual(2);
      for (const prop of objProps) {
        const path = findPath(ctx, startHero, { x: prop.x, y: prop.y });
        expect(path.length).toBeGreaterThan(0);
      }
    });
  }
});

describe('Tactical Stealth Mechanics, Abilities, Showdown Mode & Progression', () => {
  it('supports Tactical Mode coordinated planning and simultaneous execution', () => {
    const engine = new GameEngine(buildAllLevels(), new SoundEngine());
    engine.loadLevel(0, 'playing');

    engine.toggleTacticalMode();
    expect(engine.tacticalMode).toBe(true);

    // Queue move for Hero 0 (Davi) and skill W (Harp) or move for Hero 1 (Abisai)
    engine.selectHeroByIndex(0);
    engine.handleWorldClick({ x: 5.5, y: 14.5 });
    expect(engine.heroes[0].plannedAction).not.toBeNull();

    engine.selectHeroByIndex(1);
    engine.handleWorldClick({ x: 6.5, y: 15.0 });
    expect(engine.heroes[1].plannedAction).not.toBeNull();

    // While frozen in tactical mode, heroes must not move
    const daviXBefore = engine.heroes[0].x;
    engine.update(0.05);
    expect(engine.heroes[0].x).toBe(daviXBefore);

    // Execute coordinated plan!
    engine.executePlannedActions();
    expect(engine.tacticalMode).toBe(false);
    expect(engine.stats.coordinatedExecutions).toBe(1);
    expect(engine.heroes[0].path.length).toBeGreaterThan(0);
    expect(engine.heroes[1].path.length).toBeGreaterThan(0);
  });

  it('supports Eleazar Captain takedown, Sama snare & shofar sabotage, and Quick Save/Load', () => {
    const engine = new GameEngine(buildAllLevels(), new SoundEngine());
    engine.loadLevel(2, 'playing'); // Bethlehem: Abisai, Eleazar, Sama

    const eleazar = engine.heroes.find((h) => h.id === 'eleazar')!;
    const sama = engine.heroes.find((h) => h.id === 'sama')!;
    const captain = engine.enemies.find((e) => e.archetype === 'captain')!;
    const horn = engine.props.find((p) => p.type === 'alarm_horn')!;

    // Quick Save initial position
    engine.quickSave();
    expect(engine.getSnapshot().hasQuickSave).toBe(true);

    // Sama sabotages alarm shofar
    sama.x = horn.x - 0.5;
    sama.y = horn.y;
    engine.issueHeroSkill(sama, 'E', { x: horn.x, y: horn.y }, undefined, horn.id);
    expect(horn.sabotaged).toBe(true);

    // Eleazar silently binds Captain
    eleazar.x = captain.x - 0.5;
    eleazar.y = captain.y;
    engine.issueHeroSkill(eleazar, 'E', { x: captain.x, y: captain.y }, captain.id);
    expect(captain.state).toBe('bound');
    expect(engine.stats.guardsNeutralized).toBe(1);

    // Quick Load restores pre-action state!
    engine.quickLoad();
    const restoredCaptain = engine.enemies.find((e) => e.archetype === 'captain')!;
    const restoredHorn = engine.props.find((p) => p.type === 'alarm_horn')!;
    expect(restoredCaptain.state).toBe('patrol');
    expect(restoredHorn.sabotaged).toBe(false);
  });

  it('triggers victory upon completing objectives and extracting, and campaign_complete on Mission 5', () => {
    const engine = new GameEngine(buildAllLevels(), new SoundEngine());
    engine.loadLevel(4, 'playing'); // Final Mission 5: Hachilah

    // Complete both royal objectives (Spear & Jug)
    for (const prop of engine.props) {
      if (prop.type === 'objective') {
        engine.heroes[0].x = prop.x;
        engine.heroes[0].y = prop.y;
        engine.handleWorldClick({ x: prop.x, y: prop.y });
        engine.update(0.05);
      }
    }

    // Move all 4 heroes into extraction zone
    const ext = engine.props.find((p) => p.type === 'extraction')!;
    for (const h of engine.heroes) {
      h.x = ext.x;
      h.y = ext.y;
    }
    engine.update(0.05);
    expect(engine.phase).toBe('campaign_complete');
    expect(engine.records[5]?.completed).toBe(true);
    expect(engine.records[5]?.bestGrade).toBe('S');
  });

  it('spawns footprints only when walking upright on sand/dirt and guards investigate spotted footprints', () => {
    const engine = new GameEngine(buildAllLevels(), new SoundEngine());
    engine.loadLevel(3, 'briefing'); // En-Gedi sand terrain
    engine.startMissionFromBriefing();
    expect(engine.activeDialogue).not.toBeNull();

    const davi = engine.heroes[0];
    // Crouched walk on sand -> zero footprints!
    davi.crouching = true;
    engine.issueMoveHero(davi, { x: davi.x + 2, y: davi.y }, false);
    for (let i = 0; i < 15; i++) engine.update(0.05);
    expect(engine.footprints.length).toBe(0);

    // Upright walk on sand -> creates footprints!
    davi.crouching = false;
    engine.issueMoveHero(davi, { x: davi.x + 2, y: davi.y }, false);
    for (let i = 0; i < 15; i++) engine.update(0.05);
    expect(engine.footprints.length).toBeGreaterThan(0);

    // Place a fresh footprint right in front of a patrolling guard -> guard investigates!
    const guard = engine.enemies[0];
    guard.state = 'patrol';
    guard.facing = 0;
    engine.footprints.push({
      id: 'fp_test',
      x: guard.x + 1.8,
      y: guard.y,
      facing: 0,
      age: 0.2,
      maxAge: 9.0,
      heroId: 'davi',
    });
    engine.update(0.05);
    expect(guard.state).toBe('investigating');
  });
});

