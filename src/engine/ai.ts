import type {
  Enemy,
  Hero,
  NoiseRipple,
  Prop,
  TimeOfDay,
  Vec2,
} from '../types';
import {
  clamp,
  dist,
  findPath,
  hasLineOfSight,
  lerpAngle,
  normalizeAngle,
  type WorldCollisionContext,
} from './iso';

export interface EnemyPerceptionResult {
  canSee: boolean;
  instantDetect: boolean;
  detectionRate: number; // suspicion per second
}

export function isPointIlluminated(
  pos: Vec2,
  props: Prop[],
  timeOfDay: TimeOfDay
): boolean {
  if (timeOfDay === 'day' || timeOfDay === 'dawn') return true;
  if (timeOfDay === 'dusk') {
    for (const p of props) {
      if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
        const r = p.radius ?? (p.type === 'campfire' ? 4.8 : 3.8);
        if (dist(pos, p) <= r) return true;
      }
    }
    return false;
  }
  // night or midnight
  for (const p of props) {
    if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false) {
      const r = p.radius ?? (p.type === 'campfire' ? 4.6 : 3.6);
      if (dist(pos, p) <= r) return true;
    }
  }
  return false;
}

export function getEffectiveVisionRange(
  enemy: Enemy,
  props: Prop[],
  timeOfDay: TimeOfDay
): number {
  let range = enemy.visionRange;
  if (timeOfDay === 'night' || timeOfDay === 'midnight') {
    // At night, guards see further if near a lit brazier/campfire, shorter in darkness
    const nearFire = isPointIlluminated(enemy, props, timeOfDay);
    range *= nearFire ? 1.0 : 0.78;
  }
  if (enemy.state === 'alert' || enemy.state === 'alarm_run') {
    range *= 1.15;
  }
  return range;
}

export function checkEnemyVisionOfHero(
  ctx: WorldCollisionContext,
  enemy: Enemy,
  hero: Hero,
  props: Prop[],
  timeOfDay: TimeOfDay
): EnemyPerceptionResult {
  if (!hero.alive) return { canSee: false, instantDetect: false, detectionRate: 0 };
  if (enemy.state === 'stunned' || enemy.state === 'bound' || enemy.state === 'hidden') {
    return { canSee: false, instantDetect: false, detectionRate: 0 };
  }

  const d = dist(enemy, hero);
  const maxRange = getEffectiveVisionRange(enemy, props, timeOfDay);
  if (d > maxRange) return { canSee: false, instantDetect: false, detectionRate: 0 };

  // Close-range sixth sense if hero brushes directly against guard (except crouched in bush)
  if (d < 0.95 && !hero.inBush) {
    return { canSee: true, instantDetect: true, detectionRate: 5.0 };
  }

  const angleToHero = Math.atan2(hero.y - enemy.y, hero.x - enemy.x);
  const angleDiff = Math.abs(normalizeAngle(angleToHero - enemy.facing));
  if (angleDiff > enemy.visionAngle) {
    return { canSee: false, instantDetect: false, detectionRate: 0 };
  }

  // If hero is crouched inside a bush, only scouts or extremely close (< 1.45) guards spot them
  if (hero.inBush && hero.crouching) {
    const bushRevealDist = enemy.archetype === 'scout' ? 2.1 : 1.35;
    if (d > bushRevealDist) {
      return { canSee: false, instantDetect: false, detectionRate: 0 };
    }
  }

  // Desperados two-zone rule:
  // Solid inner zone = 56% of range (scouts have 70%). Detects crouched heroes unless behind low_wall.
  // Striped outer zone = 56%..100% of range. Safe if crouching (unless standing/running or under bright light + carrying body).
  const innerFraction = enemy.archetype === 'scout' ? 0.68 : 0.56;
  const innerRange = maxRange * innerFraction;

  // Check LOS: crouched heroes get cover from low_wall / wagons / wells!
  const checkLowCover = hero.crouching;
  if (!hasLineOfSight(ctx, enemy, hero, checkLowCover)) {
    return { canSee: false, instantDetect: false, detectionRate: 0 };
  }

  const heroIlluminated = isPointIlluminated(hero, props, timeOfDay);
  const inOuterZone = d > innerRange;

  // Crouched in striped outer zone -> hidden! (Unless carrying a body in bright light)
  if (inOuterZone && hero.crouching && !(hero.carryingEnemyId && heroIlluminated)) {
    return { canSee: false, instantDetect: false, detectionRate: 0 };
  }

  // Calculate detection speed
  let rate = 1.45;
  if (d < innerRange * 0.55) rate = 3.2;
  else if (inOuterZone) rate = 0.85;
  if (enemy.archetype === 'captain') rate *= 1.3;
  if (hero.running) rate *= 1.4;
  if (hero.carryingEnemyId) rate *= 1.35;
  if (!heroIlluminated && (timeOfDay === 'night' || timeOfDay === 'midnight')) {
    rate *= 0.72;
  }

  return {
    canSee: true,
    instantDetect: d < 1.8 && !hero.crouching,
    detectionRate: rate,
  };
}

