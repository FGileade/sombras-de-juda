export type Vec2 = { x: number; y: number };

export type TileType =
  | 'sand'
  | 'cobble'
  | 'grass'
  | 'stone_floor'
  | 'dirt'
  | 'water'
  | 'shallow'
  | 'cliff'
  | 'wall'
  | 'low_wall'
  | 'carpet'
  | 'cave_floor';

export type TimeOfDay = 'night' | 'dawn' | 'dusk' | 'day' | 'midnight';

export type PropType =
  | 'bush'
  | 'brazier'
  | 'campfire'
  | 'house'
  | 'tent'
  | 'watchtower'
  | 'tree_olive'
  | 'tree_palm'
  | 'tree_cypress'
  | 'amphora_rack'
  | 'gate'
  | 'lever'
  | 'alarm_horn'
  | 'well'
  | 'wagon'
  | 'rock'
  | 'objective'
  | 'snare'
  | 'extraction'
  | 'saul_sleeping';

export interface Prop {
  id: string;
  type: PropType;
  x: number;
  y: number;
  w?: number; // footprint in tiles (default 1)
  h?: number; // footprint in tiles (default 1)
  height?: number; // visual height factor
  color?: string;
  label?: string;
  lit?: boolean; // for brazier / campfire
  open?: boolean; // for gate
  linkId?: string; // links lever -> gate
  triggered?: boolean; // for amphora_rack, snare, objective
  sabotaged?: boolean; // for alarm_horn
  hiddenBodies?: number; // for bush / well
  objectiveId?: string;
  radius?: number; // for extraction / objective / light
}

export type HeroId = 'davi' | 'abisai' | 'eleazar' | 'sama';

export type SkillSlot = 'Q' | 'W' | 'E';

export interface SkillDef {
  slot: SkillSlot;
  name: string;
  shortDesc: string;
  cooldown: number;
  range: number;
  targetType: 'ground' | 'enemy' | 'self' | 'prop_or_enemy';
  icon: string;
  color: string;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  title: string;
  portrait: string;
  accentColor: string;
  cloakColor: string;
  tunicColor: string;
  maxHp: number;
  walkSpeed: number;
  runSpeed: number;
  crouchSpeed: number;
  skills: Record<SkillSlot, SkillDef>;
}

export type HeroActionType =
  | 'idle'
  | 'move'
  | 'skill'
  | 'interact'
  | 'carry_pickup'
  | 'carry_drop';

export interface QueuedAction {
  heroId: HeroId;
  type: 'move' | 'skill' | 'interact';
  targetPos: Vec2;
  skillSlot?: SkillSlot;
  targetEnemyId?: string;
  targetPropId?: string;
  crouching: boolean;
}

export interface Hero {
  id: HeroId;
  name: string;
  x: number;
  y: number;
  facing: number; // radians in world space
  hp: number;
  maxHp: number;
  alive: boolean;
  selected: boolean;
  crouching: boolean;
  running: boolean;
  inBush: boolean;
  inShadow: boolean;
  carryingEnemyId: string | null;
  path: Vec2[];
  animTime: number;
  actionTimer: number;
  actionType: HeroActionType;
  cooldowns: Record<SkillSlot, number>;
  pendingSkill: {
    slot: SkillSlot;
    targetPos: Vec2;
    targetEnemyId?: string;
    targetPropId?: string;
  } | null;
  pendingInteractPropId: string | null;
  pendingCarryEnemyId: string | null;
  shieldTimer: number; // Eleazar's Bronze Wall
  eagleEyeTimer: number; // Sama's Scout Vision
  plannedAction: QueuedAction | null;
}

export type EnemyArchetype = 'guard' | 'lookout' | 'captain' | 'scout';

export type EnemyState =
  | 'patrol'
  | 'suspicious'
  | 'investigating'
  | 'alert'
  | 'alarm_run'
  | 'returning'
  | 'stunned'
  | 'bound'
  | 'hidden';

export interface PatrolWaypoint {
  x: number;
  y: number;
  wait?: number;
  lookAngle?: number;
}

