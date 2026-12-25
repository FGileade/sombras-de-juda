import titleBannerUrl from './assets/title_banner.jpg';
import { HERO_DEFS } from './engine/heroes';
import { clamp, screenToWorld, worldToScreen } from './engine/iso';
import { IsometricRenderer } from './engine/renderer';
import { GameEngine } from './game/GameEngine';
import { buildAllLevels } from './levels';
import type { GameStateSnapshot, SkillSlot } from './types';
import './ui/styles.css';

const levels = buildAllLevels();
const renderer = new IsometricRenderer();

let showHelpModal = false;
let lastClickTime = 0;
let isPanning = false;
let panStartX = 0;
let panStartY = 0;
let camStartX = 0;
let camStartY = 0;
let isBoxSelecting = false;
let dragStartX = 0;
let dragStartY = 0;
const keysPressed = new Set<string>();

const appEl = document.getElementById('app')!;
appEl.innerHTML = `
  <div class="game-shell">
    <canvas id="game-canvas"></canvas>
    <div id="minimap-dock" class="hud-panel minimap-dock hidden">
      <canvas id="minimap-canvas" width="176" height="132"></canvas>
    </div>
    <div id="hud-root" class="hud-layer"></div>
    <div id="overlay-root"></div>
  </div>
`;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const hudRoot = document.getElementById('hud-root')!;
const overlayRoot = document.getElementById('overlay-root')!;
const minimapDock = document.getElementById('minimap-dock')!;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const minimapCtx = minimapCanvas.getContext('2d')!;

const engine = new GameEngine(levels, undefined, (snap) => {
  renderUI(snap);
});

minimapCanvas.addEventListener('click', (ev) => {
  if (engine.phase !== 'playing') return;
  const rect = minimapCanvas.getBoundingClientRect();
  const wx = ((ev.clientX - rect.left) / rect.width) * engine.currentLevel.width;
  const wy = ((ev.clientY - rect.top) / rect.height) * engine.currentLevel.height;
  engine.centerCameraOn(wx, wy);
});

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const autoZoom = clamp(Math.min(window.innerWidth / 1280, window.innerHeight / 780), 0.78, 1.08);
  if (engine.phase === 'title' || engine.phase === 'briefing') {
    engine.camera.zoom = autoZoom;
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function canvasToWorld(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const sx = (clientX - rect.left - rect.width * 0.5) / engine.camera.zoom + engine.camera.x;
  const sy = (clientY - rect.top - rect.height * 0.5) / engine.camera.zoom + engine.camera.y;
  return screenToWorld(sx, sy);
}

// ==================== POINTER INPUT ====================
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (engine.phase !== 'playing') return;
  const world = canvasToWorld(e.clientX, e.clientY);

  // Right-click: cancel armed skill OR toggle enemy vision cone pin OR pan drag
  if (e.button === 2) {
    if (engine.activeSkillSlot) {
      engine.activeSkillSlot = null;
      engine.emitState();
      return;
    }
    if (engine.toggleConePinAt(world)) {
      return;
    }
    isPanning = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    camStartX = engine.camera.x;
    camStartY = engine.camera.y;
    return;
  }

  // Middle-click: pan camera
  if (e.button === 1) {
    isPanning = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    camStartX = engine.camera.x;
    camStartY = engine.camera.y;
    return;
  }

  // Left-click: start potential box-select or direct command
  if (e.button === 0) {
    isBoxSelecting = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
  }
});

window.addEventListener('mousemove', (e) => {
  if (isPanning) {
    const dx = (e.clientX - panStartX) / engine.camera.zoom;
    const dy = (e.clientY - panStartY) / engine.camera.zoom;
    engine.camera.x = camStartX - dx;
    engine.camera.y = camStartY - dy;
    return;
  }

  if (isBoxSelecting) {
    const moved = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
    if (moved > 10 && !engine.activeSkillSlot) {
      engine.selectionBox = {
        x1: dragStartX,
        y1: dragStartY,
        x2: e.clientX,
        y2: e.clientY,
      };
    }
  }

  if (engine.phase === 'playing') {
    const world = canvasToWorld(e.clientX, e.clientY);
    engine.hoveredWorld = world;
    const en = engine.findEnemyAt(world, 0.85);
    engine.hoveredEnemyId = en ? en.id : null;
    const pr = engine.findInteractivePropAt(world, 0.9);
    engine.hoveredPropId = pr ? pr.id : null;
  }
});