export interface AICallbacks {
  onAlarmTriggered: (enemy: Enemy, hornPos: Vec2) => void;
  onHeroDamaged: (hero: Hero, amount: number, attacker: Enemy) => void;
  onNoise: (noise: Omit<NoiseRipple, 'id' | 'age'>) => void;
  onBanner: (text: string, tone: 'info' | 'warn' | 'success' | 'scripture') => void;
  onSound: (name: string) => void;
  onSpotted: (enemy: Enemy, hero: Hero) => void;
  onSnareTriggered: (enemy: Enemy, snare: Prop) => void;
}

export function createEnemyFromDef(
  def: {
    id: string;
    name: string;
    archetype: Enemy['archetype'];
    faction: Enemy['faction'];
    x: number;
    y: number;
    facing: number;
    waypoints: Enemy['waypoints'];
  }
): Enemy {
  const stats = {
    guard: { hp: 60, range: 6.2, halfAngle: 0.56, speed: 1.75 },
    lookout: { hp: 55, range: 7.8, halfAngle: 0.46, speed: 1.45 },
    captain: { hp: 110, range: 6.9, halfAngle: 0.62, speed: 1.95 },
    scout: { hp: 65, range: 6.0, halfAngle: 0.65, speed: 2.2 },
  }[def.archetype];

  return {
    id: def.id,
    name: def.name,
    archetype: def.archetype,
    faction: def.faction,
    x: def.x,
    y: def.y,
    spawnX: def.x,
    spawnY: def.y,
    facing: def.facing,
    targetFacing: def.facing,
    hp: stats.hp,
    maxHp: stats.hp,
    state: 'patrol',
    suspicion: 0,
    visionRange: stats.range,
    visionAngle: stats.halfAngle,
    speed: stats.speed,
    waypoints: def.waypoints.length > 0 ? def.waypoints : [{ x: def.x, y: def.y, wait: 3, lookAngle: def.facing }],
    waypointIndex: 0,
    waitTimer: 0.6,
    path: [],
    investigateTarget: null,
    investigateTimer: 0,
    investigatePropId: null,
    alertTargetHeroId: null,
    attackCooldown: 0,
    stunTimer: 0,
    animTime: Math.random() * 6,
    pinnedCone: false,
    distractedByHarp: false,
    carriedByHeroId: null,
    alarmSounded: false,
  };
}

