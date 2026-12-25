import {
  createEnemyFromDef,
  isPointIlluminated,
  notifyEnemiesOfNoise,
  updateEnemiesAI,
} from '../engine/ai';
import { SoundEngine } from '../engine/audio';
import { HERO_DEFS } from '../engine/heroes';
import {
  clamp,
  dist,
  findPath,
  isWalkablePoint,
  lerpAngle,
  pointInPropFootprint,
  type WorldCollisionContext,
} from '../engine/iso';
import type { CameraState, RenderContextData } from '../engine/renderer';
import type {
  DialogueEntry,
  Enemy,
  Footprint,
  GamePhase,
  GameStateSnapshot,
  Hero,
  HeroId,
  LevelDefinition,
  LevelStats,
  MissionObjective,
  MissionRecord,
  NoiseRipple,
  Particle,
  Projectile,
  Prop,
  SkillSlot,
  SpeechBark,
  Vec2,
} from '../types';

const RECORDS_STORAGE_KEY = 'sombras_de_juda_records_v1';

const HERO_BARKS: Record<HeroId, { select: string[]; skill: string[]; objective: string }> = {
  davi: {
    select: ['Pelas sombras, em silêncio.', 'O Senhor guia os nossos passos.', 'Aguardo o sinal.'],
    skill: ['Com precisão!', 'Que a melodia acalme a vigília.', 'Sem derramar sangue!'],
    objective: 'Conseguimos! Agora, sigamos em paz.',
  },
  abisai: {
    select: ['Rápido como a noite.', 'Ninguém me verá chegar.', 'Pronto para agir.'],
    skill: ['Das sombras!', 'Silencioso e certeiro.', 'Guarda fora de combate.'],
    objective: 'Alvo cumprido. Caminho livre!',
  },
  eleazar: {
    select: ['Deixe o capitão comigo.', 'Firme como bronze.', 'Cobrindo a retaguarda.'],
    skill: ['Venha até aqui, guarda...', 'Muralha de Judá!', 'Capitão neutralizado!'],
    objective: 'A posição é nossa!',
  },
  sama: {
    select: ['Conheço cada trilha.', 'Olhos abertos no campo.', 'Armadilhas prontas.'],
    skill: ['Laço preparado na rota.', 'Estou vendo todos eles!', 'Alarme inutilizado.'],
    objective: 'Rota garantida para a retirada!',
  },
};

const MISSION_OPENING_DIALOGUE: Record<number, { heroId: HeroId; text: string }> = {
  1: {
    heroId: 'davi',
    text: 'Mical preparou o disfarce na janela. Passemos pelas vielas de Gibeá sem ferir os filhos de Israel.',
  },
  2: {
    heroId: 'eleazar',
    text: 'Doegue vigia o santuário de Nobe. Deixe os capitães blindados comigo, Davi.',
  },
  3: {
    heroId: 'sama',
    text: 'Os filisteus guardam a Cisterna de Belém com um shofar. Vou sabotar o alarme enquanto abrimos passagem.',
  },
  4: {
    heroId: 'davi',
    text: 'O rei entrou na caverna de En-Gedi. Não levantaremos a mão contra o ungido — apenas a ponta do seu manto.',
  },
  5: {
    heroId: 'abisai',
    text: 'Haquilá está cercada de fogueiras. Apaguemos os braseiros e coordenemos cada golpe em silêncio.',
  },
};

interface SavedCheckpoint {
  heroes: Hero[];
  enemies: Enemy[];
  props: Prop[];
  objectives: MissionObjective[];
  stats: LevelStats;
  alarmLevel: number;
  alarmTimer: number;
}

export class GameEngine {
  public levels: LevelDefinition[];
  public levelIndex = 0;
  public unlockedLevels = 1;
  public phase: GamePhase = 'title';

  public heroes: Hero[] = [];
  public enemies: Enemy[] = [];
  public props: Prop[] = [];
  public objectives: MissionObjective[] = [];
  public ripples: NoiseRipple[] = [];
  public particles: Particle[] = [];
  public projectiles: Projectile[] = [];
  public footprints: Footprint[] = [];
  public barks: SpeechBark[] = [];

  public camera: CameraState = { x: 0, y: 0, zoom: 1.0 };
  public time = 0;
  public tacticalMode = false;
  public paused = false;
  public showAllCones = true;
  public activeSkillSlot: SkillSlot | null = null;
  public alarmLevel = 0;
  public alarmTimer = 0;
  public defeatReason = '';

  public hoveredWorld: Vec2 | null = null;
  public hoveredEnemyId: string | null = null;
  public hoveredPropId: string | null = null;
  public selectionBox: { x1: number; y1: number; x2: number; y2: number } | null = null;

  public stats: LevelStats = this.freshStats();
  public messageBanner: GameStateSnapshot['messageBanner'] = null;
  public activeDialogue: DialogueEntry | null = null;
  public records: Record<number, MissionRecord> = {};

  private quickSaveData: SavedCheckpoint | null = null;
  private idSeq = 1;
  private stepNoiseAccum = 0;
  private footprintAccum = 0;
  public sound: SoundEngine;
  private onStateChange?: (snap: GameStateSnapshot) => void;

  constructor(levels: LevelDefinition[], sound?: SoundEngine, onStateChange?: (snap: GameStateSnapshot) => void) {
    this.levels = levels;
    this.sound = sound ?? new SoundEngine();
    this.onStateChange = onStateChange;
    this.records = this.loadRecords();
    this.loadLevel(0, 'title');
  }