window.addEventListener('mouseup', (e) => {
  if (isPanning && (e.button === 1 || e.button === 2)) {
    isPanning = false;
    return;
  }

  if (isBoxSelecting && e.button === 0) {
    isBoxSelecting = false;
    const box = engine.selectionBox;
    engine.selectionBox = null;

    if (box) {
      // Select all alive heroes inside box!
      const rect = canvas.getBoundingClientRect();
      const minX = Math.min(box.x1, box.x2);
      const maxX = Math.max(box.x1, box.x2);
      const minY = Math.min(box.y1, box.y2);
      const maxY = Math.max(box.y1, box.y2);

      let found = 0;
      for (const h of engine.heroes) {
        if (!h.alive) continue;
        const sp = worldToScreen(h.x, h.y, 0.3);
        const sx = (sp.x - engine.camera.x) * engine.camera.zoom + rect.width * 0.5;
        const sy = (sp.y - engine.camera.y) * engine.camera.zoom + rect.height * 0.5;
        if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
          found++;
        }
      }
      if (found > 0) {
        for (const h of engine.heroes) {
          if (!h.alive) continue;
          const sp = worldToScreen(h.x, h.y, 0.3);
          const sx = (sp.x - engine.camera.x) * engine.camera.zoom + rect.width * 0.5;
          const sy = (sp.y - engine.camera.y) * engine.camera.zoom + rect.height * 0.5;
          h.selected = sx >= minX && sx <= maxX && sy >= minY && sy <= maxY;
        }
        engine.sound.playSfx('select');
        engine.emitState();
      }
      return;
    }

    // Ignore clicks on UI panels
    if (e.target !== canvas) return;

    const now = performance.now();
    const isDouble = now - lastClickTime < 310;
    lastClickTime = now;
    const world = canvasToWorld(e.clientX, e.clientY);
    engine.handleWorldClick(world, isDouble, e.shiftKey);
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    engine.camera.zoom = clamp(engine.camera.zoom * factor, 0.65, 1.75);
  },
  { passive: false }
);