export function notifyEnemiesOfNoise(
  ctx: WorldCollisionContext,
  enemies: Enemy[],
  origin: Vec2,
  radius: number,
  source: NoiseRipple['source']
): void {
  for (const enemy of enemies) {
    if (enemy.state === 'stunned' || enemy.state === 'bound' || enemy.state === 'hidden') continue;
    const d = dist(enemy, origin);
    if (d > radius) continue;

    // Captains ignore simple pebble throws unless very close
    if (source === 'stone' && enemy.archetype === 'captain' && d > 2.6) {
      enemy.targetFacing = Math.atan2(origin.y - enemy.y, origin.x - enemy.x);
      continue;
    }

    if (source === 'alarm') {
      enemy.state = 'investigating';
      enemy.suspicion = Math.max(enemy.suspicion, 0.85);
      enemy.investigateTarget = { x: origin.x, y: origin.y };
      enemy.investigateTimer = 7.0;
      enemy.path = findPath(ctx, enemy, origin);
      continue;
    }

    if (enemy.state === 'alert' || enemy.state === 'alarm_run') continue;

    if (source === 'harp' || source === 'whistle' || source === 'stone' || source === 'trap') {
      enemy.state = 'investigating';
      enemy.suspicion = Math.max(enemy.suspicion, source === 'trap' ? 0.8 : 0.45);
      enemy.distractedByHarp = source === 'harp';
      enemy.investigateTarget = { x: origin.x, y: origin.y };
      enemy.investigateTimer = source === 'harp' ? 5.5 : 4.2;
      enemy.targetFacing = Math.atan2(origin.y - enemy.y, origin.x - enemy.x);
      enemy.path = findPath(ctx, enemy, origin);
    } else if (source === 'hero' || source === 'combat') {
      enemy.state = 'investigating';
      enemy.suspicion = Math.max(enemy.suspicion, source === 'combat' ? 0.9 : 0.55);
      enemy.investigateTarget = { x: origin.x, y: origin.y };
      enemy.investigateTimer = 5.0;
      enemy.targetFacing = Math.atan2(origin.y - enemy.y, origin.x - enemy.x);
      enemy.path = findPath(ctx, enemy, origin);
    }
  }
}