  private loadRecords(): Record<number, MissionRecord> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<number, MissionRecord>) : {};
    } catch {
      return {};
    }
  }

  private saveRecord(levelId: number, grade: string): void {
    const rankOrder: Record<string, number> = { S: 4, A: 3, B: 2, C: 1 };
    const existing = this.records[levelId];
    const bestGrade =
      existing && (rankOrder[existing.bestGrade] ?? 0) > (rankOrder[grade] ?? 0)
        ? existing.bestGrade
        : grade;
    this.records[levelId] = {
      completed: true,
      bestGrade,
      bestTime: existing ? Math.min(existing.bestTime, this.stats.elapsedTime) : this.stats.elapsedTime,
      zeroAlarms: (existing?.zeroAlarms ?? false) || this.stats.alarmsTriggered === 0,
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(this.records));
      }
    } catch {
      // Ignore storage quota / private mode issues
    }
  }

  public addBark(hero: Hero, text: string): void {
    const def = HERO_DEFS[hero.id];
    // Replace any existing bark for this hero
    this.barks = this.barks.filter((b) => b.speakerId !== hero.id);
    this.barks.push({
      id: `bark_${this.idSeq++}`,
      speakerId: hero.id,
      x: hero.x,
      y: hero.y,
      text,
      color: def.accentColor,
      age: 0,
      life: 2.6,
    });
  }

  public showDialogue(heroId: HeroId, text: string, duration = 5.5): void {
    const def = HERO_DEFS[heroId];
    this.activeDialogue = {
      heroId,
      speaker: `${def.name} — ${def.title}`,
      text,
      timer: duration,
    };
  }

  private freshStats(): LevelStats {
    return {
      elapsedTime: 0,
      alarmsTriggered: 0,
      guardsNeutralized: 0,
      bodiesHidden: 0,
      coordinatedExecutions: 0,
      timesSpotted: 0,
    };
  }

  public get currentLevel(): LevelDefinition {
    return this.levels[this.levelIndex];
  }

  public getCollisionContext(): WorldCollisionContext {
    return {
      width: this.currentLevel.width,
      height: this.currentLevel.height,
      tiles: this.currentLevel.tiles,
      props: this.props,
    };
  }

  public loadLevel(index: number, targetPhase: GamePhase = 'briefing'): void {
    this.levelIndex = clamp(index, 0, this.levels.length - 1);
    const lvl = this.currentLevel;

    this.props = lvl.props.map((p) => ({ ...p }));
    this.objectives = lvl.objectives.map((o) => ({ ...o, completed: false }));
    this.heroes = lvl.heroes.map((h, idx) => {
      const def = HERO_DEFS[h.id];
      return {
        id: h.id,
        name: def.name,
        x: h.x,
        y: h.y,
        facing: h.facing ?? 0.7,
        hp: def.maxHp,
        maxHp: def.maxHp,
        alive: true,
        selected: idx === 0,
        crouching: true,
        running: false,
        inBush: false,
        inShadow: false,
        carryingEnemyId: null,
        path: [],
        animTime: 0,
        actionTimer: 0,
        actionType: 'idle',
        cooldowns: { Q: 0, W: 0, E: 0 },
        pendingSkill: null,
        pendingInteractPropId: null,
        pendingCarryEnemyId: null,
        shieldTimer: 0,
        eagleEyeTimer: 0,
        plannedAction: null,
      };
    });
    this.enemies = lvl.enemies.map((e) => createEnemyFromDef(e));
    this.ripples = [];
    this.particles = [];
    this.projectiles = [];
    this.footprints = [];
    this.barks = [];
    this.activeDialogue = null;
    this.tacticalMode = false;
    this.paused = false;
    this.activeSkillSlot = null;
    this.alarmLevel = 0;
    this.alarmTimer = 0;
    this.defeatReason = '';
    this.stats = this.freshStats();
    this.quickSaveData = null;
    this.phase = targetPhase;

    this.centerCameraOn(lvl.cameraStart.x, lvl.cameraStart.y);
    this.sound.setAlarmIntensity(0);
    this.showBanner(`Fase ${lvl.id}: ${lvl.title} — ${lvl.scriptureRef}`, 'scripture', 4.5);
    this.emitState();
  }

  public startMissionFromBriefing(): void {
    this.phase = 'playing';
    this.sound.startMusic();
    this.sound.playSfx('select');
    const opening = MISSION_OPENING_DIALOGUE[this.currentLevel.id];
    if (opening) {
      this.showDialogue(opening.heroId, opening.text, 6.5);
    }
    this.emitState();
  }

  public restartLevel(): void {
    this.loadLevel(this.levelIndex, 'playing');
    this.sound.playSfx('select');
  }

  public nextLevel(): void {
    if (this.levelIndex + 1 < this.levels.length) {
      this.loadLevel(this.levelIndex + 1, 'briefing');
    } else {
      this.phase = 'campaign_complete';
      this.emitState();
    }
  }

  public centerCameraOn(wx: number, wy: number): void {
    const sx = (wx - wy) * 42;
    const sy = (wx + wy) * 21;
    this.camera.x = sx;
    this.camera.y = sy;
  }

  public quickSave(): void {
    if (this.phase !== 'playing') return;
    this.quickSaveData = {
      heroes: structuredClone(this.heroes),
      enemies: structuredClone(this.enemies),
      props: structuredClone(this.props),
      objectives: structuredClone(this.objectives),
      stats: structuredClone(this.stats),
      alarmLevel: this.alarmLevel,
      alarmTimer: this.alarmTimer,
    };
    this.sound.playSfx('objective');
    this.showBanner('Salvamento rápido criado (F9 para restaurar).', 'info', 2.4);
    this.emitState();
  }

  public quickLoad(): void {
    if (!this.quickSaveData) {
      this.showBanner('Nenhum salvamento rápido disponível (use F5).', 'warn', 2.2);
      return;
    }
    this.heroes = structuredClone(this.quickSaveData.heroes);
    this.enemies = structuredClone(this.quickSaveData.enemies);
    this.props = structuredClone(this.quickSaveData.props);
    this.objectives = structuredClone(this.quickSaveData.objectives);
    this.stats = structuredClone(this.quickSaveData.stats);
    this.alarmLevel = this.quickSaveData.alarmLevel;
    this.alarmTimer = this.quickSaveData.alarmTimer;
    this.projectiles = [];
    this.ripples = [];
    this.tacticalMode = false;
    this.phase = 'playing';
    this.sound.playSfx('select');
    this.showBanner('Posição tática restaurada!', 'success', 2.2);
    this.emitState();
  }

  public showBanner(
    text: string,
    tone: 'info' | 'warn' | 'success' | 'scripture' = 'info',
    duration = 3.5
  ): void {
    this.messageBanner = { text, tone, timer: duration };
  }

  public getSelectedHeroes(): Hero[] {
    return this.heroes.filter((h) => h.alive && h.selected);
  }

  public getPrimaryHero(): Hero | null {
    const sel = this.getSelectedHeroes();
    return sel.length > 0 ? sel[0] : this.heroes.find((h) => h.alive) ?? null;
  }

  public selectHeroByIndex(idx: number, additive = false): void {
    const hero = this.heroes[idx];
    if (!hero || !hero.alive) return;
    if (!additive) {
      for (const h of this.heroes) h.selected = false;
    }
    hero.selected = true;
    this.activeSkillSlot = null;
    this.sound.playSfx('select');
    const lines = HERO_BARKS[hero.id].select;
    this.addBark(hero, lines[Math.floor(Math.random() * lines.length)]);
    this.emitState();
  }

  public selectHeroById(id: HeroId, additive = false): void {
    const idx = this.heroes.findIndex((h) => h.id === id);
    if (idx >= 0) this.selectHeroByIndex(idx, additive);
  }

  public selectAllHeroes(): void {
    for (const h of this.heroes) {
      h.selected = h.alive;
    }
    this.activeSkillSlot = null;
    this.sound.playSfx('select');
    this.emitState();
  }

  public toggleCrouchSelected(): void {
    const sel = this.getSelectedHeroes();
    if (sel.length === 0) return;
    const nextState = !sel[0].crouching;
    for (const h of sel) {
      h.crouching = nextState;
      if (nextState) h.running = false;
    }
    this.sound.playSfx('crouch');
    this.emitState();
  }

  public toggleTacticalMode(): void {
    if (this.phase !== 'playing') return;
    this.tacticalMode = !this.tacticalMode;
    this.sound.playSfx(this.tacticalMode ? 'tactical_on' : 'select');
    if (this.tacticalMode) {
      this.showBanner(
        'MODO TÁTICO ATIVO: Planeje ordens para cada herói e aperte ENTER para executar juntos!',
        'info',
        4.2
      );
    }
    this.emitState();
  }

  public clearPlannedActions(): void {
    for (const h of this.heroes) {
      h.plannedAction = null;
    }
    this.emitState();
  }

  public executePlannedActions(): void {
    const planners = this.heroes.filter((h) => h.alive && h.plannedAction !== null);
    if (planners.length === 0) {
      this.tacticalMode = false;
      this.emitState();
      return;
    }
    this.tacticalMode = false;
    this.stats.coordinatedExecutions++;
    this.sound.playSfx('tactical_go');
    this.showBanner(
      `Plano Coordenado executado (${planners.length} ${planners.length === 1 ? 'herói' : 'heróis'} em sincronia)!`,
      'success',
      2.8
    );

    for (const h of planners) {
      const plan = h.plannedAction!;
      h.plannedAction = null;
      h.crouching = plan.crouching;
      if (plan.type === 'move') {
        this.issueMoveHero(h, plan.targetPos, false);
      } else if (plan.type === 'interact' && plan.targetPropId) {
        const prop = this.props.find((p) => p.id === plan.targetPropId);
        if (prop) this.issueInteractProp(h, prop);
      } else if (plan.type === 'skill' && plan.skillSlot) {
        this.issueHeroSkill(h, plan.skillSlot, plan.targetPos, plan.targetEnemyId, plan.targetPropId);
      }
    }
    this.emitState();
  }

  public activateSkillSlot(slot: SkillSlot): void {
    if (this.phase !== 'playing') return;
    const hero = this.getPrimaryHero();
    if (!hero) return;
    const def = HERO_DEFS[hero.id].skills[slot];
    if (hero.cooldowns[slot] > 0) {
      this.showBanner(`${def.name} em recarga (${hero.cooldowns[slot].toFixed(1)}s).`, 'warn', 1.8);
      return;
    }

    // Self-targeted abilities fire immediately (or queue immediately in Tactical Mode!)
    if (def.targetType === 'self') {
      if (this.tacticalMode) {
        hero.plannedAction = {
          heroId: hero.id,
          type: 'skill',
          skillSlot: slot,
          targetPos: { x: hero.x, y: hero.y },
          crouching: hero.crouching,
        };
        this.sound.playSfx('select');
        this.showBanner(`Plano de ${hero.name}: ${def.name} agendado!`, 'info', 2.2);
      } else {
        this.issueHeroSkill(hero, slot, { x: hero.x, y: hero.y });
      }
      this.activeSkillSlot = null;
      this.emitState();
      return;
    }

    this.activeSkillSlot = this.activeSkillSlot === slot ? null : slot;
    this.sound.playSfx('select');
    this.emitState();
  }

  public toggleConePinAt(worldPos: Vec2): boolean {
    const enemy = this.findEnemyAt(worldPos, 0.9);
    if (enemy && enemy.state !== 'hidden' && enemy.state !== 'bound') {
      enemy.pinnedCone = !enemy.pinnedCone;
      this.sound.playSfx('select');
      this.emitState();
      return true;
    }
    return false;
  }

  public findHeroAt(worldPos: Vec2, radius = 0.72): Hero | null {
    let best: Hero | null = null;
    let bestD = radius;
    for (const h of this.heroes) {
      if (!h.alive) continue;
      const d = dist(h, worldPos);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  public findEnemyAt(worldPos: Vec2, radius = 0.78): Enemy | null {
    let best: Enemy | null = null;
    let bestD = radius;
    for (const e of this.enemies) {
      if (e.state === 'hidden' || e.carriedByHeroId) continue;
      const d = dist(e, worldPos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  public findInteractivePropAt(worldPos: Vec2, radius = 0.95): Prop | null {
    const interactiveTypes = new Set([
      'objective',
      'lever',
      'brazier',
      'alarm_horn',
      'amphora_rack',
      'bush',
      'well',
      'extraction',
    ]);
    let best: Prop | null = null;
    let bestD = radius;
    for (const p of this.props) {
      if (!interactiveTypes.has(p.type)) continue;
      if (p.type === 'objective' && p.triggered) continue;
      if (p.type === 'amphora_rack' && p.triggered) continue;
      const d = dist(p, worldPos);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  public handleWorldClick(worldPos: Vec2, isDoubleClick = false, shiftHeld = false): void {
    if (this.phase !== 'playing') return;

    // 1) If a skill is armed, apply or plan it!
    if (this.activeSkillSlot) {
      const hero = this.getPrimaryHero();
      if (!hero) return;
      const slot = this.activeSkillSlot;
      const enemy = this.findEnemyAt(worldPos, 0.95);
      const prop = this.findInteractivePropAt(worldPos, 1.0);
      const targetPos = enemy ? { x: enemy.x, y: enemy.y } : prop ? { x: prop.x, y: prop.y } : worldPos;

      if (this.tacticalMode) {
        hero.plannedAction = {
          heroId: hero.id,
          type: 'skill',
          skillSlot: slot,
          targetPos,
          targetEnemyId: enemy?.id,
          targetPropId: prop?.id,
          crouching: hero.crouching,
        };
        this.sound.playSfx('select');
        this.showBanner(`Plano de ${hero.name}: ${HERO_DEFS[hero.id].skills[slot].name} agendado!`, 'info', 2.0);
      } else {
        this.issueHeroSkill(hero, slot, targetPos, enemy?.id, prop?.id);
      }
      this.activeSkillSlot = null;
      this.emitState();
      return;
    }

    // 2) Clicking a friendly hero selects them (unless they are already the sole selected hero,
    //    so clicking an objective/prop right under the active hero still interacts cleanly)
    const clickedHero = this.findHeroAt(worldPos, 0.65);
    const currentSel = this.getSelectedHeroes();
    if (
      clickedHero &&
      (shiftHeld || !clickedHero.selected || currentSel.length > 1)
    ) {
      this.selectHeroById(clickedHero.id, shiftHeld);
      return;
    }

    const selected = this.getSelectedHeroes();
    if (selected.length === 0) return;
    const primary = selected[0];

    // 3) Clicking an enemy
    const clickedEnemy = this.findEnemyAt(worldPos, 0.85);
    if (clickedEnemy) {
      if (clickedEnemy.state === 'bound') {
        if (!this.tacticalMode) {
          this.issueCarryEnemy(primary, clickedEnemy);
        }
        return;
      }
      // Contextual silent takedown (E)!
      if (this.tacticalMode) {
        primary.plannedAction = {
          heroId: primary.id,
          type: 'skill',
          skillSlot: 'E',
          targetPos: { x: clickedEnemy.x, y: clickedEnemy.y },
          targetEnemyId: clickedEnemy.id,
          crouching: true,
        };
        this.sound.playSfx('select');
        this.showBanner(`Plano de ${primary.name}: Imobilizar ${clickedEnemy.name}!`, 'info', 2.0);
        this.emitState();
      } else {
        this.issueHeroSkill(primary, 'E', { x: clickedEnemy.x, y: clickedEnemy.y }, clickedEnemy.id);
      }
      return;
    }

    // 4) Clicking an interactive prop
    const clickedProp = this.findInteractivePropAt(worldPos, 0.95);
    if (clickedProp) {
      // If carrying a body and clicking a bush or well -> hide the body!
      if (primary.carryingEnemyId && (clickedProp.type === 'bush' || clickedProp.type === 'well')) {
        this.issueInteractProp(primary, clickedProp);
        return;
      }
      // Don't treat walking into an empty bush as interact unless carrying
      if (clickedProp.type !== 'bush' && clickedProp.type !== 'well') {
        if (this.tacticalMode) {
          primary.plannedAction = {
            heroId: primary.id,
            type: 'interact',
            targetPos: { x: clickedProp.x, y: clickedProp.y },
            targetPropId: clickedProp.id,
            crouching: primary.crouching,
          };
          this.sound.playSfx('select');
          this.showBanner(`Plano de ${primary.name}: Interagir agendado!`, 'info', 2.0);
          this.emitState();
          return;
        }
        if (clickedProp.type === 'extraction') {
          // Move all selected heroes to extraction zone!
          for (const h of selected) {
            this.issueMoveHero(h, { x: clickedProp.x, y: clickedProp.y }, isDoubleClick);
          }
          return;
        }
        this.issueInteractProp(primary, clickedProp);
        return;
      }
    }

    // 5) Clicking empty ground -> Move! (If carrying a body and double-click or drop? Click bush to hide, or press G to drop)
    if (this.tacticalMode) {
      selected.forEach((h, i) => {
        const offset = this.formationOffset(i, selected.length);
        h.plannedAction = {
          heroId: h.id,
          type: 'move',
          targetPos: { x: worldPos.x + offset.x, y: worldPos.y + offset.y },
          crouching: h.crouching,
        };
      });
      this.sound.playSfx('move');
      this.emitState();
      return;
    }

    selected.forEach((h, i) => {
      const offset = this.formationOffset(i, selected.length);
      this.issueMoveHero(h, { x: worldPos.x + offset.x, y: worldPos.y + offset.y }, isDoubleClick);
    });
    this.sound.playSfx('move');
  }

  public dropCarriedBody(): void {
    const hero = this.getPrimaryHero();
    if (!hero || !hero.carryingEnemyId) return;
    const enemy = this.enemies.find((e) => e.id === hero.carryingEnemyId);
    if (enemy) {
      enemy.carriedByHeroId = null;
      enemy.x = hero.x + Math.cos(hero.facing) * 0.45;
      enemy.y = hero.y + Math.sin(hero.facing) * 0.45;
    }
    hero.carryingEnemyId = null;
    this.sound.playSfx('crouch');
    this.emitState();
  }

  private formationOffset(idx: number, count: number): Vec2 {
    if (count <= 1) return { x: 0, y: 0 };
    const ang = (idx / count) * Math.PI * 2;
    return { x: Math.cos(ang) * 0.55, y: Math.sin(ang) * 0.55 };
  }

  public issueMoveHero(hero: Hero, target: Vec2, run = false): void {
    const ctx = this.getCollisionContext();
    const path = findPath(ctx, hero, target);
    if (path.length === 0) return;
    hero.path = path;
    hero.pendingSkill = null;
    hero.pendingInteractPropId = null;
    hero.pendingCarryEnemyId = null;
    hero.running = run;
    if (run) hero.crouching = false;
  }

  private issueInteractProp(hero: Hero, prop: Prop): void {
    const ctx = this.getCollisionContext();
    hero.pendingSkill = null;
    hero.pendingCarryEnemyId = null;
    hero.pendingInteractPropId = prop.id;
    if (dist(hero, prop) > 1.35) {
      hero.path = findPath(ctx, hero, prop);
    } else {
      hero.path = [];
      this.performPropInteraction(hero, prop);
    }
  }

  private issueCarryEnemy(hero: Hero, enemy: Enemy): void {
    if (hero.carryingEnemyId) {
      this.showBanner(`${hero.name} já está carregando um guarda (aperte G para soltar ou clique num arbusto).`, 'warn', 2.4);
      return;
    }
    const ctx = this.getCollisionContext();
    hero.pendingSkill = null;
    hero.pendingInteractPropId = null;
    hero.pendingCarryEnemyId = enemy.id;
    if (dist(hero, enemy) > 1.2) {
      hero.path = findPath(ctx, hero, enemy);
    } else {
      hero.path = [];
      this.pickupEnemy(hero, enemy);
    }
  }

  private pickupEnemy(hero: Hero, enemy: Enemy): void {
    hero.carryingEnemyId = enemy.id;
    hero.pendingCarryEnemyId = null;
    enemy.carriedByHeroId = hero.id;
    this.sound.playSfx('crouch');
    this.showBanner(`${hero.name} carregou ${enemy.name}. Clique num arbusto ou poço para ocultar!`, 'info', 3.0);
    this.emitState();
  }

  public issueHeroSkill(
    hero: Hero,
    slot: SkillSlot,
    targetPos: Vec2,
    targetEnemyId?: string,
    targetPropId?: string
  ): void {
    const def = HERO_DEFS[hero.id].skills[slot];
    if (hero.cooldowns[slot] > 0) return;

    hero.pendingInteractPropId = null;
    hero.pendingCarryEnemyId = null;

    const d = dist(hero, targetPos);
    if (def.targetType === 'self' || d <= def.range) {
      hero.path = [];
      hero.pendingSkill = null;
      this.executeHeroSkillNow(hero, slot, targetPos, targetEnemyId, targetPropId);
    } else {
      // Walk into range first, then fire automatically!
      hero.pendingSkill = { slot, targetPos, targetEnemyId, targetPropId };
      hero.path = findPath(this.getCollisionContext(), hero, targetPos);
    }
  }

  private executeHeroSkillNow(
    hero: Hero,
    slot: SkillSlot,
    targetPos: Vec2,
    targetEnemyId?: string,
    targetPropId?: string
  ): void {
    const def = HERO_DEFS[hero.id].skills[slot];
    hero.cooldowns[slot] = def.cooldown;
    hero.facing = Math.atan2(targetPos.y - hero.y, targetPos.x - hero.x);
    const skillIdx = slot === 'Q' ? 0 : slot === 'W' ? 1 : 2;
    this.addBark(hero, HERO_BARKS[hero.id].skill[skillIdx]);

    // DAVI
    if (hero.id === 'davi') {
      if (slot === 'Q') {
        // Sling stone projectile
        this.sound.playSfx('stone_throw');
        this.projectiles.push({
          id: `proj_${this.idSeq++}`,
          x: hero.x,
          y: hero.y,
          startX: hero.x,
          startY: hero.y,
          targetX: targetPos.x,
          targetY: targetPos.y,
          progress: 0,
          speed: 13.5,
          kind: 'stone',
          ownerId: hero.id,
          targetEnemyId,
          targetPropId,
        });
        return;
      }
      if (slot === 'W') {
        // Harp of Judah — soothing area lure!
        this.sound.playSfx('harp');
        this.addNoise({
          x: hero.x,
          y: hero.y,
          radius: 0.4,
          maxRadius: 6.4,
          duration: 1.5,
          color: '#7dd3fc',
          source: 'harp',
        });
        for (let i = 0; i < 6; i++) {
          this.particles.push({
            x: hero.x + (Math.random() - 0.5) * 0.8,
            y: hero.y + (Math.random() - 0.5) * 0.8,
            z: 0.9,
            vx: (Math.random() - 0.5) * 0.6,
            vy: (Math.random() - 0.5) * 0.6,
            vz: 1.0 + Math.random() * 0.5,
            size: 14,
            color: '#bae6fd',
            alpha: 1,
            age: 0,
            life: 1.4,
            kind: 'note',
          });
        }
        this.spawnFloatingText(hero.x, hero.y, 'Harpa de Judá ♫', '#7dd3fc');
        return;
      }
    }

    // ABISAI
    if (hero.id === 'abisai') {
      if (slot === 'Q') {
        // Shadow Dash!
        this.sound.playSfx('dash');
        const enemy = targetEnemyId ? this.enemies.find((e) => e.id === targetEnemyId) : undefined;
        const dest = enemy
          ? { x: enemy.x - Math.cos(enemy.facing) * 0.55, y: enemy.y - Math.sin(enemy.facing) * 0.55 }
          : targetPos;
        if (isWalkablePoint(this.getCollisionContext(), dest.x, dest.y)) {
          hero.x = dest.x;
          hero.y = dest.y;
        } else if (enemy) {
          hero.x = enemy.x;
          hero.y = enemy.y;
        }
        this.spawnDustBurst(hero.x, hero.y, '#94a3b8');
        if (enemy && enemy.state !== 'bound' && enemy.state !== 'hidden') {
          this.neutralizeEnemy(hero, enemy, false);
        }
        return;
      }
      if (slot === 'W') {
        // Hook Spear at range: extinguish brazier, topple amphoras, or stun guard!
        this.sound.playSfx('stone_throw');
        this.projectiles.push({
          id: `proj_${this.idSeq++}`,
          x: hero.x,
          y: hero.y,
          startX: hero.x,
          startY: hero.y,
          targetX: targetPos.x,
          targetY: targetPos.y,
          progress: 0,
          speed: 15.0,
          kind: 'spear',
          ownerId: hero.id,
          targetEnemyId,
          targetPropId,
        });
        return;
      }
    }

    // ELEAZAR
    if (hero.id === 'eleazar') {
      if (slot === 'Q') {
        // Ambush Whistle — lures ONLY the single nearest guard!
        this.sound.playSfx('whistle');
        this.ripples.push({
          id: `rip_${this.idSeq++}`,
          x: hero.x,
          y: hero.y,
          radius: 0.3,
          maxRadius: 6.5,
          age: 0,
          duration: 1.1,
          color: '#fbbf24',
          source: 'whistle',
        });
        let nearest: Enemy | null = null;
        let bestD = 6.8;
        for (const e of this.enemies) {
          if (e.state === 'stunned' || e.state === 'bound' || e.state === 'hidden' || e.state === 'alert') continue;
          const d = dist(hero, e);
          if (d < bestD) {
            bestD = d;
            nearest = e;
          }
        }
        if (nearest) {
          nearest.state = 'investigating';
          nearest.suspicion = Math.max(nearest.suspicion, 0.5);
          nearest.investigateTarget = { x: hero.x, y: hero.y };
          nearest.investigateTimer = 4.5;
          nearest.path = findPath(this.getCollisionContext(), nearest, hero);
          this.spawnFloatingText(nearest.x, nearest.y, '?!', '#fbbf24');
        }
        return;
      }
      if (slot === 'W') {
        // Bronze Wall — 5s shield + knock out up to 2 adjacent guards!
        this.sound.playSfx('shield');
        hero.shieldTimer = 5.0;
        this.spawnFloatingText(hero.x, hero.y, 'Muralha de Bronze!', '#f59e0b');
        let knocked = 0;
        for (const e of this.enemies) {
          if (knocked >= 2) break;
          if (e.state === 'bound' || e.state === 'hidden') continue;
          if (dist(hero, e) <= 2.5) {
            this.neutralizeEnemy(hero, e, true);
            knocked++;
          }
        }
        return;
      }
    }

    // SAMA
    if (hero.id === 'sama') {
      if (slot === 'Q') {
        // Place hidden rope snare!
        this.sound.playSfx('snare_set');
        this.props.push({
          id: `snare_${this.idSeq++}`,
          type: 'snare',
          x: targetPos.x,
          y: targetPos.y,
          triggered: false,
        });
        this.spawnFloatingText(targetPos.x, targetPos.y, 'Laço armado!', '#e5c07b');
        return;
      }
      if (slot === 'W') {
        // Eagle Eye — reveals all cones & routes for 8s!
        this.sound.playSfx('eagle');
        hero.eagleEyeTimer = 8.0;
        this.spawnFloatingText(hero.x, hero.y, 'Olho de Águia!', '#7dd3fc');
        this.showBanner('Olho de Águia: Todos os cones de visão revelados por 8s!', 'info', 3.0);
        return;
      }
      if (slot === 'E' && targetPropId) {
        const prop = this.props.find((p) => p.id === targetPropId);
        if (prop && prop.type === 'alarm_horn' && !prop.sabotaged) {
          prop.sabotaged = true;
          this.sound.playSfx('snare_set');
          this.spawnFloatingText(prop.x, prop.y, 'Shofar Sabotado!', '#86efac');
          this.showBanner('Sama sabotou o shofar de alarme!', 'success', 2.8);
          return;
        }
      }
    }

    // Standard slot 'E' melee silent takedown for all 4 heroes
    if (slot === 'E') {
      const enemy =
        (targetEnemyId ? this.enemies.find((e) => e.id === targetEnemyId) : null) ??
        this.findNearestActiveEnemy(hero, 2.1);
      if (enemy) {
        this.neutralizeEnemy(hero, enemy, hero.id === 'eleazar');
      }
    }
  }

  private findNearestActiveEnemy(pos: Vec2, maxD: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = maxD;
    for (const e of this.enemies) {
      if (e.state === 'bound' || e.state === 'hidden') continue;
      const d = dist(pos, e);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private neutralizeEnemy(hero: Hero, enemy: Enemy, canBindCaptain: boolean): void {
    // Captains resist single non-Eleazar frontal/solo takedown unless already stunned!
    if (enemy.archetype === 'captain' && !canBindCaptain && enemy.state !== 'stunned') {
      enemy.state = 'stunned';
      enemy.stunTimer = 4.0;
      enemy.path = [];
      this.sound.playSfx('takedown');
      this.spawnFloatingText(enemy.x, enemy.y, 'Capitão Atordoado! (Finalizar)', '#fbbf24');
      return;
    }

    enemy.state = 'bound';
    enemy.path = [];
    enemy.suspicion = 0;
    enemy.stunTimer = 0;
    this.stats.guardsNeutralized++;
    this.sound.playSfx('takedown');
    this.spawnDustBurst(enemy.x, enemy.y, '#e2e8f0');
    const verb = this.currentLevel.nonLethalDoctrine ? 'Imobilizado (Sem sangue)' : 'Neutralizado!';
    this.spawnFloatingText(enemy.x, enemy.y, verb, '#86efac');
    this.addNoise({
      x: enemy.x,
      y: enemy.y,
      radius: 0.2,
      maxRadius: 2.2,
      duration: 0.55,
      color: '#cbd5e1',
      source: 'hero',
    });
  }

  private performPropInteraction(hero: Hero, prop: Prop): void {
    hero.pendingInteractPropId = null;

    // Hide carried body in bush or well!
    if (hero.carryingEnemyId && (prop.type === 'bush' || prop.type === 'well')) {
      const carried = this.enemies.find((e) => e.id === hero.carryingEnemyId);
      if (carried) {
        carried.state = 'hidden';
        carried.carriedByHeroId = null;
      }
      hero.carryingEnemyId = null;
      prop.hiddenBodies = (prop.hiddenBodies ?? 0) + 1;
      this.stats.bodiesHidden++;
      this.sound.playSfx('crouch');
      this.spawnFloatingText(prop.x, prop.y, 'Guarda ocultado!', '#86efac');
      this.emitState();
      return;
    }

    if (prop.type === 'brazier') {
      prop.lit = prop.lit === false ? true : false;
      this.sound.playSfx(prop.lit ? 'torch_light' : 'torch_out');
      this.spawnFloatingText(prop.x, prop.y, prop.lit ? 'Braseiro aceso' : 'Braseiro apagado!', '#fdba74');
      this.emitState();
      return;
    }

    if (prop.type === 'lever') {
      prop.triggered = !prop.triggered;
      const gate = this.props.find((g) => g.type === 'gate' && g.linkId === prop.linkId);
      if (gate) {
        gate.open = !gate.open;
        this.sound.playSfx('gate');
        this.spawnFloatingText(gate.x, gate.y, gate.open ? 'Portão Aberto!' : 'Portão Fechado', '#fde047');
        this.showBanner(gate.open ? 'O portão de madeira foi aberto!' : 'Portão fechado.', 'success', 2.6);
      }
      this.emitState();
      return;
    }

    if (prop.type === 'alarm_horn' && !prop.sabotaged) {
      if (hero.id === 'sama') {
        prop.sabotaged = true;
        this.sound.playSfx('snare_set');
        this.spawnFloatingText(prop.x, prop.y, 'Shofar Sabotado!', '#86efac');
        this.showBanner('Shofar sabotado por Sama — nenhum alarme poderá ser soado aqui!', 'success', 3.0);
      } else {
        this.showBanner('Apenas Sama pode sabotar shofares de alarme.', 'warn', 2.4);
      }
      this.emitState();
      return;
    }

    if (prop.type === 'amphora_rack' && !prop.triggered) {
      this.triggerAmphoraTrap(prop);
      return;
    }

    if (prop.type === 'objective' && !prop.triggered) {
      prop.triggered = true;
      const obj = this.objectives.find((o) => o.id === prop.objectiveId || o.targetPropId === prop.id);
      if (obj) {
        obj.completed = true;
      }
      this.sound.playSfx('objective');
      this.spawnFloatingText(prop.x, prop.y, `${prop.label ?? 'Objetivo'} concluído!`, '#fde047');
      this.addBark(hero, HERO_BARKS[hero.id].objective);
      this.showDialogue(hero.id, HERO_BARKS[hero.id].objective, 4.0);
      this.showBanner(`Objetivo cumprido: ${obj?.description ?? prop.label}`, 'success', 3.6);
      this.checkVictory();
      this.emitState();
    }
  }

  private triggerAmphoraTrap(prop: Prop): void {
    if (prop.triggered) return;
    prop.triggered = true;
    this.sound.playSfx('crash');
    this.spawnDustBurst(prop.x, prop.y, '#d97706');
    let hits = 0;
    for (const e of this.enemies) {
      if (e.state === 'bound' || e.state === 'hidden') continue;
      if (dist(prop, e) <= 2.4) {
        e.state = 'bound';
        e.path = [];
        e.suspicion = 0;
        this.stats.guardsNeutralized++;
        hits++;
      }
    }
    this.addNoise({
      x: prop.x,
      y: prop.y,
      radius: 0.4,
      maxRadius: 5.5,
      duration: 1.1,
      color: '#f97316',
      source: 'trap',
    });
    this.spawnFloatingText(
      prop.x,
      prop.y,
      hits > 0 ? `Ânforas! ${hits} neutralizado(s)!` : 'Ânforas derrubadas!',
      '#fbbf24'
    );
    this.emitState();
  }

  public addNoise(n: Omit<NoiseRipple, 'id' | 'age'>): void {
    this.ripples.push({ ...n, id: `rip_${this.idSeq++}`, age: 0 });
    notifyEnemiesOfNoise(this.getCollisionContext(), this.enemies, { x: n.x, y: n.y }, n.maxRadius, n.source);
  }

  public spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.particles.push({
      x,
      y,
      z: 1.4,
      vx: 0,
      vy: 0,
      vz: 0.85,
      size: 13,
      color,
      alpha: 1,
      age: 0,
      life: 1.6,
      kind: 'text',
      text,
    });
  }

  private spawnDustBurst(x: number, y: number, color: string): void {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.particles.push({
        x,
        y,
        z: 0.3,
        vx: Math.cos(a) * (1.2 + Math.random()),
        vy: Math.sin(a) * (1.2 + Math.random()),
        vz: 0.6 + Math.random() * 0.8,
        size: 3.5 + Math.random() * 2.5,
        color,
        alpha: 0.85,
        age: 0,
        life: 0.7 + Math.random() * 0.3,
        kind: 'dust',
      });
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    if (this.messageBanner) {
      this.messageBanner.timer -= safeDt;
      if (this.messageBanner.timer <= 0) this.messageBanner = null;
    }

    if (this.activeDialogue) {
      this.activeDialogue.timer -= safeDt;
      if (this.activeDialogue.timer <= 0) this.activeDialogue = null;
    }

    // Update floating hero speech barks (anchored to speaker)
    for (let i = this.barks.length - 1; i >= 0; i--) {
      const b = this.barks[i];
      b.age += safeDt;
      const h = this.heroes.find((hr) => hr.id === b.speakerId);
      if (h) {
        b.x = h.x;
        b.y = h.y;
      }
      if (b.age >= b.life) this.barks.splice(i, 1);
    }

    if (this.phase !== 'playing' || this.paused) return;

    // Ambient fire embers & desert dust/fireflies even during tactical pause
    if (Math.random() < safeDt * 14) {
      for (const p of this.props) {
        if ((p.type === 'brazier' || p.type === 'campfire') && p.lit !== false && Math.random() < 0.35) {
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 0.35,
            y: p.y + (Math.random() - 0.5) * 0.35,
            z: p.type === 'campfire' ? 0.35 : 0.75,
            vx: (Math.random() - 0.5) * 0.3,
            vy: (Math.random() - 0.5) * 0.3,
            vz: 0.9 + Math.random() * 0.6,
            size: 2.2,
            color: Math.random() > 0.4 ? '#fb923c' : '#fef08a',
            alpha: 0.9,
            age: 0,
            life: 1.1,
            kind: 'ember',
          });
        }
      }
    }
    if (this.particles.length < 70 && Math.random() < safeDt * 4.5) {
      const tod = this.currentLevel.timeOfDay;
      const isNight = tod === 'night' || tod === 'midnight';
      this.particles.push({
        x: 1 + Math.random() * (this.currentLevel.width - 2),
        y: 1 + Math.random() * (this.currentLevel.height - 2),
        z: 0.3 + Math.random() * 1.1,
        vx: (Math.random() - 0.3) * 0.4,
        vy: (Math.random() - 0.5) * 0.25,
        vz: (Math.random() - 0.4) * 0.15,
        size: isNight ? 2.1 : 2.6,
        color: isNight ? '#fde047' : '#e6cfa3',
        alpha: isNight ? 0.65 : 0.32,
        age: 0,
        life: 2.8,
        kind: isNight ? 'spark' : 'dust',
      });
    }

    // Freeze simulation in Tactical Planning Mode!
    if (this.tacticalMode) return;

    this.stats.elapsedTime += safeDt;

    // Decay sand/dirt footprints
    for (let i = this.footprints.length - 1; i >= 0; i--) {
      this.footprints[i].age += safeDt;
      if (this.footprints[i].age >= this.footprints[i].maxAge) {
        this.footprints.splice(i, 1);
      }
    }

    // 1) Update Heroes
    this.updateHeroes(safeDt);

    // 2) Update Projectiles
    this.updateProjectiles(safeDt);

    // 3) Update Enemy AI (with footprint tracking!)
    updateEnemiesAI(
      this.getCollisionContext(),
      this.enemies,
      this.heroes,
      this.props,
      this.currentLevel.timeOfDay,
      safeDt,
      {
        onAlarmTriggered: (enemy, hornPos) => {
          this.alarmLevel = 2;
          this.alarmTimer = 22;
          this.stats.alarmsTriggered++;
          this.sound.setAlarmIntensity(2);
          this.sound.playSfx('shofar');
          this.ripples.push({
            id: `rip_${this.idSeq++}`,
            x: hornPos.x,
            y: hornPos.y,
            radius: 0.5,
            maxRadius: 14,
            age: 0,
            duration: 1.8,
            color: '#ef4444',
            source: 'alarm',
          });
          this.showBanner(`ALARME! ${enemy.name} tocou o shofar — guardas em alerta máximo!`, 'warn', 4.5);
        },
        onHeroDamaged: (hero, amount, attacker) => {
          if (hero.shieldTimer > 0) {
            this.sound.playSfx('shield');
            this.spawnFloatingText(hero.x, hero.y, 'Bloqueado!', '#f59e0b');
            return;
          }
          hero.hp = Math.max(0, hero.hp - amount);
          this.sound.playSfx('hurt');
          this.spawnFloatingText(hero.x, hero.y, `-${amount}`, '#ef4444');
          if (attacker.archetype === 'lookout') {
            this.projectiles.push({
              id: `proj_${this.idSeq++}`,
              x: attacker.x,
              y: attacker.y,
              startX: attacker.x,
              startY: attacker.y,
              targetX: hero.x,
              targetY: hero.y,
              progress: 0,
              speed: 17,
              kind: 'arrow',
              ownerId: attacker.id,
              targetHeroId: hero.id,
            });
          }
          if (hero.hp <= 0) {
            hero.alive = false;
            hero.selected = false;
            hero.path = [];
            this.triggerDefeat(`${hero.name} foi capturado pelos guardas de ${this.currentLevel.title}!`);
          }
        },
        onNoise: (noise) => this.addNoise(noise),
        onBanner: (text, tone) => this.showBanner(text, tone, 3.2),
        onSound: (name) => this.sound.playSfx(name),
        onSpotted: (enemy, hero) => {
          this.stats.timesSpotted++;
          this.sound.playSfx('spotted');
          this.spawnFloatingText(enemy.x, enemy.y, 'AVISTADO!', '#ef4444');
          this.showBanner(`${enemy.name} avistou ${hero.name}!`, 'warn', 2.8);
        },
        onSnareTriggered: (enemy) => {
          this.stats.guardsNeutralized++;
          this.sound.playSfx('snare_snap');
          this.spawnFloatingText(enemy.x, enemy.y, 'Preso no Laço!', '#86efac');
          this.showBanner(`${enemy.name} caiu na armadilha de Sama!`, 'success', 2.8);
        },
      },
      this.footprints
    );

    // 4) Update Alarm intensity for dynamic soundtrack
    const anyAlert = this.enemies.some((e) => e.state === 'alert' || e.state === 'alarm_run');
    const anySusp = this.enemies.some((e) => e.state === 'suspicious' || e.state === 'investigating');
    if (this.alarmTimer > 0) {
      this.alarmTimer = Math.max(0, this.alarmTimer - safeDt);
      this.alarmLevel = 2;
    } else {
      this.alarmLevel = anyAlert ? 2 : anySusp ? 1 : 0;
    }
    this.sound.setAlarmIntensity(this.alarmLevel);

    // 5) Update Ripples & Particles
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += safeDt;
      r.radius = (r.age / r.duration) * r.maxRadius;
      if (r.age >= r.duration) this.ripples.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;
      if (p.age >= p.life) this.particles.splice(i, 1);
    }

    // 6) Check extraction & victory
    this.checkExtraction();
  }

  private updateHeroes(dt: number): void {
    const tod = this.currentLevel.timeOfDay;

    for (const hero of this.heroes) {
      if (!hero.alive) continue;
      const def = HERO_DEFS[hero.id];

      // Cooldowns & buffs
      (['Q', 'W', 'E'] as SkillSlot[]).forEach((s) => {
        if (hero.cooldowns[s] > 0) hero.cooldowns[s] = Math.max(0, hero.cooldowns[s] - dt);
      });
      if (hero.shieldTimer > 0) hero.shieldTimer = Math.max(0, hero.shieldTimer - dt);
      if (hero.eagleEyeTimer > 0) hero.eagleEyeTimer = Math.max(0, hero.eagleEyeTimer - dt);

      // Update cover status (bush & shadow)
      hero.inBush = this.props.some((p) => p.type === 'bush' && dist(hero, p) < 0.88);
      hero.inShadow = !isPointIlluminated(hero, this.props, tod);

      // Move along path
      if (hero.path.length > 0) {
        let speed = hero.crouching ? def.crouchSpeed : hero.running ? def.runSpeed : def.walkSpeed;
        if (hero.carryingEnemyId) {
          speed *= hero.id === 'abisai' ? 0.86 : 0.66;
        }
        const tx = clamp(Math.floor(hero.x), 0, this.currentLevel.width - 1);
        const ty = clamp(Math.floor(hero.y), 0, this.currentLevel.height - 1);
        const curTile = this.currentLevel.tiles[ty][tx];
        const onShallow = curTile === 'shallow';
        if (onShallow) speed *= 0.78;

        const next = hero.path[0];
        const dx = next.x - hero.x;
        const dy = next.y - hero.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.1) {
          hero.path.shift();
          if (hero.path.length === 0) hero.running = false;
        } else {
          const step = Math.min(d, speed * dt);
          hero.x += (dx / d) * step;
          hero.y += (dy / d) * step;
          hero.facing = lerpAngle(hero.facing, Math.atan2(dy, dx), dt * 11);
          hero.animTime += dt * speed * 2.2;

          // Walking or running upright on sand/dirt leaves trackable footprints (crouching leaves none!)
          if (!hero.crouching && (curTile === 'sand' || curTile === 'dirt')) {
            this.footprintAccum += dt;
            if (this.footprintAccum > 0.34) {
              this.footprintAccum = 0;
              this.footprints.push({
                id: `fp_${this.idSeq++}`,
                x: hero.x,
                y: hero.y,
                facing: hero.facing,
                age: 0,
                maxAge: 9.0,
                heroId: hero.id,
              });
              if (this.footprints.length > 48) this.footprints.shift();
            }
          }

          // Running or splashing in shallow water makes audible footsteps!
          if ((hero.running || (onShallow && !hero.crouching)) && !hero.inBush) {
            this.stepNoiseAccum += dt;
            if (this.stepNoiseAccum > 0.45) {
              this.stepNoiseAccum = 0;
              this.addNoise({
                x: hero.x,
                y: hero.y,
                radius: 0.2,
                maxRadius: onShallow ? 3.8 : 3.4,
                duration: 0.65,
                color: onShallow ? '#38bdf8' : '#f59e0b',
                source: 'hero',
              });
            }
          }
        }
      }

      // Keep carried enemy synced to hero position
      if (hero.carryingEnemyId) {
        const carried = this.enemies.find((e) => e.id === hero.carryingEnemyId);
        if (carried) {
          carried.x = hero.x;
          carried.y = hero.y;
        }
      }

      // Pending skill execution once in range
      if (hero.pendingSkill) {
        const ps = hero.pendingSkill;
        let targetPos = ps.targetPos;
        if (ps.targetEnemyId) {
          const e = this.enemies.find((en) => en.id === ps.targetEnemyId);
          if (e) targetPos = { x: e.x, y: e.y };
        }
        const skillDef = def.skills[ps.slot];
        if (dist(hero, targetPos) <= skillDef.range) {
          hero.path = [];
          hero.pendingSkill = null;
          this.executeHeroSkillNow(hero, ps.slot, targetPos, ps.targetEnemyId, ps.targetPropId);
        }
      }

      // Pending prop interaction once close
      if (hero.pendingInteractPropId) {
        const prop = this.props.find((p) => p.id === hero.pendingInteractPropId);
        if (!prop) {
          hero.pendingInteractPropId = null;
        } else if (dist(hero, prop) <= 1.45) {
          hero.path = [];
          this.performPropInteraction(hero, prop);
        }
      }

      // Pending carry pickup once close
      if (hero.pendingCarryEnemyId) {
        const en = this.enemies.find((e) => e.id === hero.pendingCarryEnemyId);
        if (!en || en.state !== 'bound') {
          hero.pendingCarryEnemyId = null;
        } else if (dist(hero, en) <= 1.25) {
          hero.path = [];
          this.pickupEnemy(hero, en);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const totalD = Math.max(0.4, Math.hypot(p.targetX - p.startX, p.targetY - p.startY));
      p.progress += (p.speed * dt) / totalD;
      p.x = p.startX + (p.targetX - p.startX) * Math.min(1, p.progress);
      p.y = p.startY + (p.targetY - p.startY) * Math.min(1, p.progress);

      if (p.progress >= 1) {
        this.onProjectileImpact(p);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private onProjectileImpact(p: Projectile): void {
    if (p.kind === 'arrow') return;

    // Check amphora trap hit
    const amphora = this.props.find(
      (pr) =>
        pr.type === 'amphora_rack' &&
        !pr.triggered &&
        (pr.id === p.targetPropId || dist(pr, { x: p.targetX, y: p.targetY }) < 1.1)
    );
    if (amphora) {
      this.triggerAmphoraTrap(amphora);
      return;
    }

    // Check brazier extinguish hit (Abisai's Hook Spear or Davi's stone!)
    const brazier = this.props.find(
      (pr) =>
        pr.type === 'brazier' &&
        pr.lit !== false &&
        (pr.id === p.targetPropId || dist(pr, { x: p.targetX, y: p.targetY }) < 0.95)
    );
    if (brazier) {
      brazier.lit = false;
      this.sound.playSfx('torch_out');
      this.spawnFloatingText(brazier.x, brazier.y, 'Braseiro apagado!', '#fdba74');
      return;
    }

    // Check direct enemy stun hit
    const hitEnemy =
      (p.targetEnemyId ? this.enemies.find((e) => e.id === p.targetEnemyId) : null) ??
      this.findEnemyAt({ x: p.targetX, y: p.targetY }, 0.85);
    if (hitEnemy && hitEnemy.state !== 'bound' && hitEnemy.state !== 'hidden') {
      hitEnemy.state = 'stunned';
      hitEnemy.stunTimer = hitEnemy.archetype === 'captain' ? 3.5 : 6.0;
      hitEnemy.path = [];
      this.sound.playSfx('stone_hit');
      this.spawnFloatingText(hitEnemy.x, hitEnemy.y, 'Atordoado!', '#fde047');
      return;
    }

    // Ground stone distraction!
    this.sound.playSfx('stone_hit');
    this.addNoise({
      x: p.targetX,
      y: p.targetY,
      radius: 0.3,
      maxRadius: 5.2,
      duration: 1.0,
      color: '#facc15',
      source: 'stone',
    });
    this.spawnFloatingText(p.targetX, p.targetY, 'Clink!', '#fef08a');
  }

  private checkExtraction(): void {
    const nonExtractComplete = this.objectives
      .filter((o) => o.type !== 'extract' && !o.optional)
      .every((o) => o.completed);
    if (!nonExtractComplete) return;

    const extObj = this.objectives.find((o) => o.type === 'extract');
    if (!extObj || extObj.completed) return;

    const extProp = this.props.find((p) => p.type === 'extraction');
    if (!extProp) return;

    const r = extProp.radius ?? 1.85;
    const aliveHeroes = this.heroes.filter((h) => h.alive);
    const allInZone = aliveHeroes.length > 0 && aliveHeroes.every((h) => dist(h, extProp) <= r);
    if (allInZone) {
      extObj.completed = true;
      this.checkVictory();
    }
  }

  private computeGradeCode(): string {
    if (this.stats.alarmsTriggered === 0 && this.stats.timesSpotted === 0) return 'S';
    if (this.stats.alarmsTriggered === 0) return 'A';
    if (this.stats.alarmsTriggered === 1) return 'B';
    return 'C';
  }

  private computeContextHint(): string | null {
    if (this.phase !== 'playing') return null;
    const primary = this.getPrimaryHero();
    if (!primary) return null;

    if (this.activeSkillSlot) {
      const sk = HERO_DEFS[primary.id].skills[this.activeSkillSlot];
      return `Habilidade Armada [${this.activeSkillSlot}] ${sk.name} — Clique Esq. para usar • Clique Dir. para cancelar`;
    }

    if (this.hoveredEnemyId) {
      const en = this.enemies.find((e) => e.id === this.hoveredEnemyId);
      if (en) {
        if (en.state === 'bound') {
          return `Clique Esq.: Carregar ${en.name} (leve a um arbusto/poço para ocultar)`;
        }
        return `Clique Esq.: Imobilizar ${en.name} • Clique Dir.: Fixar cone e rota de patrulha`;
      }
    }

    if (this.hoveredPropId) {
      const pr = this.props.find((p) => p.id === this.hoveredPropId);
      if (pr) {
        if (primary.carryingEnemyId && (pr.type === 'bush' || pr.type === 'well')) {
          return `Clique Esq.: Ocultar guarda carregado em ${pr.type === 'bush' ? 'arbusto' : 'poço'}`;
        }
        switch (pr.type) {
          case 'brazier':
            return `Clique Esq.: ${pr.lit !== false ? 'Apagar braseiro (reduz visão noturna)' : 'Reacender braseiro'}`;
          case 'lever':
            return `Clique Esq.: Acionar ${pr.label ?? 'alavanca do portão'}`;
          case 'amphora_rack':
            return 'Clique Esq. (ou Funda Q / Lança W): Derrubar ânforas sobre guardas próximos';
          case 'alarm_horn':
            return pr.sabotaged
              ? 'Shofar já sabotado — guardas não podem soar alarme aqui'
              : 'Clique Esq. (com Sama): Sabotar shofar de alarme';
          case 'objective':
            return `Clique Esq.: Cumprir objetivo — ${pr.label ?? 'Alvo da Missão'}`;
          case 'extraction':
            return `Clique Esq.: Mover esquadrão para ${pr.label ?? 'Zona de Extração'}`;
          case 'bush':
            return 'Arbusto: Entre agachado (C) para ficar oculto dos sentinelas';
        }
      }
    }

    if (primary.carryingEnemyId) {
      return `Carregando guarda — Clique em um arbusto/poço para ocultar ou aperte G para soltar`;
    }
    return null;
  }

  private checkVictory(): void {
    const required = this.objectives.filter((o) => !o.optional);
    if (required.every((o) => o.completed)) {
      for (const o of this.objectives) {
        if (o.optional && o.type === 'no_alarm') {
          o.completed = this.stats.alarmsTriggered === 0;
        }
      }
      this.saveRecord(this.currentLevel.id, this.computeGradeCode());
      this.unlockedLevels = Math.max(this.unlockedLevels, Math.min(this.levels.length, this.levelIndex + 2));
      this.phase = this.levelIndex === this.levels.length - 1 ? 'campaign_complete' : 'victory';
      this.sound.setAlarmIntensity(0);
      this.sound.playSfx('victory');
      this.emitState();
    }
  }

  private triggerDefeat(reason: string): void {
    this.defeatReason = reason;
    this.phase = 'defeat';
    this.sound.setAlarmIntensity(0);
    this.sound.playSfx('defeat');
    this.emitState();
  }

  public getRenderData(): RenderContextData {
    return {
      level: this.currentLevel,
      heroes: this.heroes,
      enemies: this.enemies,
      props: this.props,
      ripples: this.ripples,
      particles: this.particles,
      projectiles: this.projectiles,
      footprints: this.footprints,
      barks: this.barks,
      camera: this.camera,
      time: this.time,
      tacticalMode: this.tacticalMode,
      showAllCones: this.showAllCones,
      hoveredWorld: this.hoveredWorld,
      hoveredEnemyId: this.hoveredEnemyId,
      hoveredPropId: this.hoveredPropId,
      activeSkillSlot: this.activeSkillSlot,
      primaryHero: this.getPrimaryHero(),
      selectionBox: this.selectionBox,
      eagleEyeActive: this.heroes.some((h) => h.alive && h.eagleEyeTimer > 0),
      alarmLevel: this.alarmLevel,
    };
  }

  public getSnapshot(): GameStateSnapshot {
    const lvl = this.currentLevel;
    return {
      phase: this.phase,
      levelIndex: this.levelIndex,
      levelTitle: lvl.title,
      levelSubtitle: lvl.subtitle,
      scriptureRef: lvl.scriptureRef,
      scriptureQuote: lvl.scriptureQuote,
      briefing: lvl.briefing,
      tacticalTip: lvl.tacticalTip,
      tacticalMode: this.tacticalMode,
      paused: this.paused,
      alarmLevel: this.alarmLevel,
      alarmTimer: this.alarmTimer,
      activeSkillSlot: this.activeSkillSlot,
      selectedHeroIds: this.getSelectedHeroes().map((h) => h.id),
      primaryHeroId: this.getPrimaryHero()?.id ?? null,
      heroes: this.heroes,
      enemies: this.enemies,
      objectives: this.objectives,
      plannedCount: this.heroes.filter((h) => h.alive && h.plannedAction !== null).length,
      stats: { ...this.stats },
      unlockedLevels: this.unlockedLevels,
      defeatReason: this.defeatReason,
      messageBanner: this.messageBanner ? { ...this.messageBanner } : null,
      activeDialogue: this.activeDialogue ? { ...this.activeDialogue } : null,
      contextHint: this.computeContextHint(),
      muted: this.sound.isMuted(),
      musicMuted: this.sound.isMusicMuted(),
      showAllCones: this.showAllCones,
      hasQuickSave: this.quickSaveData !== null,
      records: { ...this.records },
    };
  }

  public emitState(): void {
    if (this.onStateChange) {
      this.onStateChange(this.getSnapshot());
    }
  }
}

export { pointInPropFootprint };