// ==================== KEYBOARD SHORTCUTS ====================
window.addEventListener('keydown', (e) => {
  keysPressed.add(e.key.toLowerCase());

  if (showHelpModal && e.key === 'Escape') {
    showHelpModal = false;
    renderUI(engine.getSnapshot());
    return;
  }

  if (engine.phase === 'briefing' && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    engine.startMissionFromBriefing();
    return;
  }

  if (engine.phase !== 'playing') return;

  switch (e.key.toLowerCase()) {
    case '1':
      engine.selectHeroByIndex(0, e.shiftKey);
      break;
    case '2':
      engine.selectHeroByIndex(1, e.shiftKey);
      break;
    case '3':
      engine.selectHeroByIndex(2, e.shiftKey);
      break;
    case '4':
      engine.selectHeroByIndex(3, e.shiftKey);
      break;
    case 'a':
      if (!e.ctrlKey && !e.metaKey) engine.selectAllHeroes();
      break;
    case 'tab': {
      e.preventDefault();
      const alive = engine.heroes.filter((h) => h.alive);
      if (alive.length > 0) {
        const curIdx = alive.findIndex((h) => h.selected);
        const next = alive[(curIdx + 1) % alive.length];
        engine.selectHeroById(next.id);
        engine.centerCameraOn(next.x, next.y);
      }
      break;
    }
    case 'c':
      engine.toggleCrouchSelected();
      break;
    case 'q':
      engine.activateSkillSlot('Q');
      break;
    case 'w':
      if (!e.ctrlKey) {
        // W triggers skill W when not panning? Let's keep WASD for camera ONLY with Arrow keys OR keep W for skill and Arrow/Drag/Edge for camera — wait: let's check!
        // In Desperados, Q/W/E are classic skills and Arrow keys / Right-drag / Middle-drag pan the camera! Let's make sure controls clearly state Arrow Keys / Right-drag for camera and Q/W/E for skills!
        engine.activateSkillSlot('W');
      }
      break;
    case 'e':
      engine.activateSkillSlot('E');
      break;
    case ' ':
      e.preventDefault();
      engine.toggleTacticalMode();
      break;
    case 'enter':
      if (engine.tacticalMode || engine.heroes.some((h) => h.plannedAction !== null)) {
        e.preventDefault();
        engine.executePlannedActions();
      }
      break;
    case 'backspace':
      engine.clearPlannedActions();
      break;
    case 'escape':
      if (engine.activeSkillSlot) {
        engine.activeSkillSlot = null;
        engine.emitState();
      } else if (engine.tacticalMode) {
        engine.toggleTacticalMode();
      }
      break;
    case 'v':
      engine.showAllCones = !engine.showAllCones;
      engine.emitState();
      break;
    case 'g':
      engine.dropCarriedBody();
      break;
    case 'f': {
      const hero = engine.getPrimaryHero();
      if (hero) engine.centerCameraOn(hero.x, hero.y);
      break;
    }
    case 'm':
      engine.sound.setMuted(!engine.sound.isMuted());
      engine.emitState();
      break;
    case 'r':
      if (!e.ctrlKey && !e.metaKey) engine.restartLevel();
      break;
    case 'f5':
      e.preventDefault();
      engine.quickSave();
      break;
    case 'f9':
      e.preventDefault();
      engine.quickLoad();
      break;
    case 'h':
      showHelpModal = !showHelpModal;
      renderUI(engine.getSnapshot());
      break;
  }
});

window.addEventListener('keyup', (e) => {
  keysPressed.delete(e.key.toLowerCase());
});

// ==================== UI RENDERING ====================
function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function calcGrade(snap: GameStateSnapshot): string {
  if (snap.stats.alarmsTriggered === 0 && snap.stats.timesSpotted === 0) return 'S (Sombra Perfeita)';
  if (snap.stats.alarmsTriggered === 0) return 'A (Estrategista Silencioso)';
  if (snap.stats.alarmsTriggered === 1) return 'B (Valente de Judá)';
  return 'C (Sobrevivente)';
}

function renderUI(snap: GameStateSnapshot): void {
  // 1) Toggle persistent minimap and render HUD only when not on title screen
  if (snap.phase === 'title') {
    hudRoot.innerHTML = '';
    minimapDock.classList.add('hidden');
  } else {
    minimapDock.classList.remove('hidden');
    renderHUD(snap);
  }

  // 2) Render Overlays (Title, Briefing, Victory, Defeat, Campaign Complete, Help)
  if (showHelpModal) {
    overlayRoot.innerHTML = renderHelpModal();
    bindOverlayEvents(snap);
    return;
  }

  if (snap.phase === 'title') {
    overlayRoot.innerHTML = renderTitleScreen(snap);
  } else if (snap.phase === 'briefing') {
    overlayRoot.innerHTML = renderBriefingModal(snap);
  } else if (snap.phase === 'victory') {
    overlayRoot.innerHTML = renderVictoryModal(snap, false);
  } else if (snap.phase === 'campaign_complete') {
    overlayRoot.innerHTML = renderVictoryModal(snap, true);
  } else if (snap.phase === 'defeat') {
    overlayRoot.innerHTML = renderDefeatModal(snap);
  } else {
    overlayRoot.innerHTML = '';
  }

  bindOverlayEvents(snap);
}