export function updateEnemiesAI(
  ctx: WorldCollisionContext,
  enemies: Enemy[],
  heroes: Hero[],
  props: Prop[],
  timeOfDay: TimeOfDay,
  dt: number,
  cb: AICallbacks,
  footprints: Array<{ x: number; y: number; age: number }> = []
): void {
  for (const enemy of enemies) {
    if (enemy.state === 'hidden') continue;
    if (enemy.carriedByHeroId) continue;

    if (enemy.attackCooldown > 0) {
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    }

    // Stunned state recovery
    if (enemy.state === 'stunned') {
      enemy.stunTimer -= dt;
      if (enemy.stunTimer <= 0) {
        enemy.state = 'investigating';
        enemy.suspicion = 0.7;
        enemy.investigateTarget = { x: enemy.x, y: enemy.y };
        enemy.investigateTimer = 4.0;
      }
      continue;
    }

    if (enemy.state === 'bound') continue;

    // Check snare traps placed by Sama!
    for (const prop of props) {
      if (prop.type === 'snare' && !prop.triggered && dist(enemy, prop) < 0.75) {
        prop.triggered = true;
        enemy.state = 'bound';
        enemy.path = [];
        enemy.suspicion = 0;
        cb.onSnareTriggered(enemy, prop);
        break;
      }
    }
    if ((enemy.state as string) === 'bound') continue;

    // 1) Vision check against all alive heroes
    let spottedHero: Hero | null = null;
    let maxRate = 0;
    let instant = false;
    for (const hero of heroes) {
      const res = checkEnemyVisionOfHero(ctx, enemy, hero, props, timeOfDay);
      if (res.canSee) {
        if (res.detectionRate > maxRate) {
          maxRate = res.detectionRate;
          spottedHero = hero;
          instant = res.instantDetect;
        }
      }
    }

    if (spottedHero) {
      enemy.targetFacing = Math.atan2(spottedHero.y - enemy.y, spottedHero.x - enemy.x);
      enemy.suspicion = clamp(enemy.suspicion + (instant ? 1.0 : maxRate * dt), 0, 1);

      if (enemy.suspicion >= 1.0) {
        if (enemy.state !== 'alert' && enemy.state !== 'alarm_run') {
          cb.onSpotted(enemy, spottedHero);
          // Check if an unsabotaged alarm horn is nearby so the guard runs to blow the shofar!
          const horn = findNearestUsableAlarmHorn(enemy, props);
          if (horn && !enemy.alarmSounded && dist(enemy, horn) < 10) {
            enemy.state = 'alarm_run';
            enemy.investigatePropId = horn.id;
            enemy.alertTargetHeroId = spottedHero.id;
            enemy.path = findPath(ctx, enemy, horn);
            cb.onBanner(`${enemy.name} corre para soar o shofar de alarme!`, 'warn');
          } else {
            enemy.state = 'alert';
            enemy.alertTargetHeroId = spottedHero.id;
            enemy.path = findPath(ctx, enemy, spottedHero);
          }
          cb.onNoise({
            x: enemy.x,
            y: enemy.y,
            radius: 0.3,
            maxRadius: 5.5,
            duration: 0.9,
            color: '#ef4444',
            source: 'combat',
          });
        } else {
          enemy.alertTargetHeroId = spottedHero.id;
        }
      } else if (enemy.suspicion >= 0.25 && enemy.state === 'patrol') {
        enemy.state = 'suspicious';
        enemy.investigateTarget = { x: spottedHero.x, y: spottedHero.y };
      }
    } else {
      // Decay suspicion if not seeing hero
      if (enemy.state === 'suspicious') {
        enemy.suspicion = Math.max(0, enemy.suspicion - dt * 0.45);
        if (enemy.suspicion <= 0.05) {
          enemy.state = 'patrol';
        }
      } else if (enemy.state === 'patrol' || enemy.state === 'returning') {
        enemy.suspicion = Math.max(0, enemy.suspicion - dt * 0.35);
      }

      // 2) Check for fallen comrades (bound/stunned bodies left unhidden!) or extinguished braziers
      if (enemy.state === 'patrol' || enemy.state === 'returning') {
        const visionRange = getEffectiveVisionRange(enemy, props, timeOfDay);
        for (const other of enemies) {
          if (other.id === enemy.id) continue;
          if ((other.state === 'bound' || other.state === 'stunned') && !other.carriedByHeroId) {
            const d = dist(enemy, other);
            if (d < visionRange * 0.85) {
              const ang = Math.atan2(other.y - enemy.y, other.x - enemy.x);
              if (
                Math.abs(normalizeAngle(ang - enemy.facing)) <= enemy.visionAngle &&
                hasLineOfSight(ctx, enemy, other, false)
              ) {
                enemy.state = 'investigating';
                enemy.suspicion = 0.85;
                enemy.investigateTarget = { x: other.x, y: other.y };
                enemy.investigateTimer = 6.0;
                enemy.path = findPath(ctx, enemy, other);
                cb.onBanner(`${enemy.name} avistou um sentinela caído!`, 'warn');
                cb.onSound('suspicious');
                break;
              }
            }
          }
        }

        // Check extinguished braziers at night
        if (enemy.state === 'patrol' && (timeOfDay === 'night' || timeOfDay === 'midnight')) {
          for (const prop of props) {
            if (prop.type === 'brazier' && prop.lit === false) {
              const d = dist(enemy, prop);
              if (d < 4.5 && hasLineOfSight(ctx, enemy, prop, false)) {
                enemy.state = 'investigating';
                enemy.suspicion = 0.4;
                enemy.investigatePropId = prop.id;
                enemy.investigateTarget = { x: prop.x, y: prop.y };
                enemy.investigateTimer = 3.5;
                enemy.path = findPath(ctx, enemy, prop);
                break;
              }
            }
          }
        }

        // Check fresh hero footprints left in sand/dirt (Desperados classic stealth mechanic!)
        if (enemy.state === 'patrol' && footprints.length > 0) {
          for (const fp of footprints) {
            if (fp.age > 5.0) continue;
            const d = dist(enemy, fp);
            if (d < 3.6) {
              const ang = Math.atan2(fp.y - enemy.y, fp.x - enemy.x);
              if (
                Math.abs(normalizeAngle(ang - enemy.facing)) <= enemy.visionAngle &&
                hasLineOfSight(ctx, enemy, fp, false)
              ) {
                enemy.state = 'investigating';
                enemy.suspicion = 0.42;
                enemy.investigateTarget = { x: fp.x, y: fp.y };
                enemy.investigateTimer = 3.2;
                enemy.targetFacing = ang;
                enemy.path = findPath(ctx, enemy, fp);
                cb.onBanner(`${enemy.name} notou pegadas na areia! (Agache com C para não deixar rastro)`, 'warn');
                cb.onSound('suspicious');
                break;
              }
            }
          }
        }
      }
    }

    // 3) State behavior execution
    const turnSpeed = enemy.state === 'alert' ? 9.5 : 4.6;

    if (enemy.state === 'alarm_run') {
      const horn = props.find((p) => p.id === enemy.investigatePropId);
      if (!horn || horn.sabotaged) {
        if (horn?.sabotaged) {
          cb.onBanner(`O shofar foi sabotado! ${enemy.name} não conseguiu soar o alarme!`, 'success');
        }
        enemy.state = 'alert';
        enemy.investigatePropId = null;
      } else {
        const arrived = moveEnemyAlongPath(enemy, enemy.speed * 1.45, dt, turnSpeed);
        if (arrived || dist(enemy, horn) < 1.25) {
          enemy.alarmSounded = true;
          enemy.state = 'alert';
          enemy.investigatePropId = null;
          cb.onAlarmTriggered(enemy, { x: horn.x, y: horn.y });
          notifyEnemiesOfNoise(ctx, enemies, horn, 14, 'alarm');
        }
      }
    } else if (enemy.state === 'alert') {
      const target = heroes.find((h) => h.id === enemy.alertTargetHeroId && h.alive);
      if (!target) {
        enemy.state = 'returning';
        enemy.path = findPath(ctx, enemy, { x: enemy.spawnX, y: enemy.spawnY });
      } else {
        const d = dist(enemy, target);
        const attackRange = enemy.archetype === 'lookout' ? 5.2 : 1.5;
        if (d <= attackRange && hasLineOfSight(ctx, enemy, target, false)) {
          enemy.path = [];
          enemy.targetFacing = Math.atan2(target.y - enemy.y, target.x - enemy.x);
          enemy.facing = lerpAngle(enemy.facing, enemy.targetFacing, dt * turnSpeed);
          if (enemy.attackCooldown <= 0) {
            const dmg = enemy.archetype === 'captain' ? 36 : enemy.archetype === 'lookout' ? 24 : 26;
            cb.onHeroDamaged(target, dmg, enemy);
            enemy.attackCooldown = enemy.archetype === 'lookout' ? 1.55 : 1.15;
          }
        } else {
          // Re-path toward hero if seen or pursue last known
          if (spottedHero && spottedHero.id === target.id) {
            if (enemy.path.length === 0 || dist(enemy.path[enemy.path.length - 1], target) > 1.2) {
              enemy.path = findPath(ctx, enemy, target);
            }
          }
          const done = moveEnemyAlongPath(enemy, enemy.speed * 1.38, dt, turnSpeed);
          if (done && !spottedHero) {
            enemy.state = 'investigating';
            enemy.investigateTarget = { x: enemy.x, y: enemy.y };
            enemy.investigateTimer = 4.5;
          }
        }
      }
    } else if (enemy.state === 'suspicious') {
      enemy.facing = lerpAngle(enemy.facing, enemy.targetFacing, dt * turnSpeed);
      if (enemy.suspicion > 0.6 && enemy.investigateTarget) {
        enemy.state = 'investigating';
        enemy.investigateTimer = 4.5;
        enemy.path = findPath(ctx, enemy, enemy.investigateTarget);
      }
    } else if (enemy.state === 'investigating') {
      if (enemy.path.length > 0) {
        moveEnemyAlongPath(enemy, enemy.speed * (enemy.distractedByHarp ? 0.88 : 1.1), dt, turnSpeed);
      } else {
        // Relight brazier if investigating one
        if (enemy.investigatePropId) {
          const prop = props.find((p) => p.id === enemy.investigatePropId);
          if (prop && prop.type === 'brazier' && prop.lit === false && dist(enemy, prop) < 1.8) {
            prop.lit = true;
            cb.onSound('torch_light');
            enemy.investigatePropId = null;
          }
        }
        // Look left and right suspiciously
        enemy.investigateTimer -= dt;
        const sweep = Math.sin(enemy.investigateTimer * 2.3) * 0.9;
        enemy.facing = lerpAngle(enemy.facing, enemy.targetFacing + sweep, dt * 3.0);
        if (enemy.investigateTimer <= 0) {
          enemy.distractedByHarp = false;
          enemy.investigateTarget = null;
          enemy.investigatePropId = null;
          enemy.state = 'returning';
          const wp = enemy.waypoints[enemy.waypointIndex] ?? { x: enemy.spawnX, y: enemy.spawnY };
          enemy.path = findPath(ctx, enemy, wp);
        }
      }
    } else if (enemy.state === 'returning') {
      const arrived = moveEnemyAlongPath(enemy, enemy.speed, dt, turnSpeed);
      if (arrived) {
        enemy.state = 'patrol';
        enemy.suspicion = 0;
        enemy.waitTimer = 0.8;
      }
    } else if (enemy.state === 'patrol') {
      const wp = enemy.waypoints[enemy.waypointIndex];
      if (wp) {
        if (dist(enemy, wp) < 0.25) {
          if (wp.lookAngle !== undefined) {
            enemy.targetFacing = wp.lookAngle;
          }
          enemy.facing = lerpAngle(enemy.facing, enemy.targetFacing, dt * 3.4);
          enemy.waitTimer -= dt;
          if (enemy.waitTimer <= 0) {
            if (enemy.waypoints.length > 1) {
              enemy.waypointIndex = (enemy.waypointIndex + 1) % enemy.waypoints.length;
              const nextWp = enemy.waypoints[enemy.waypointIndex];
              enemy.path = findPath(ctx, enemy, nextWp);
              enemy.waitTimer = nextWp.wait ?? 1.6;
            } else {
              // Stationary guard periodically scans slightly
              enemy.waitTimer = 2.6;
              const baseAngle = wp.lookAngle ?? enemy.facing;
              const offset = enemy.animTime % 5.2 > 2.6 ? 0.55 : -0.55;
              enemy.targetFacing = normalizeAngle(baseAngle + offset);
            }
          }
        } else {
          if (enemy.path.length === 0) {
            enemy.path = findPath(ctx, enemy, wp);
          }
          const arrived = moveEnemyAlongPath(enemy, enemy.speed, dt, turnSpeed);
          if (arrived) {
            enemy.waitTimer = wp.wait ?? 1.6;
          }
        }
      }
    }
  }
}

function findNearestUsableAlarmHorn(enemy: Enemy, props: Prop[]): Prop | null {
  let best: Prop | null = null;
  let bestD = Infinity;
  for (const p of props) {
    if (p.type === 'alarm_horn' && !p.sabotaged) {
      const d = dist(enemy, p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}

function moveEnemyAlongPath(
  enemy: Enemy,
  speed: number,
  dt: number,
  turnSpeed: number
): boolean {
  if (enemy.path.length === 0) return true;
  const next = enemy.path[0];
  const dx = next.x - enemy.x;
  const dy = next.y - enemy.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.12) {
    enemy.path.shift();
    return enemy.path.length === 0;
  }
  const step = Math.min(d, speed * dt);
  enemy.x += (dx / d) * step;
  enemy.y += (dy / d) * step;
  enemy.targetFacing = Math.atan2(dy, dx);
  enemy.facing = lerpAngle(enemy.facing, enemy.targetFacing, dt * turnSpeed);
  enemy.animTime += dt * speed * 2.2;
  return false;
}