export interface Enemy {
  id: string;
  name: string;
  archetype: EnemyArchetype;
  faction: 'saul' | 'philistine' | 'doeg';
  x: number;
  y: number;
  spawnX: number;
  spawnY: number;
  facing: number;
  targetFacing: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  suspicion: number; // 0 to 1
  visionRange: number;
  visionAngle: number; // half-angle in radians
  speed: number;
  waypoints: PatrolWaypoint[];
  waypointIndex: number;
  waitTimer: number;
  path: Vec2[];
  investigateTarget: Vec2 | null;
  investigateTimer: number;
  investigatePropId: string | null;
  alertTargetHeroId: string | null;
  attackCooldown: number;
  stunTimer: number;
  animTime: number;
  pinnedCone: boolean;
  distractedByHarp: boolean;
  carriedByHeroId: string | null;
  alarmSounded: boolean;
}

export interface NoiseRipple {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
  source: 'hero' | 'stone' | 'harp' | 'whistle' | 'trap' | 'alarm' | 'combat';
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  age: number;
  life: number;
  kind: 'dust' | 'ember' | 'spark' | 'leaf' | 'note' | 'splash' | 'blood_nonlethal' | 'text';
  text?: string;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  kind: 'stone' | 'spear' | 'arrow';
  ownerId: string;
  targetEnemyId?: string;
  targetPropId?: string;
  targetHeroId?: string;
}

export interface MissionObjective {
  id: string;
  description: string;
  completed: boolean;
  optional?: boolean;
  type: 'interact' | 'extract' | 'no_alarm' | 'non_lethal';
  targetPropId?: string;
}

export interface LevelDefinition {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  scriptureRef: string;
  scriptureQuote: string;
  briefing: string;
  tacticalTip: string;
  timeOfDay: TimeOfDay;
  width: number;
  height: number;
  tiles: TileType[][];
  props: Prop[];
  heroes: Array<{ id: HeroId; x: number; y: number; facing?: number }>;
  enemies: Array<{
    id: string;
    name: string;
    archetype: EnemyArchetype;
    faction: 'saul' | 'philistine' | 'doeg';
    x: number;
    y: number;
    facing: number;
    waypoints: PatrolWaypoint[];
  }>;
  objectives: MissionObjective[];
  cameraStart: Vec2;
  nonLethalDoctrine: boolean; // True in Saul missions (1, 4, 5)
}

export interface LevelStats {
  elapsedTime: number;
  alarmsTriggered: number;
  guardsNeutralized: number;
  bodiesHidden: number;
  coordinatedExecutions: number;
  timesSpotted: number;
}

export type GamePhase =
  | 'title'
  | 'briefing'
  | 'playing'
  | 'victory'
  | 'defeat'
  | 'campaign_complete';

export interface Footprint {
  id: string;
  x: number;
  y: number;
  facing: number;
  age: number;
  maxAge: number;
  heroId: HeroId;
}

export interface SpeechBark {
  id: string;
  speakerId: string;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

export interface DialogueEntry {
  heroId: HeroId;
  speaker: string;
  text: string;
  timer: number;
}

export interface MissionRecord {
  completed: boolean;
  bestGrade: string;
  bestTime: number;
  zeroAlarms: boolean;
}

export interface GameStateSnapshot {
  phase: GamePhase;
  levelIndex: number;
  levelTitle: string;
  levelSubtitle: string;
  scriptureRef: string;
  scriptureQuote: string;
  briefing: string;
  tacticalTip: string;
  tacticalMode: boolean;
  paused: boolean;
  alarmLevel: number; // 0 = calm, 1 = suspicious, 2 = active alarm
  alarmTimer: number;
  activeSkillSlot: SkillSlot | null;
  selectedHeroIds: HeroId[];
  primaryHeroId: HeroId | null;
  heroes: Hero[];
  enemies: Enemy[];
  objectives: MissionObjective[];
  plannedCount: number;
  stats: LevelStats;
  unlockedLevels: number;
  defeatReason: string;
  messageBanner: { text: string; tone: 'info' | 'warn' | 'success' | 'scripture'; timer: number } | null;
  activeDialogue: DialogueEntry | null;
  contextHint: string | null;
  muted: boolean;
  musicMuted: boolean;
  showAllCones: boolean;
  hasQuickSave: boolean;
  records: Record<number, MissionRecord>;
}