function renderTitleScreen(snap: GameStateSnapshot): string {
  const cards = levels
    .map((lvl, idx) => {
      const rec = snap.records[lvl.id];
      const badge = rec?.completed
        ? `<span class="mission-medal">★ ${rec.bestGrade}</span>`
        : '';
      return `
      <button class="mission-card" data-start-level="${idx}">
        <div class="mission-card-top">
          <div class="mission-card-num">Fase ${lvl.id}</div>
          ${badge}
        </div>
        <div class="mission-card-title">${lvl.title}</div>
        <div class="mission-card-ref">${lvl.scriptureRef}</div>
      </button>
    `;
    })
    .join('');

  return `
    <div class="title-screen" style="background-image: url('${titleBannerUrl}')">
      <div class="title-content">
        <div class="title-eyebrow">Estratégia Tática e Furtividade em Tempo Real • Câmera Isométrica 2D</div>
        <h1 class="title-heading">SOMBRAS DE JUDÁ</h1>
        <p class="title-sub">
          A Saga de Davi e os Valentes — Cinco operações furtivas fiéis às Escrituras
          de 1 e 2 Samuel, inspiradas no legado tático de <em>Desperados</em>.
        </p>
        <div class="title-actions">
          <button class="btn btn-primary" data-start-level="0">⚔ INICIAR CAMPANHA</button>
          <button class="btn" id="btn-open-help">📜 CONTROLES & GUIA TÁTICO</button>
        </div>
      </div>

      <div>
        <div class="title-eyebrow" style="position:relative;z-index:1;margin-bottom:8px;">
          Seleção Direta das 5 Fases da Campanha
        </div>
        <div class="mission-strip">${cards}</div>
      </div>
    </div>
  `;
}

function renderBriefingModal(snap: GameStateSnapshot): string {
  const squadHtml = snap.heroes
    .map((h) => {
      const def = HERO_DEFS[h.id];
      return `
        <div class="briefing-hero-chip">
          <img src="${def.portrait}" alt="${def.name}" />
          <div>
            <div style="font-family:Cinzel,serif;font-weight:700;font-size:13px;color:#fde68a;">${def.name}</div>
            <div style="font-size:11px;color:#b7a386;">${def.title}</div>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="overlay-screen">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-eyebrow">Fase ${snap.levelIndex + 1} de 5 • ${snap.scriptureRef}</div>
          <h2 class="modal-title">${snap.levelTitle}</h2>
          <div style="font-size:13px;color:#b7a386;margin-top:2px;">${snap.levelSubtitle}</div>
        </div>
        <div class="scripture-box">${snap.scriptureQuote}</div>
        <p class="modal-body-text">${snap.briefing}</p>
        <div class="tip-box">${snap.tacticalTip}</div>
        <div style="font-family:Cinzel,serif;font-size:12px;color:#e2b254;letter-spacing:0.1em;">ESQUADRÃO DESTA MISSÃO</div>
        <div class="briefing-squad">${squadHtml}</div>
        <div class="modal-footer">
          <button class="btn" id="btn-back-title">MENU PRINCIPAL</button>
          <button class="btn btn-primary" id="btn-begin-mission">INICIAR MISSÃO (ENTER)</button>
        </div>
      </div>
    </div>
  `;
}

function renderVictoryModal(snap: GameStateSnapshot, isFinal: boolean): string {
  return `
    <div class="overlay-screen">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-eyebrow">${isFinal ? 'Campanha Concluída • Glória a Judá!' : `Fase ${snap.levelIndex + 1} Concluída`}</div>
          <h2 class="modal-title">${isFinal ? 'A Honra do Ungido' : `Vitória em ${snap.levelTitle}!`}</h2>
        </div>
        <div class="scripture-box">${snap.scriptureQuote}</div>
        <div style="text-align:center;font-family:Cinzel,serif;font-size:18px;color:#4ade80;margin-bottom:8px;">
          Classificação: ${calcGrade(snap)}
        </div>
        <div class="stats-grid">
          <div class="stat-tile"><div class="stat-val">${formatTime(snap.stats.elapsedTime)}</div><div class="stat-lbl">Tempo</div></div>
          <div class="stat-tile"><div class="stat-val">${snap.stats.alarmsTriggered}</div><div class="stat-lbl">Alarmes</div></div>
          <div class="stat-tile"><div class="stat-val">${snap.stats.guardsNeutralized}</div><div class="stat-lbl">Neutralizados</div></div>
          <div class="stat-tile"><div class="stat-val">${snap.stats.bodiesHidden}</div><div class="stat-lbl">Ocultados</div></div>
          <div class="stat-tile"><div class="stat-val">${snap.stats.coordinatedExecutions}</div><div class="stat-lbl">Planos Táticos</div></div>
          <div class="stat-tile"><div class="stat-val">${snap.stats.timesSpotted}</div><div class="stat-lbl">Avistamentos</div></div>
        </div>
        <div class="modal-footer">
          <button class="btn" id="btn-back-title">SELEÇÃO DE FASES</button>
          <button class="btn" id="btn-retry-mission">JOGAR NOVAMENTE</button>
          ${
            isFinal
              ? ''
              : `<button class="btn btn-primary" id="btn-next-mission">PRÓXIMA FASE ➔</button>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderDefeatModal(snap: GameStateSnapshot): string {
  return `
    <div class="overlay-screen">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-eyebrow" style="color:#f87171;">Missão Fracassada • ${snap.levelTitle}</div>
          <h2 class="modal-title">Descobertos nas Sombras</h2>
        </div>
        <p class="modal-body-text" style="color:#fecaca;">${snap.defeatReason}</p>
        <div class="tip-box">
          Use o agachamento (C) para não deixar pegadas e ficar invisível na zona listrada, fixe cones e rotas com o botão direito e sincronize ataques no Modo Tático (ESPAÇO)!
        </div>
        <div class="modal-footer">
          <button class="btn" id="btn-back-title">MENU</button>
          ${snap.hasQuickSave ? `<button class="btn" id="btn-quick-load">CARREGAR F9</button>` : ''}
          <button class="btn btn-primary" id="btn-retry-mission">REINICIAR FASE (R)</button>
        </div>
      </div>
    </div>
  `;
}

function renderHelpModal(): string {
  return `
    <div class="overlay-screen">
      <div class="modal-card">
        <div class="modal-header">
          <div class="modal-eyebrow">Manual Tático • Sombras de Judá</div>
          <h2 class="modal-title">Controles e Mecânicas Furtivas</h2>
        </div>
        <div class="controls-grid">
          <div class="ctrl-row"><span>Mover / Interagir / Golpe (E)</span><span class="kbd">Clique Esq.</span></div>
          <div class="ctrl-row"><span>Correr (faz ruído e pegadas!)</span><span class="kbd">Duplo Clique</span></div>
          <div class="ctrl-row"><span>Fixar Cone + Rota / Mover Câmera</span><span class="kbd">Clique Dir.</span></div>
          <div class="ctrl-row"><span>Selecionar vários heróis</span><span class="kbd">Arrastar Caixa / A</span></div>
          <div class="ctrl-row"><span>Selecionar Herói 1–4 / Alternar</span><span class="kbd">1 2 3 4 / TAB</span></div>
          <div class="ctrl-row"><span>Agachar (sem pegadas, invisível na zona listrada)</span><span class="kbd">C</span></div>
          <div class="ctrl-row"><span>Habilidades do Herói</span><span class="kbd">Q • W • E</span></div>
          <div class="ctrl-row"><span>Modo Tático (Plano Coordenado)</span><span class="kbd">ESPAÇO</span></div>
          <div class="ctrl-row"><span>Executar Plano Sincronizado</span><span class="kbd">ENTER</span></div>
          <div class="ctrl-row"><span>Mostrar Todos os Cones</span><span class="kbd">V</span></div>
          <div class="ctrl-row"><span>Mover Câmera / Zoom / Focar</span><span class="kbd">Setas / Scroll / F</span></div>
          <div class="ctrl-row"><span>Soltar Corpo / Salvar / Carregar</span><span class="kbd">G / F5 / F9</span></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary" id="btn-close-help">FECHAR (ESC)</button>
        </div>
      </div>
    </div>
  `;
}

function renderHUD(snap: GameStateSnapshot): void {
  const statusClass = snap.alarmLevel >= 2 ? 'alarm' : snap.alarmLevel === 1 ? 'suspicious' : 'calm';
  const statusText =
    snap.alarmLevel >= 2
      ? 'ALARME ATIVO!'
      : snap.alarmLevel === 1
      ? 'GUARDAS EM ALERTA'
      : 'FURTIVO';

  const objectivesHtml = snap.objectives
    .map(
      (o) => `
      <li class="obj-item ${o.completed ? 'done' : ''} ${o.optional ? 'optional' : ''}">
        <span>${o.completed ? '✓' : o.optional ? '◇' : '◆'}</span>
        <span>${o.description}</span>
      </li>
    `
    )
    .join('');

  const heroCardsHtml = snap.heroes
    .map((h, i) => {
      const def = HERO_DEFS[h.id];
      const hpPct = Math.round((h.hp / h.maxHp) * 100);
      return `
        <div class="hero-card ${h.selected ? 'selected' : ''} ${h.alive ? '' : 'dead'}" data-select-hero="${i}">
          <span class="hero-hotkey">${i + 1}</span>
          ${h.plannedAction ? `<span class="hero-plan-badge">★</span>` : ''}
          <img src="${def.portrait}" alt="${def.name}" />
          <div class="hero-card-foot">
            <div class="hero-card-name">${def.name}</div>
            <div class="hp-track"><div class="hp-fill" style="width:${hpPct}%;background:${hpPct > 45 ? '#4ade80' : '#ef4444'}"></div></div>
          </div>
        </div>
      `;
    })
    .join('');

  const primary = snap.heroes.find((h) => h.id === snap.primaryHeroId) ?? snap.heroes[0];
  const primaryDef = HERO_DEFS[primary.id];
  const skillsHtml = (['Q', 'W', 'E'] as SkillSlot[])
    .map((slot) => {
      const sk = primaryDef.skills[slot];
      const cd = primary.cooldowns[slot];
      return `
        <button class="skill-btn ${snap.activeSkillSlot === slot ? 'active' : ''} ${cd > 0 ? 'cooldown' : ''}"
          data-skill-slot="${slot}" title="${sk.name}: ${sk.shortDesc}">
          <div class="skill-top">
            <span>${sk.icon}</span>
            <span class="skill-key">${slot}</span>
          </div>
          <div class="skill-name">${sk.name}</div>
          ${cd > 0 ? `<div class="skill-cd">${cd.toFixed(1)}s</div>` : ''}
        </button>
      `;
    })
    .join('');

  const dialogueHtml = snap.activeDialogue
    ? `<div class="dialogue-strip">
        <img src="${HERO_DEFS[snap.activeDialogue.heroId].portrait}" alt="${snap.activeDialogue.speaker}" />
        <div>
          <div class="dialogue-speaker">${snap.activeDialogue.speaker}</div>
          <div class="dialogue-text">“${snap.activeDialogue.text}”</div>
        </div>
      </div>`
    : '';

  const contextHtml = snap.contextHint
    ? `<div class="context-hint-bar">${snap.contextHint}</div>`
    : '';

  hudRoot.innerHTML = `
    <div class="hud-panel hud-top-left">
      <div class="hud-mission-title">
        <span>${snap.levelIndex + 1}. ${snap.levelTitle}</span>
        <span class="hud-mission-ref">${snap.scriptureRef}</span>
      </div>
      <ul class="obj-list">${objectivesHtml}</ul>
    </div>

    <div class="hud-top-center">
      <div class="status-pill ${statusClass}">
        <span class="status-dot"></span>
        <span>${statusText}</span>
        <span style="color:#b7a386;font-weight:500;">• ${formatTime(snap.stats.elapsedTime)}</span>
      </div>

      ${
        snap.tacticalMode
          ? `<div class="tactical-bar">
              <span style="font-family:Cinzel,serif;font-weight:700;color:#fde68a;font-size:13px;">
                ⏸ MODO TÁTICO (${snap.plannedCount} ${snap.plannedCount === 1 ? 'ordem' : 'ordens'})
              </span>
              <button class="btn btn-primary btn-sm" id="hud-exec-plan">▶ EXECUTAR (ENTER)</button>
              <button class="btn btn-sm" id="hud-clear-plan">LIMPAR</button>
              <button class="btn btn-sm" id="hud-exit-tactical">SAIR</button>
            </div>`
          : ''
      }

      ${
        snap.messageBanner
          ? `<div class="banner-toast ${snap.messageBanner.tone}">${snap.messageBanner.text}</div>`
          : ''
      }
    </div>

    <div class="hud-top-right">
      <div class="toolbar-row">
        <button class="btn btn-sm" id="hud-cones" title="Mostrar todos os cones de visão (V)">
          ${snap.showAllCones ? '👁 Cones ON' : '👁 Cones'}
        </button>
        <button class="btn btn-sm" id="hud-save" title="Salvamento Rápido (F5)">💾 F5</button>
        <button class="btn btn-sm" id="hud-load" title="Carregar Posição (F9)">↩ F9</button>
        <button class="btn btn-sm" id="hud-music" title="Ligar/Desligar Música">${snap.musicMuted ? '🎵✕' : '🎵'}</button>
        <button class="btn btn-sm" id="hud-mute" title="Mutar/Ativar Áudio Geral (M)">${snap.muted ? '🔇' : '🔊'}</button>
        <button class="btn btn-sm" id="hud-help" title="Controles (H)">?</button>
        <button class="btn btn-sm" id="hud-restart" title="Reiniciar Fase (R)">↻</button>
        <button class="btn btn-sm" id="hud-menu" title="Menu e Fases">☰</button>
      </div>
    </div>

    ${dialogueHtml}
    ${contextHtml}

    <div class="hud-bottom-dock">
      <div class="hud-bottom-left">
        ${heroCardsHtml}
        <button class="btn btn-sm" id="hud-select-all" title="Selecionar todos os heróis (A)" style="height:36px;">
          Todos (A)
        </button>
      </div>

      <div class="hud-panel hud-bottom-center">
        ${skillsHtml}
        <div class="hud-divider"></div>
        <button class="btn btn-sm ${primary.crouching ? 'btn-primary' : ''}" id="hud-crouch" title="Alternar Agachamento (C)">
          ${primary.crouching ? '⬇ Agachado (C)' : '⬆ Em Pé (C)'}
        </button>
        <button class="btn btn-sm ${snap.tacticalMode ? 'btn-primary' : ''}" id="hud-tactical" title="Modo Tático — Plano Coordenado (ESPAÇO)">
          ⏱ Plano Tático
        </button>
        ${
          snap.plannedCount > 0 && !snap.tacticalMode
            ? `<button class="btn btn-primary btn-sm" id="hud-exec-plan">▶ Executar (${snap.plannedCount})</button>`
            : ''
        }
      </div>
    </div>
  `;

  // Bind HUD buttons
  hudRoot.querySelectorAll<HTMLElement>('[data-select-hero]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      const idx = Number(el.dataset.selectHero);
      engine.selectHeroByIndex(idx, (ev as MouseEvent).shiftKey);
    });
  });

  hudRoot.querySelectorAll<HTMLElement>('[data-skill-slot]').forEach((el) => {
    el.addEventListener('click', () => {
      engine.activateSkillSlot(el.dataset.skillSlot as SkillSlot);
    });
  });

  document.getElementById('hud-select-all')?.addEventListener('click', () => engine.selectAllHeroes());
  document.getElementById('hud-crouch')?.addEventListener('click', () => engine.toggleCrouchSelected());
  document.getElementById('hud-tactical')?.addEventListener('click', () => engine.toggleTacticalMode());
  document.getElementById('hud-exec-plan')?.addEventListener('click', () => engine.executePlannedActions());
  document.getElementById('hud-clear-plan')?.addEventListener('click', () => engine.clearPlannedActions());
  document.getElementById('hud-exit-tactical')?.addEventListener('click', () => engine.toggleTacticalMode());
  document.getElementById('hud-cones')?.addEventListener('click', () => {
    engine.showAllCones = !engine.showAllCones;
    engine.emitState();
  });
  document.getElementById('hud-save')?.addEventListener('click', () => engine.quickSave());
  document.getElementById('hud-load')?.addEventListener('click', () => engine.quickLoad());
  document.getElementById('hud-music')?.addEventListener('click', () => {
    engine.sound.setMusicMuted(!engine.sound.isMusicMuted());
    engine.emitState();
  });
  document.getElementById('hud-mute')?.addEventListener('click', () => {
    engine.sound.setMuted(!engine.sound.isMuted());
    engine.emitState();
  });
  document.getElementById('hud-help')?.addEventListener('click', () => {
    showHelpModal = true;
    renderUI(engine.getSnapshot());
  });
  document.getElementById('hud-restart')?.addEventListener('click', () => engine.restartLevel());
  document.getElementById('hud-menu')?.addEventListener('click', () => {
    engine.phase = 'title';
    engine.sound.stopMusic();
    engine.emitState();
  });
}

function bindOverlayEvents(_snap: GameStateSnapshot): void {
  overlayRoot.querySelectorAll<HTMLElement>('[data-start-level]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.startLevel);
      engine.sound.init();
      engine.loadLevel(idx, 'briefing');
    });
  });

  document.getElementById('btn-open-help')?.addEventListener('click', () => {
    showHelpModal = true;
    renderUI(engine.getSnapshot());
  });
  document.getElementById('btn-close-help')?.addEventListener('click', () => {
    showHelpModal = false;
    renderUI(engine.getSnapshot());
  });
  document.getElementById('btn-begin-mission')?.addEventListener('click', () => {
    engine.startMissionFromBriefing();
  });
  document.getElementById('btn-back-title')?.addEventListener('click', () => {
    engine.phase = 'title';
    engine.sound.stopMusic();
    engine.emitState();
  });
  document.getElementById('btn-retry-mission')?.addEventListener('click', () => {
    engine.restartLevel();
  });
  document.getElementById('btn-next-mission')?.addEventListener('click', () => {
    engine.nextLevel();
  });
  document.getElementById('btn-quick-load')?.addEventListener('click', () => {
    engine.quickLoad();
  });
}

// ==================== MAIN LOOP ====================
let lastTs = performance.now();
let hudRefreshTimer = 0;

function frame(now: number): void {
  const dt = Math.min((now - lastTs) / 1000, 0.05);
  lastTs = now;

  // Smooth keyboard camera pan (Arrow keys)
  if (engine.phase === 'playing') {
    const panSpeed = 480 / engine.camera.zoom;
    if (keysPressed.has('arrowleft')) engine.camera.x -= panSpeed * dt;
    if (keysPressed.has('arrowright')) engine.camera.x += panSpeed * dt;
    if (keysPressed.has('arrowup')) engine.camera.y -= panSpeed * dt;
    if (keysPressed.has('arrowdown')) engine.camera.y += panSpeed * dt;
  }

  engine.update(dt);

  const renderData = engine.getRenderData();
  renderer.render(ctx, window.innerWidth, window.innerHeight, renderData);
  if (minimapCtx && minimapCanvas) {
    renderer.renderMinimap(minimapCtx, minimapCanvas.width, minimapCanvas.height, renderData);
  }

  // Refresh HUD timer/cooldowns smoothly at 5Hz during active play
  hudRefreshTimer += dt;
  if (engine.phase === 'playing' && hudRefreshTimer >= 0.2) {
    hudRefreshTimer = 0;
    renderHUD(engine.getSnapshot());
  }

  requestAnimationFrame(frame);
}

renderUI(engine.getSnapshot());
requestAnimationFrame(frame);
