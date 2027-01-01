/**
 * DIY Ball-Rolling Mechanism — Dark Industrial Earth-Gravity Sandbox
 *
 * Core systems:
 * - Calibrated Earth-scale physics (gravity.y = 3.8 @ 120Hz substeps, low air drag)
 * - Electrical Wiring (One-Shot & Toggle switches -> Conveyors, Ion Thrusters, Electromagnets)
 * - Real tension-only Ropes with catenary slack (Balls, Crates, Dominoes, Seesaws, and Fixed Anchors)
 * - Marquee box multi-select & group movement/duplication (including fixed rope anchors)
 * - Selectable procedural audio profiles (Tech Metal, Crisp, Heavy, Soft, Mute)
 * - Cross-device desktop & mobile touch controls (pinch-to-zoom, two-finger pan, collapsible mobile dock)
 */
(function () {
  'use strict';

  const { Engine, World, Bodies, Body, Constraint, Events } = Matter;
  const {
    PALETTE,
    BALL_MATERIALS,
    PART_CATEGORIES,
    PART_CATALOG,
    getCatalogItem,
    isWireSource,
    isWireTarget,
    isRopeAttachable,
    getWirePortPos,
    getItemBounds,
    createPhysicsForPart,
    drawPart,
    getPartIconSVG,
    hitTestItem,
    drawMetalBolt,
  } = window.WorkshopParts;

  const STORAGE_KEY = 'diy_ball_rolling_mechanism_saves_v2';
  const GRID_SIZE = 20;
  const EARTH_GRAVITY_Y = 3.8;

  // ==================== Application State ====================
  const state = {
    mode: 'build', // 'build' | 'run'
    tool: 'select', // 'select' | 'place' | 'wire' | 'rope'
    panMode: false, // toggleable 1-finger / left-click pan mode
    slowMo: false,
    gridSnap: true,

    // Camera
    cam: { x: 0, y: 0, zoom: 1.0 },
    isPanning: false,
    panStartMouse: { x: 0, y: 0 },
    panStartCam: { x: 0, y: 0 },

    // Multi-touch Pinch / Two-finger Pan
    activePointers: new Map(), // pointerId -> { x, y, pointerType }
    isPinching: false,
    pinchStartDist: 1,
    pinchStartZoom: 1,
    pinchAnchorWorld: { x: 0, y: 0 },
    suppressUntilAllUp: false,

    // Authored Blueprint Data
    items: [],
    wires: [], // { id, fromId, toId }
    ropes: [], // { id, a: { itemId, x, y }, b: { itemId, x, y }, length }

    // Selection & Active Tool State
    selectedIds: new Set(),
    selectedAnchors: new Set(), // keys: `${rope.id}:a` or `${rope.id}:b` for fixed anchors
    selectedWireId: null,
    selectedRopeId: null,
    placingType: null,

    // Interactive Dragging
    dragMode: null, // 'move' | 'move-group' | 'marquee' | 'resize-left' | 'resize-right' | 'resize-top' | 'rotate' | 'palette-drag' | 'wire-drag'
    dragPointerId: null,
    dragStartWorld: { x: 0, y: 0 },
    dragStartScreen: { x: 0, y: 0 },
    dragItemSnapshot: null,
    dragGroupSnapshot: null, // { primaryId, items: Map, anchors: Map, moved: boolean }
    marqueeStartWorld: { x: 0, y: 0 },
    marqueeEndWorld: { x: 0, y: 0 },
    marqueeAdditive: false,
    marqueeBaseIds: new Set(),
    marqueeBaseAnchors: new Set(),

    wireDragFromId: null,
    ropeStartEnd: null, // { itemId, x, y }
    hoverWorld: { x: -1000, y: -1000 },
    hoverInside: false,
    paletteDragType: null,

    // Undo / Redo
    undoStack: [],
    redoStack: [],

    // Runtime Simulation
    engine: null,
    physicsMap: new Map(),
    ropeRuntime: [],
    wallBodies: [],
    springCooldowns: new Map(),
    buttonCooldowns: new Map(),
    gravityInside: new Set(),
    goalCelebrated: false,

    // Visual Effects
    particles: [],
    trails: new Map(),
    timeSec: 0,
    simAccum: 0,

    // Mobile dock state
    dockCollapsedBeforeRun: false,
  };

  let idCounter = 1;
  function nextId(prefix = 'part') {
    return `${prefix}_${Date.now()}_${idCounter++}`;
  }

  // ==================== DOM References ====================
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const stageWrap = document.getElementById('stage-wrap');
  const sidebar = document.getElementById('sidebar');
  const btnToggleDock = document.getElementById('btn-toggle-dock');
  const paletteList = document.getElementById('palette-list');

  const btnPlay = document.getElementById('btn-play');
  const playIcon = document.getElementById('play-icon');
  const playLabel = document.getElementById('play-label');
  const btnReset = document.getElementById('btn-reset');
  const btnSlowmo = document.getElementById('btn-slowmo');
  const btnWireTool = document.getElementById('btn-wire-tool');
  const btnRopeTool = document.getElementById('btn-rope-tool');
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');
  const btnGrid = document.getElementById('btn-grid');
  const selectSound = document.getElementById('select-sound');
  const soundIcon = document.getElementById('sound-icon');
  const soundPickerEl = selectSound ? selectSound.closest('.sound-picker') : null;
  const btnClear = document.getElementById('btn-clear');
  const modePill = document.getElementById('mode-pill');
  const emptyHint = document.getElementById('empty-hint');
  const celebrationBanner = document.getElementById('celebration-banner');
  const placeHint = document.getElementById('place-hint');

  const btnPanMode = document.getElementById('btn-pan-mode');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomReset = document.getElementById('btn-zoom-reset');

  // Inspector
  const inspectorEl = document.getElementById('inspector');
  const inspNameEl = document.getElementById('insp-name');
  const inspControlsEl = document.getElementById('insp-controls');
  const inspDupBtn = document.getElementById('insp-dup');
  const inspDelBtn = document.getElementById('insp-del');

  // Save Modal
  const saveModal = document.getElementById('save-modal');
  const btnSaveModal = document.getElementById('btn-save-modal');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const saveNameInput = document.getElementById('save-name-input');
  const btnSaveSlot = document.getElementById('btn-save-slot');
  const savedSlotsEl = document.getElementById('saved-slots');
  const btnExportJson = document.getElementById('btn-export-json');
  const inputImportJson = document.getElementById('input-import-json');

  // ==================== Canvas Sizing & Camera ====================
  let viewW = 1000;
  let viewH = 640;
  let dpr = 1;

  function resizeCanvas() {
    const rect = stageWrap.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = Math.max(240, Math.floor(rect.width));
    viewH = Math.max(180, Math.floor(rect.height));
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function screenToWorld(sx, sy) {
    return {
      x: sx / state.cam.zoom + state.cam.x,
      y: sy / state.cam.zoom + state.cam.y,
    };
  }

  function getPointerCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      sx,
      sy,
      inside: sx >= 0 && sx <= viewW && sy >= 0 && sy <= viewH,
      world: screenToWorld(sx, sy),
    };
  }

  function setZoom(nextZoom, anchorSx = viewW / 2, anchorSy = viewH / 2) {
    const clamped = Math.max(0.45, Math.min(2.2, Math.round(nextZoom * 20) / 20));
    const before = screenToWorld(anchorSx, anchorSy);
    state.cam.zoom = clamped;
    state.cam.x = before.x - anchorSx / clamped;
    state.cam.y = before.y - anchorSy / clamped;
    btnZoomReset.textContent = `${Math.round(clamped * 100)}%`;
  }

  function resetCamera() {
    state.cam.x = 0;
    state.cam.y = 0;
    state.cam.zoom = 1.0;
    btnZoomReset.textContent = '100%';
  }

  // ==================== Blueprint Snapshot / Undo / Redo ====================
  function snapshotBlueprint() {
    return {
      items: state.items.map((it) => ({ ...it })),
      wires: state.wires.map((w) => ({ ...w })),
      ropes: state.ropes.map((r) => ({ id: r.id, a: { ...r.a }, b: { ...r.b }, length: r.length })),
    };
  }

  function restoreBlueprint(snap) {
    // Filter out removed/unknown part types (e.g. legacy saves with pendulum)
    state.items = (snap.items || [])
      .filter((it) => it && getCatalogItem(it.type))
      .map((it) => ({ ...it }));
    const validIds = new Set(state.items.map((it) => it.id));
    state.wires = (snap.wires || [])
      .filter((w) => validIds.has(w.fromId) && validIds.has(w.toId))
      .map((w) => ({ ...w }));
    state.ropes = (snap.ropes || [])
      .filter((r) => (!r.a.itemId || validIds.has(r.a.itemId)) && (!r.b.itemId || validIds.has(r.b.itemId)))
      .map((r) => ({ id: r.id, a: { ...r.a }, b: { ...r.b }, length: r.length }));
    updateEmptyHint();
  }

  function pushUndo() {
    state.undoStack.push(snapshotBlueprint());
    if (state.undoStack.length > 50) state.undoStack.shift();
    state.redoStack = [];
    updateUndoButtons();
  }

  function undo() {
    if (state.mode !== 'build' || state.undoStack.length === 0) return;
    state.redoStack.push(snapshotBlueprint());
    restoreBlueprint(state.undoStack.pop());
    clearSelection();
    updateUndoButtons();
    window.SoundEngine.playUiTick(380);
  }

  function redo() {
    if (state.mode !== 'build' || state.redoStack.length === 0) return;
    state.undoStack.push(snapshotBlueprint());
    restoreBlueprint(state.redoStack.pop());
    clearSelection();
    updateUndoButtons();
    window.SoundEngine.playUiTick(520);
  }

  function updateUndoButtons() {
    btnUndo.disabled = state.mode !== 'build' || state.undoStack.length === 0;
    btnRedo.disabled = state.mode !== 'build' || state.redoStack.length === 0;
  }

  function updateEmptyHint() {
    emptyHint.classList.toggle('hidden', state.items.length > 0 || state.mode === 'run');
  }

  // ==================== Selection Helpers ====================
  function getItemById(id) {
    return state.items.find((it) => it.id === id) || null;
  }

  function getSelectedItems() {
    if (state.selectedIds.size === 0) return [];
    return state.items.filter((it) => state.selectedIds.has(it.id));
  }

  /** Returns the single selected item only when exactly 1 item (and no extra fixed anchors) is selected */
  function getSingleSelectedItem() {
    if (state.selectedIds.size !== 1 || state.selectedAnchors.size > 0) return null;
    const onlyId = state.selectedIds.values().next().value;
    return getItemById(onlyId);
  }

  function hasMultiSelection() {
    return state.selectedIds.size > 1 || state.selectedAnchors.size > 0;
  }

  function getSelectedWire() {
    return state.selectedWireId ? state.wires.find((w) => w.id === state.selectedWireId) || null : null;
  }

  function getSelectedRope() {
    return state.selectedRopeId ? state.ropes.find((r) => r.id === state.selectedRopeId) || null : null;
  }

  function anchorKey(ropeId, endKey) {
    return `${ropeId}:${endKey}`;
  }

  function resolveAnchorKey(key) {
    const idx = key.lastIndexOf(':');
    if (idx < 0) return null;
    const ropeId = key.slice(0, idx);
    const endKey = key.slice(idx + 1);
    const rope = state.ropes.find((r) => r.id === ropeId);
    if (!rope || !rope[endKey] || rope[endKey].itemId) return null;
    return { rope, endKey, end: rope[endKey] };
  }

  function clearSelection() {
    state.selectedIds.clear();
    state.selectedAnchors.clear();
    state.selectedWireId = null;
    state.selectedRopeId = null;
    renderInspector();
  }

  function selectSingleItem(itemId) {
    state.selectedIds.clear();
    state.selectedAnchors.clear();
    state.selectedWireId = null;
    state.selectedRopeId = null;
    if (itemId) state.selectedIds.add(itemId);
    renderInspector();
  }

  function getGroupBounds() {
    const items = getSelectedItems();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const it of items) {
      const b = getItemBounds(it);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }

    state.selectedAnchors.forEach((key) => {
      const info = resolveAnchorKey(key);
      if (!info) return;
      const p = info.end;
      if (p.x - 10 < minX) minX = p.x - 10;
      if (p.y - 10 < minY) minY = p.y - 10;
      if (p.x + 10 > maxX) maxX = p.x + 10;
      if (p.y + 10 > maxY) maxY = p.y + 10;
    });

    if (!isFinite(minX)) return null;
    return { minX, minY, maxX, maxY };
  }

  function snapVal(v) {
    return state.gridSnap ? Math.round(v / GRID_SIZE) * GRID_SIZE : Math.round(v);
  }

  function createItemAt(type, wx, wy) {
    const cat = getCatalogItem(type);
    if (!cat) return null;
    return {
      id: nextId('part'),
      type,
      x: snapVal(wx),
      y: snapVal(wy),
      ...cat.defaults(),
    };
  }

  /** Resolve a rope endpoint position in Build or Run mode */
  function getRopeEndPos(end) {
    if (!end.itemId) return { x: end.x, y: end.y };
    if (state.mode === 'run') {
      const entry = state.physicsMap.get(end.itemId);
      if (entry && entry.mainBody) {
        return { x: entry.mainBody.position.x, y: entry.mainBody.position.y };
      }
    }
    const it = getItemById(end.itemId);
    return it ? { x: it.x, y: it.y } : { x: end.x, y: end.y };
  }

  /** Keep rope rest lengths synchronized when moving a single item */
  function syncRopesForItem(itemId) {
    for (const rope of state.ropes) {
      if (rope.a.itemId === itemId || rope.b.itemId === itemId) {
        const pa = getRopeEndPos(rope.a);
        const pb = getRopeEndPos(rope.b);
        rope.length = Math.max(24, Math.round(Math.hypot(pb.x - pa.x, pb.y - pa.y)));
      }
    }
  }

  /** Update rope rest lengths only when exactly ONE end moved during a group move */
  function syncRopesForGroupMove(movedItemIds, movedAnchorKeys) {
    for (const rope of state.ropes) {
      const aMoved = rope.a.itemId ? movedItemIds.has(rope.a.itemId) : movedAnchorKeys.has(anchorKey(rope.id, 'a'));
      const bMoved = rope.b.itemId ? movedItemIds.has(rope.b.itemId) : movedAnchorKeys.has(anchorKey(rope.id, 'b'));
      if (aMoved !== bMoved) {
        const pa = getRopeEndPos(rope.a);
        const pb = getRopeEndPos(rope.b);
        rope.length = Math.max(24, Math.round(Math.hypot(pb.x - pa.x, pb.y - pa.y)));
      }
    }
  }

  /** Distance from point (px, py) to quadratic Bezier curve */
  function distToQuadBezier(px, py, x0, y0, cx, cy, x1, y1) {
    let best = Infinity;
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const bx = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const by = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      const d = Math.hypot(px - bx, py - by);
      if (d < best) best = d;
    }
    return best;
  }

  function getWireControlPoint(p1, p2) {
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    return { x: mx, y: my + Math.min(70, dist * 0.22) };
  }

  function hitTestWires(wx, wy, isTouch = false) {
    const thresh = (isTouch ? 18 : 10) / state.cam.zoom;
    for (let i = state.wires.length - 1; i >= 0; i--) {
      const w = state.wires[i];
      const from = getItemById(w.fromId);
      const to = getItemById(w.toId);
      if (!from || !to) continue;
      const p1 = getWirePortPos(from);
      const p2 = getWirePortPos(to);
      const cp = getWireControlPoint(p1, p2);
      if (distToQuadBezier(wx, wy, p1.x, p1.y, cp.x, cp.y, p2.x, p2.y) <= thresh) {
        return w;
      }
    }
    return null;
  }

  function hitTestRopes(wx, wy, isTouch = false) {
    const thresh = (isTouch ? 18 : 10) / state.cam.zoom;
    for (let i = state.ropes.length - 1; i >= 0; i--) {
      const r = state.ropes[i];
      const p1 = getRopeEndPos(r.a);
      const p2 = getRopeEndPos(r.b);
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      if (distToQuadBezier(wx, wy, p1.x, p1.y, mx, my, p2.x, p2.y) <= thresh) {
        return r;
      }
    }
    return null;
  }

  function hitTestFixedAnchors(wx, wy, isTouch = false) {
    const thresh = (isTouch ? 20 : 12) / state.cam.zoom;
    for (let i = state.ropes.length - 1; i >= 0; i--) {
      const r = state.ropes[i];
      if (!r.a.itemId && Math.hypot(wx - r.a.x, wy - r.a.y) <= thresh) {
        return anchorKey(r.id, 'a');
      }
      if (!r.b.itemId && Math.hypot(wx - r.b.x, wy - r.b.y) <= thresh) {
        return anchorKey(r.id, 'b');
      }
    }
    return null;
  }

  // ==================== Active Build Tool Switching ====================
  function setPanMode(enabled) {
    state.panMode = !!enabled;
    if (btnPanMode) btnPanMode.classList.toggle('active', state.panMode);
    if (state.panMode) {
      if (state.tool !== 'select') setActiveTool('select');
      canvas.style.cursor = 'grab';
    } else if (state.tool === 'select') {
      canvas.style.cursor = 'default';
    }
  }

  function setActiveTool(tool, placeType = null) {
    state.tool = tool;
    state.placingType = tool === 'place' ? placeType : null;
    state.wireDragFromId = null;
    state.ropeStartEnd = null;

    if (tool !== 'select') {
      if (state.panMode) setPanMode(false);
      clearSelection();
    }

    btnWireTool.classList.toggle('active', tool === 'wire');
    btnRopeTool.classList.toggle('active', tool === 'rope');
    document.querySelectorAll('.part-card').forEach((el) => {
      el.classList.toggle('active', tool === 'place' && el.dataset.type === placeType);
    });

    placeHint.classList.remove('hidden', 'wire-mode', 'rope-mode');
    if (tool === 'place') {
      const cat = getCatalogItem(placeType);
      placeHint.innerHTML = `Tap / click canvas to place <strong>${cat ? cat.name : ''}</strong> · <kbd>Esc</kbd> to cancel`;
      canvas.style.cursor = 'crosshair';
    } else if (tool === 'wire') {
      placeHint.classList.add('wire-mode');
      placeHint.innerHTML = `⚡ Drag from a <strong>Button</strong> to a <strong>Conveyor / Thruster / Magnet</strong> · Tap wire to delete`;
      canvas.style.cursor = 'crosshair';
    } else if (tool === 'rope') {
      placeHint.classList.add('rope-mode');
      placeHint.innerHTML = `➰ Tap a <strong>Ball / Crate / Domino / Seesaw</strong> or empty space (anchor) for Point A, then Point B`;
      canvas.style.cursor = 'crosshair';
    } else {
      placeHint.classList.add('hidden');
      canvas.style.cursor = state.panMode ? 'grab' : 'default';
    }
  }

  // ==================== Sound Profile UI ====================
  function syncSoundUI() {
    const profile = window.SoundEngine.getProfile();
    if (selectSound) selectSound.value = profile;
    const muted = profile === 'mute';
    if (soundIcon) soundIcon.textContent = muted ? '🔇' : '🔊';
    if (soundPickerEl) soundPickerEl.classList.toggle('muted', muted);
  }

  if (selectSound) {
    selectSound.addEventListener('change', () => {
      const next = window.SoundEngine.setProfile(selectSound.value);
      syncSoundUI();
      if (next !== 'mute') {
        window.SoundEngine.playProfilePreview();
      }
    });
  }

  if (soundIcon) {
    soundIcon.addEventListener('click', () => {
      const next = window.SoundEngine.toggleMute();
      syncSoundUI();
      if (next !== 'mute') {
        window.SoundEngine.playUiTick(540);
      }
    });
  }

  // Unlock Web Audio cleanly on first touch/click (iOS / Android)
  window.addEventListener('pointerdown', () => {
    window.SoundEngine.unlock();
  }, { passive: true });

  // ==================== Palette UI ====================
  function buildPalette() {
    paletteList.innerHTML = '';
    PART_CATEGORIES.forEach((cat) => {
      const partsInCat = PART_CATALOG.filter((p) => p.category === cat.id);
      if (!partsInCat.length) return;

      const section = document.createElement('div');
      section.className = 'palette-section';

      const heading = document.createElement('div');
      heading.className = 'palette-cat-label';
      heading.textContent = cat.label;
      section.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'palette-grid';

      partsInCat.forEach((part) => {
        const card = document.createElement('div');
        card.className = 'part-card';
        card.dataset.type = part.type;
        card.innerHTML = `
          <div class="part-preview">${getPartIconSVG(part.type)}</div>
          <div class="part-name">${part.name}</div>
        `;

        // On desktop mouse/pen, allow immediate drag-and-drop onto canvas
        card.addEventListener('pointerdown', (e) => {
          card._lastPointerType = e.pointerType || 'mouse';
          if (state.mode !== 'build') return;
          if (e.pointerType === 'touch') return; // Touch uses tap-to-place so dock scrolling remains smooth
          e.preventDefault();
          window.SoundEngine.playUiTick(560);
          state.paletteDragType = part.type;
          state.dragMode = 'palette-drag';
          state.dragStartScreen = { x: e.clientX, y: e.clientY };
          const ptr = getPointerCanvas(e.clientX, e.clientY);
          state.hoverWorld = ptr.world;
          state.hoverInside = ptr.inside;
        });

        // On touch devices, tapping a card toggles stamp placement cleanly without interfering with dock scrolling
        card.addEventListener('click', () => {
          if (state.mode !== 'build') return;
          if (card._lastPointerType !== 'touch') return;
          window.SoundEngine.playUiTick(560);
          if (state.tool === 'place' && state.placingType === part.type) {
            setActiveTool('select');
          } else {
            setActiveTool('place', part.type);
          }
        });

        grid.appendChild(card);
      });

      section.appendChild(grid);
      paletteList.appendChild(section);
    });
  }

  // ==================== Mobile Dock Toggle ====================
  function setDockCollapsed(collapsed) {
    if (!sidebar) return;
    sidebar.classList.toggle('collapsed', !!collapsed);
    if (btnToggleDock) btnToggleDock.textContent = collapsed ? '▴' : '▾';
    requestAnimationFrame(resizeCanvas);
  }

  if (btnToggleDock) {
    btnToggleDock.addEventListener('click', () => {
      const next = !sidebar.classList.contains('collapsed');
      setDockCollapsed(next);
      window.SoundEngine.playUiTick(next ? 420 : 560);
    });
  }

  // ==================== Inspector UI ====================
  function renderInspector() {
    if (state.mode !== 'build') {
      inspectorEl.classList.add('hidden');
      return;
    }

    // Selected Wire Inspector
    const wire = getSelectedWire();
    if (wire) {
      inspNameEl.textContent = 'ELECTRICAL WIRE';
      inspControlsEl.innerHTML = `<span class="insp-field">Connects switch signal to powered device</span>`;
      inspDupBtn.classList.add('hidden');
      inspDelBtn.classList.remove('hidden');
      inspectorEl.classList.remove('hidden');
      return;
    }

    // Selected Rope Inspector
    const rope = getSelectedRope();
    if (rope) {
      inspNameEl.textContent = 'TENSION ROPE';
      inspControlsEl.innerHTML = '';
      const minLen = Math.max(24, Math.round(Math.hypot(
        getRopeEndPos(rope.b).x - getRopeEndPos(rope.a).x,
        getRopeEndPos(rope.b).y - getRopeEndPos(rope.a).y
      )));
      const maxLen = Math.max(minLen + 160, 420);
      const wrap = document.createElement('label');
      wrap.className = 'insp-field';
      wrap.innerHTML = `Length <input type="range" min="${minLen}" max="${maxLen}" value="${Math.round(rope.length)}"> <span class="insp-val">${Math.round(rope.length)}px</span>`;
      const rng = wrap.querySelector('input');
      const val = wrap.querySelector('.insp-val');
      rng.addEventListener('pointerdown', () => pushUndo());
      rng.addEventListener('input', () => {
        rope.length = Number(rng.value);
        val.textContent = `${Math.round(rope.length)}px`;
      });
      inspControlsEl.appendChild(wrap);
      inspDupBtn.classList.add('hidden');
      inspDelBtn.classList.remove('hidden');
      inspectorEl.classList.remove('hidden');
      return;
    }

    // Multi-Selection Group / Anchor Inspector
    if (hasMultiSelection()) {
      const count = state.selectedIds.size;
      const anchorCount = state.selectedAnchors.size;
      if (count === 0 && anchorCount > 0) {
        inspNameEl.textContent = anchorCount === 1 ? 'ROPE ANCHOR' : `ROPE ANCHORS (${anchorCount})`;
        inspControlsEl.innerHTML = `<span class="insp-field">Drag anchor to reposition pivot</span>`;
        inspDupBtn.classList.add('hidden');
        inspDelBtn.classList.add('hidden');
      } else {
        inspNameEl.textContent = anchorCount > 0 ? `GROUP (${count} + ${anchorCount} ANCHOR)` : `GROUP (${count} PARTS)`;
        inspControlsEl.innerHTML = `<span class="insp-field">Drag selection to move together</span>`;
        inspDupBtn.classList.remove('hidden');
        inspDelBtn.classList.remove('hidden');
      }
      inspectorEl.classList.remove('hidden');
      return;
    }

    inspDelBtn.classList.remove('hidden');
    const item = getSingleSelectedItem();
    if (!item) {
      inspectorEl.classList.add('hidden');
      return;
    }

    inspDupBtn.classList.remove('hidden');
    const cat = getCatalogItem(item.type);
    inspNameEl.textContent = cat ? cat.name : item.type;
    inspControlsEl.innerHTML = '';

    // Angle slider
    if (cat && cat.rotatable) {
      const deg = Math.round(((item.angle || 0) * 180) / Math.PI);
      const wrap = document.createElement('label');
      wrap.className = 'insp-field';
      wrap.innerHTML = `Angle <input type="range" min="-180" max="180" value="${deg}"> <span class="insp-val">${deg}°</span>`;
      const range = wrap.querySelector('input');
      const valSpan = wrap.querySelector('.insp-val');
      range.addEventListener('pointerdown', () => pushUndo());
      range.addEventListener('input', () => {
        const d = Number(range.value);
        item.angle = (d * Math.PI) / 180;
        valSpan.textContent = `${d}°`;
      });
      inspControlsEl.appendChild(wrap);
    }

    // Width slider
    if (cat && cat.resizable === 'width') {
      const wrap = document.createElement('label');
      wrap.className = 'insp-field';
      wrap.innerHTML = `Length <input type="range" min="${cat.minWidth}" max="${cat.maxWidth}" value="${Math.round(item.width)}"> <span class="insp-val">${Math.round(item.width)}</span>`;
      const range = wrap.querySelector('input');
      const valSpan = wrap.querySelector('.insp-val');
      range.addEventListener('pointerdown', () => pushUndo());
      range.addEventListener('input', () => {
        item.width = Number(range.value);
        valSpan.textContent = `${Math.round(item.width)}`;
      });
      inspControlsEl.appendChild(wrap);
    }

    // Height slider
    if (cat && cat.resizable === 'height') {
      const wrap = document.createElement('label');
      wrap.className = 'insp-field';
      wrap.innerHTML = `Height <input type="range" min="${cat.minHeight}" max="${cat.maxHeight}" value="${Math.round(item.height)}"> <span class="insp-val">${Math.round(item.height)}</span>`;
      const range = wrap.querySelector('input');
      const valSpan = wrap.querySelector('.insp-val');
      range.addEventListener('pointerdown', () => pushUndo());
      range.addEventListener('input', () => {
        item.height = Number(range.value);
        valSpan.textContent = `${Math.round(item.height)}`;
      });
      inspControlsEl.appendChild(wrap);
    }

    // Ball controls
    if (item.type === 'ball') {
      const segWrap = document.createElement('div');
      segWrap.className = 'insp-field';
      segWrap.innerHTML = 'Material ';
      const seg = document.createElement('div');
      seg.className = 'insp-seg';
      Object.entries(BALL_MATERIALS).forEach(([key, mat]) => {
        const b = document.createElement('button');
        b.textContent = mat.label;
        b.className = (item.material || 'steel') === key ? (key === 'rubber' ? 'active-red' : 'active') : '';
        b.addEventListener('click', () => {
          pushUndo();
          item.material = key;
          renderInspector();
          window.SoundEngine.playUiTick(560);
        });
        seg.appendChild(b);
      });
      segWrap.appendChild(seg);
      inspControlsEl.appendChild(segWrap);

      const rWrap = document.createElement('label');
      rWrap.className = 'insp-field';
      rWrap.innerHTML = `Radius <input type="range" min="11" max="28" value="${Math.round(item.radius)}"> <span class="insp-val">${Math.round(item.radius)}</span>`;
      const rInput = rWrap.querySelector('input');
      const rVal = rWrap.querySelector('.insp-val');
      rInput.addEventListener('pointerdown', () => pushUndo());
      rInput.addEventListener('input', () => {
        item.radius = Number(rInput.value);
        rVal.textContent = `${Math.round(item.radius)}`;
      });
      inspControlsEl.appendChild(rWrap);
    }

    // Crate controls
    if (item.type === 'crate') {
      const sWrap = document.createElement('label');
      sWrap.className = 'insp-field';
      sWrap.innerHTML = `Size <input type="range" min="26" max="68" value="${Math.round(item.width)}"> <span class="insp-val">${Math.round(item.width)}</span>`;
      const sInput = sWrap.querySelector('input');
      const sVal = sWrap.querySelector('.insp-val');
      sInput.addEventListener('pointerdown', () => pushUndo());
      sInput.addEventListener('input', () => {
        const v = Number(sInput.value);
        item.width = v;
        item.height = v;
        sVal.textContent = `${v}`;
      });
      inspControlsEl.appendChild(sWrap);
    }

    // Spring controls
    if (item.type === 'spring') {
      const pWrap = document.createElement('label');
      pWrap.className = 'insp-field';
      pWrap.innerHTML = `Impulse <input type="range" min="10" max="38" step="1" value="${item.power}"> <span class="insp-val">${item.power}</span>`;
      const pInput = pWrap.querySelector('input');
      const pVal = pWrap.querySelector('.insp-val');
      pInput.addEventListener('pointerdown', () => pushUndo());
      pInput.addEventListener('input', () => {
        item.power = Number(pInput.value);
        pVal.textContent = `${item.power}`;
      });
      inspControlsEl.appendChild(pWrap);
    }

    // Conveyor controls
    if (item.type === 'conveyor') {
      const dirWrap = document.createElement('div');
      dirWrap.className = 'insp-field';
      dirWrap.innerHTML = 'Dir ';
      const seg = document.createElement('div');
      seg.className = 'insp-seg';
      [
        { dir: -1, label: '◀ Left' },
        { dir: 1, label: 'Right ▶' },
      ].forEach((opt) => {
        const b = document.createElement('button');
        b.textContent = opt.label;
        b.className = (item.dir || 1) === opt.dir ? (opt.dir < 0 ? 'active-red' : 'active') : '';
        b.addEventListener('click', () => {
          pushUndo();
          item.dir = opt.dir;
          renderInspector();
          window.SoundEngine.playUiTick(520);
        });
        seg.appendChild(b);
      });
      dirWrap.appendChild(seg);
      inspControlsEl.appendChild(dirWrap);

      const sWrap = document.createElement('label');
      sWrap.className = 'insp-field';
      sWrap.innerHTML = `Speed <input type="range" min="3" max="20" step="0.5" value="${item.speed}"> <span class="insp-val">${item.speed}</span>`;
      const sInput = sWrap.querySelector('input');
      const sVal = sWrap.querySelector('.insp-val');
      sInput.addEventListener('pointerdown', () => pushUndo());
      sInput.addEventListener('input', () => {
        item.speed = Number(sInput.value);
        sVal.textContent = `${item.speed}`;
      });
      inspControlsEl.appendChild(sWrap);
    }

    // Ion Thruster / Gravity controls
    if (item.type === 'gravity') {
      const pWrap = document.createElement('label');
      pWrap.className = 'insp-field';
      pWrap.innerHTML = `Thrust <input type="range" min="0.6" max="2.8" step="0.1" value="${item.power}"> <span class="insp-val">${item.power.toFixed(1)}</span>`;
      const pInput = pWrap.querySelector('input');
      const pVal = pWrap.querySelector('.insp-val');
      pInput.addEventListener('pointerdown', () => pushUndo());
      pInput.addEventListener('input', () => {
        item.power = Number(pInput.value);
        pVal.textContent = `${item.power.toFixed(1)}`;
      });
      inspControlsEl.appendChild(pWrap);
    }

    // Magnet controls
    if (item.type === 'magnet') {
      const pWrap = document.createElement('div');
      pWrap.className = 'insp-field';
      pWrap.innerHTML = 'Mode ';
      const seg = document.createElement('div');
      seg.className = 'insp-seg';
      [
        { pol: 1, label: 'Attract (N)' },
        { pol: -1, label: 'Repel (S)' },
      ].forEach((opt) => {
        const b = document.createElement('button');
        b.textContent = opt.label;
        b.className = (item.polarity || 1) === opt.pol ? (opt.pol < 0 ? 'active-red' : 'active') : '';
        b.addEventListener('click', () => {
          pushUndo();
          item.polarity = opt.pol;
          renderInspector();
          window.SoundEngine.playUiTick(520);
        });
        seg.appendChild(b);
      });
      pWrap.appendChild(seg);
      inspControlsEl.appendChild(pWrap);

      const rngWrap = document.createElement('label');
      rngWrap.className = 'insp-field';
      rngWrap.innerHTML = `Range <input type="range" min="80" max="280" value="${Math.round(item.range)}"> <span class="insp-val">${Math.round(item.range)}</span>`;
      const rngIn = rngWrap.querySelector('input');
      const rngVal = rngWrap.querySelector('.insp-val');
      rngIn.addEventListener('pointerdown', () => pushUndo());
      rngIn.addEventListener('input', () => {
        item.range = Number(rngIn.value);
        rngVal.textContent = `${Math.round(item.range)}`;
      });
      inspControlsEl.appendChild(rngWrap);

      const strWrap = document.createElement('label');
      strWrap.className = 'insp-field';
      strWrap.innerHTML = `Force <input type="range" min="0.4" max="2.6" step="0.1" value="${item.strength}"> <span class="insp-val">${item.strength.toFixed(1)}</span>`;
      const strIn = strWrap.querySelector('input');
      const strVal = strWrap.querySelector('.insp-val');
      strIn.addEventListener('pointerdown', () => pushUndo());
      strIn.addEventListener('input', () => {
        item.strength = Number(strIn.value);
        strVal.textContent = `${item.strength.toFixed(1)}`;
      });
      inspControlsEl.appendChild(strWrap);
    }

    // Powered device wired-initial-state option
    if (isWireTarget(item.type)) {
      const incoming = state.wires.filter((w) => w.toId === item.id);
      if (incoming.length > 0) {
        const initWrap = document.createElement('div');
        initWrap.className = 'insp-field';
        initWrap.innerHTML = `Wired (${incoming.length}) · Start `;
        const seg = document.createElement('div');
        seg.className = 'insp-seg';
        [
          { val: false, label: 'OFF' },
          { val: true, label: 'ON' },
        ].forEach((opt) => {
          const b = document.createElement('button');
          b.textContent = opt.label;
          b.className = !!item.startOn === opt.val ? 'active' : '';
          b.addEventListener('click', () => {
            pushUndo();
            item.startOn = opt.val;
            renderInspector();
          });
          seg.appendChild(b);
        });
        initWrap.appendChild(seg);
        inspControlsEl.appendChild(initWrap);
      }
    }

    // Button controls
    if (isWireSource(item.type)) {
      const actWrap = document.createElement('div');
      actWrap.className = 'insp-field';
      actWrap.innerHTML = 'Signal ';
      const seg = document.createElement('div');
      seg.className = 'insp-seg';
      [
        { action: 'power', label: 'Power ON/OFF' },
        { action: 'reverse', label: 'Flip Belt Dir' },
      ].forEach((opt) => {
        const b = document.createElement('button');
        b.textContent = opt.label;
        b.className = (item.action || 'power') === opt.action ? 'active' : '';
        b.addEventListener('click', () => {
          pushUndo();
          item.action = opt.action;
          renderInspector();
          window.SoundEngine.playUiTick(560);
        });
        seg.appendChild(b);
      });
      actWrap.appendChild(seg);
      inspControlsEl.appendChild(actWrap);

      const wireBtn = document.createElement('button');
      wireBtn.className = 'btn btn-small btn-tool-wire';
      wireBtn.textContent = '⚡ Wire Device';
      wireBtn.addEventListener('click', () => {
        setActiveTool('wire');
      });
      inspControlsEl.appendChild(wireBtn);

      const outgoing = state.wires.filter((w) => w.fromId === item.id);
      if (outgoing.length > 0) {
        const clearW = document.createElement('button');
        clearW.className = 'btn btn-small btn-danger';
        clearW.textContent = `Unwire (${outgoing.length})`;
        clearW.addEventListener('click', () => {
          pushUndo();
          state.wires = state.wires.filter((w) => w.fromId !== item.id);
          renderInspector();
          window.SoundEngine.playUiTick(340);
        });
        inspControlsEl.appendChild(clearW);
      }
    }

    // Domino quick row buttons
    if (item.type === 'domino') {
      const rowBtnR = document.createElement('button');
      rowBtnR.className = 'btn btn-small';
      rowBtnR.textContent = '+4 Right';
      rowBtnR.addEventListener('click', () => addDominoRow(item, 1, 4));
      inspControlsEl.appendChild(rowBtnR);

      const rowBtnL = document.createElement('button');
      rowBtnL.className = 'btn btn-small';
      rowBtnL.textContent = '+4 Left';
      rowBtnL.addEventListener('click', () => addDominoRow(item, -1, 4));
      inspControlsEl.appendChild(rowBtnL);
    }

    inspectorEl.classList.remove('hidden');
  }

  function addDominoRow(baseItem, dir, count) {
    pushUndo();
    const spacing = 25;
    let lastId = baseItem.id;
    for (let i = 1; i <= count; i++) {
      const copy = { ...baseItem, id: nextId('part'), x: baseItem.x + dir * spacing * i };
      state.items.push(copy);
      lastId = copy.id;
    }
    selectSingleItem(lastId);
    window.SoundEngine.playDominoClick(0.7);
  }

  function duplicateSelected() {
    if (state.mode !== 'build' || state.selectedIds.size === 0) return;
    const selected = getSelectedItems();
    if (!selected.length) return;

    pushUndo();
    const isSingleDomino = selected.length === 1 && selected[0].type === 'domino' && state.selectedAnchors.size === 0;
    const ox = isSingleDomino ? 25 : 26;
    const oy = isSingleDomino ? 0 : 26;

    const idMap = new Map();
    const nextIds = new Set();
    const nextAnchors = new Set();

    for (const it of selected) {
      const copy = { ...it, id: nextId('part'), x: it.x + ox, y: it.y + oy };
      state.items.push(copy);
      idMap.set(it.id, copy.id);
      nextIds.add(copy.id);
    }

    // Clone internal wires connecting two selected items
    const newWires = [];
    for (const w of state.wires) {
      if (idMap.has(w.fromId) && idMap.has(w.toId)) {
        newWires.push({ id: nextId('wire'), fromId: idMap.get(w.fromId), toId: idMap.get(w.toId) });
      }
    }
    state.wires.push(...newWires);

    // Clone ropes whose endpoints are both inside the selected group (items or selected fixed anchors)
    const newRopes = [];
    for (const r of state.ropes) {
      const aIn = r.a.itemId ? idMap.has(r.a.itemId) : state.selectedAnchors.has(anchorKey(r.id, 'a'));
      const bIn = r.b.itemId ? idMap.has(r.b.itemId) : state.selectedAnchors.has(anchorKey(r.id, 'b'));
      if (aIn && bIn) {
        const newId = nextId('rope');
        const newA = r.a.itemId
          ? { itemId: idMap.get(r.a.itemId), x: r.a.x + ox, y: r.a.y + oy }
          : { itemId: null, x: r.a.x + ox, y: r.a.y + oy };
        const newB = r.b.itemId
          ? { itemId: idMap.get(r.b.itemId), x: r.b.x + ox, y: r.b.y + oy }
          : { itemId: null, x: r.b.x + ox, y: r.b.y + oy };
        newRopes.push({ id: newId, a: newA, b: newB, length: r.length });
        if (!newA.itemId) nextAnchors.add(anchorKey(newId, 'a'));
        if (!newB.itemId) nextAnchors.add(anchorKey(newId, 'b'));
      }
    }
    state.ropes.push(...newRopes);

    state.selectedIds = nextIds;
    state.selectedAnchors = nextAnchors;
    state.selectedWireId = null;
    state.selectedRopeId = null;
    renderInspector();
    window.SoundEngine.playUiTick(560);
  }

  function deleteSelected() {
    if (state.mode !== 'build') return;
    if (state.selectedWireId) {
      pushUndo();
      state.wires = state.wires.filter((w) => w.id !== state.selectedWireId);
      clearSelection();
      window.SoundEngine.playUiTick(320);
      return;
    }
    if (state.selectedRopeId) {
      pushUndo();
      state.ropes = state.ropes.filter((r) => r.id !== state.selectedRopeId);
      clearSelection();
      window.SoundEngine.playUiTick(320);
      return;
    }
    if (state.selectedIds.size === 0) return;

    pushUndo();
    const delIds = new Set(state.selectedIds);
    state.items = state.items.filter((it) => !delIds.has(it.id));
    state.wires = state.wires.filter((w) => !delIds.has(w.fromId) && !delIds.has(w.toId));
    state.ropes = state.ropes.filter((r) => !delIds.has(r.a.itemId) && !delIds.has(r.b.itemId));
    clearSelection();
    updateEmptyHint();
    window.SoundEngine.playUiTick(320);
  }

  // ==================== On-Canvas Transform Handles ====================
  function getHandlesForItem(item) {
    const cat = getCatalogItem(item.type);
    if (!cat) return [];
    const handles = [];
    const cos = Math.cos(item.angle || 0);
    const sin = Math.sin(item.angle || 0);

    if (isWireSource(item.type)) {
      const port = getWirePortPos(item);
      handles.push({ kind: 'wire-port', x: port.x, y: port.y });
    }

    if (cat.resizable === 'width') {
      const hw = item.width / 2;
      handles.push({ kind: 'resize-left', x: item.x - hw * cos, y: item.y - hw * sin });
      handles.push({ kind: 'resize-right', x: item.x + hw * cos, y: item.y + hw * sin });
    } else if (cat.resizable === 'height') {
      const hh = item.height / 2;
      handles.push({ kind: 'resize-top', x: item.x + hh * sin, y: item.y - hh * cos });
    } else if (cat.rotatable) {
      const dist = (item.height || 40) / 2 + 24;
      handles.push({ kind: 'rotate', x: item.x + dist * sin, y: item.y - dist * cos });
    }
    return handles;
  }

  function hitTestHandles(item, wx, wy, isTouch = false) {
    const handles = getHandlesForItem(item);
    const hitR = (isTouch ? 24 : 13) / state.cam.zoom;
    for (const h of handles) {
      if (Math.hypot(wx - h.x, wy - h.y) <= hitR) return h;
    }
    return null;
  }

  // ==================== Powered Device State Resolution ====================
  function evaluatePoweredDevices() {
    state.physicsMap.forEach((entry) => {
      const it = entry.item;
      if (!isWireTarget(it.type)) return;

      const incoming = state.wires.filter((w) => w.toId === it.id);
      if (incoming.length === 0) {
        entry.runtime.powered = true;
        entry.runtime.effectiveDir = it.dir || 1;
        return;
      }

      const powerWires = [];
      const reverseWires = [];
      for (const w of incoming) {
        const src = state.physicsMap.get(w.fromId);
        if (!src) continue;
        if ((src.item.action || 'power') === 'reverse') reverseWires.push(src);
        else powerWires.push(src);
      }

      if (powerWires.length === 0) {
        entry.runtime.powered = true;
      } else {
        const anyActive = powerWires.some((src) => !!src.runtime.buttonActive);
        entry.runtime.powered = it.startOn ? !anyActive : anyActive;
      }

      let flipCount = 0;
      for (const src of reverseWires) {
        if (src.runtime.buttonActive) flipCount++;
      }
      const baseDir = it.dir || 1;
      entry.runtime.effectiveDir = flipCount % 2 === 1 ? -baseDir : baseDir;
    });
  }

  // ==================== Physics Simulation (Run Mode) ====================
  function startSimulation() {
    if (state.mode === 'run') return;
    setActiveTool('select');
    clearSelection();
    state.mode = 'run';
    state.goalCelebrated = false;
    state.particles = [];
    state.trails.clear();
    state.springCooldowns.clear();
    state.buttonCooldowns.clear();
    state.gravityInside.clear();
    state.ropeRuntime = [];
    state.simAccum = 0;

    // On mobile, auto-collapse the bottom parts dock so the simulation gets full screen
    if (window.innerWidth <= 768 && sidebar) {
      state.dockCollapsedBeforeRun = sidebar.classList.contains('collapsed');
      setDockCollapsed(true);
    }

    emptyHint.classList.add('hidden');
    celebrationBanner.classList.add('hidden');
    updateTransportUI();

    const engine = Engine.create({
      gravity: { x: 0, y: EARTH_GRAVITY_Y, scale: 0.001 },
      positionIterations: 10,
      velocityIterations: 8,
    });
    state.engine = engine;
    state.physicsMap.clear();

    const wallThick = 60;
    const floorY = Math.max(viewH, 760);
    const floor = Bodies.rectangle(viewW / 2, floorY + wallThick / 2 + 40, 8000, wallThick, {
      isStatic: true,
      friction: 0.25,
      restitution: 0.28,
      label: 'world-wall',
    });
    state.wallBodies = [floor];
    World.add(engine.world, state.wallBodies);

    state.items.forEach((item) => {
      const built = createPhysicsForPart(item);
      if (built.bodies.length) World.add(engine.world, built.bodies);
      if (built.constraints.length) World.add(engine.world, built.constraints);
      state.physicsMap.set(item.id, {
        item,
        ...built,
        runtime: {
          running: true,
          springAnim: 0,
          flagCleared: false,
          buttonActive: false,
          powered: true,
          effectiveDir: item.dir || 1,
        },
      });
    });

    // Tension-only Rope Constraints
    state.ropes.forEach((rope) => {
      const entryA = rope.a.itemId ? state.physicsMap.get(rope.a.itemId) : null;
      const entryB = rope.b.itemId ? state.physicsMap.get(rope.b.itemId) : null;
      const opts = {
        length: rope.length,
        stiffness: 0.92,
        damping: 0.02,
      };
      if (entryA && entryA.mainBody) {
        opts.bodyA = entryA.mainBody;
        opts.pointA = { x: 0, y: 0 };
      } else {
        opts.pointA = { x: rope.a.x, y: rope.a.y };
      }
      if (entryB && entryB.mainBody) {
        opts.bodyB = entryB.mainBody;
        opts.pointB = { x: 0, y: 0 };
      } else {
        opts.pointB = { x: rope.b.x, y: rope.b.y };
      }
      const c = Constraint.create(opts);
      World.add(engine.world, c);
      state.ropeRuntime.push({ rope, constraint: c });
    });

    evaluatePoweredDevices();

    Events.on(engine, 'collisionStart', (event) => {
      const nowMs = performance.now();
      for (const pair of event.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const pa = (a.parent && a.parent.plugin) || a.plugin || {};
        const pb = (b.parent && b.parent.plugin) || b.plugin || {};

        if (pa.partType === 'flag-sensor' || pb.partType === 'flag-sensor') {
          const flagBody = pa.partType === 'flag-sensor' ? a : b;
          const hitter = flagBody === a ? b : a;
          if (!hitter.isStatic) {
            triggerFlagGoal(flagBody.plugin.itemId);
          }
          continue;
        }

        if (pa.partType === 'button-sensor' || pb.partType === 'button-sensor') {
          const btnBody = pa.partType === 'button-sensor' ? a : b;
          const hitter = btnBody === a ? b : a;
          if (!hitter.isStatic) {
            triggerButton(btnBody.plugin.itemId, nowMs);
          }
          continue;
        }

        if (pa.partType === 'spring' || pb.partType === 'spring') {
          const springBody = pa.partType === 'spring' ? a : b;
          const target = (springBody === a ? b : a).parent || (springBody === a ? b : a);
          if (!target.isStatic) {
            const lastFire = state.springCooldowns.get(target.id) || 0;
            if (nowMs - lastFire > 110) {
              state.springCooldowns.set(target.id, nowMs);
              const springItem = springBody.plugin.item;
              const angle = springItem.angle || 0;
              const nx = Math.sin(angle);
              const ny = -Math.cos(angle);
              const tx = Math.cos(angle);
              const ty = Math.sin(angle);
              const power = springItem.power || 26;
              const tangVel = (target.velocity.x * tx + target.velocity.y * ty) * 0.15;
              Body.setVelocity(target, {
                x: nx * power + tx * tangVel,
                y: ny * power + ty * tangVel,
              });
              const entry = state.physicsMap.get(springItem.id);
              if (entry) entry.runtime.springAnim = 1.0;
              window.SoundEngine.playSpringLaunch();
              spawnParticles(springItem.x + nx * 16, springItem.y + ny * 16, PALETTE.crimsonBright, 11, 5.0);
            }
          }
          continue;
        }

        const bodyA = a.parent || a;
        const bodyB = b.parent || b;
        const speed = Math.hypot(bodyA.velocity.x - bodyB.velocity.x, bodyA.velocity.y - bodyB.velocity.y);
        if (speed > 1.8) {
          if (pa.partType === 'domino' || pb.partType === 'domino') {
            window.SoundEngine.playDominoClick(Math.min(1, speed / 12));
          } else {
            window.SoundEngine.playMetalHit(Math.min(1, speed / 16));
          }
          if (speed > 6.5 && pair.collision.supports.length > 0) {
            const pt = pair.collision.supports[0];
            spawnParticles(pt.x, pt.y, PALETTE.blueBright, 5, 3.2);
          }
        }
      }
    });

    Events.on(engine, 'collisionActive', (event) => {
      for (const pair of event.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const pa = (a.parent && a.parent.plugin) || a.plugin || {};
        const pb = (b.parent && b.parent.plugin) || b.plugin || {};
        if (pa.partType === 'conveyor' || pb.partType === 'conveyor') {
          const convBody = pa.partType === 'conveyor' ? a : b;
          const convEntry = state.physicsMap.get(convBody.plugin.itemId);
          if (!convEntry || !convEntry.runtime.powered) continue;

          const rider = (convBody === a ? b : a).parent || (convBody === a ? b : a);
          if (!rider.isStatic) {
            const item = convEntry.item;
            const angle = item.angle || 0;
            const dir = convEntry.runtime.effectiveDir || 1;
            const targetSpeed = (item.speed || 11.5) * dir;
            const tx = Math.cos(angle);
            const ty = Math.sin(angle);

            const curTang = rider.velocity.x * tx + rider.velocity.y * ty;
            const curNormX = rider.velocity.x - curTang * tx;
            const curNormY = rider.velocity.y - curTang * ty;
            const blended = curTang + (targetSpeed - curTang) * 0.34;

            Body.setVelocity(rider, {
              x: curNormX + blended * tx,
              y: curNormY + blended * ty,
            });
            if (rider.plugin && rider.plugin.partType === 'ball') {
              const r = rider.plugin.item.radius || 18;
              Body.setAngularVelocity(rider, blended / r);
            }
          }
        }
      }
    });

    Events.on(engine, 'beforeUpdate', () => {
      for (const rr of state.ropeRuntime) {
        const pa = getRopeEndPos(rr.rope.a);
        const pb = getRopeEndPos(rr.rope.b);
        const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        rr.constraint.stiffness = dist >= rr.rope.length - 1 ? 0.92 : 0.000001;
      }

      const gravityEntries = [];
      const magnetEntries = [];
      const freeDynamicBodies = [];

      state.physicsMap.forEach((entry) => {
        const it = entry.item;
        const b = entry.mainBody;
        if (it.type === 'gravity') {
          if (entry.runtime.powered) gravityEntries.push(entry);
        } else if (it.type === 'magnet') {
          if (entry.runtime.powered) magnetEntries.push(entry);
        } else if (it.type === 'seesaw' && b) {
          const maxAng = 0.64;
          if (b.angle > maxAng) {
            Body.setAngle(b, maxAng);
            if (b.angularVelocity > 0) Body.setAngularVelocity(b, -b.angularVelocity * 0.25);
          } else if (b.angle < -maxAng) {
            Body.setAngle(b, -maxAng);
            if (b.angularVelocity < 0) Body.setAngularVelocity(b, -b.angularVelocity * 0.25);
          }
        } else if (b && !b.isStatic && (it.type === 'ball' || it.type === 'crate' || it.type === 'domino')) {
          freeDynamicBodies.push(b);
        }
      });

      const nextInside = new Set();
      for (const gEntry of gravityEntries) {
        const gItem = gEntry.item;
        const angle = gItem.angle || 0;
        const cos = Math.cos(-angle);
        const sin = Math.sin(-angle);
        const hw = gItem.width / 2;
        const hh = gItem.height / 2;
        const ux = Math.sin(angle);
        const uy = -Math.cos(angle);
        const rx = Math.cos(angle);
        const ry = Math.sin(angle);
        const power = gItem.power || 1.35;

        for (const body of freeDynamicBodies) {
          const dx = body.position.x - gItem.x;
          const dy = body.position.y - gItem.y;
          const lx = dx * cos - dy * sin;
          const ly = dx * sin + dy * cos;

          if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) {
            nextInside.add(body.id);
            if (!state.gravityInside.has(body.id)) {
              window.SoundEngine.playGravityWhoosh();
            }
            const counterG = body.mass * EARTH_GRAVITY_Y * 0.001;
            const liftMag = body.mass * 0.0021 * power;
            const centerForce = -lx * body.mass * 0.000045;

            Body.applyForce(body, body.position, {
              x: ux * (counterG + liftMag) + rx * centerForce,
              y: -counterG + uy * liftMag + ry * centerForce,
            });

            const maxLiftSpeed = 12.5 * power;
            const upVel = body.velocity.x * ux + body.velocity.y * uy;
            if (upVel > maxLiftSpeed) {
              Body.setVelocity(body, {
                x: body.velocity.x * 0.94,
                y: body.velocity.y * 0.94,
              });
            }
          }
        }
      }
      state.gravityInside = nextInside;

      for (const mEntry of magnetEntries) {
        const mItem = mEntry.item;
        const range = mItem.range || 170;
        const pol = mItem.polarity || 1;
        const strength = mItem.strength || 1.3;

        for (const body of freeDynamicBodies) {
          const dx = mItem.x - body.position.x;
          const dy = mItem.y - body.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 16 && dist < range) {
            const falloff = 1 - dist / range;
            const mag = body.mass * 0.0052 * strength * falloff * pol;
            Body.applyForce(body, body.position, {
              x: (dx / dist) * mag,
              y: (dy / dist) * mag,
            });
          }
        }
      }
    });

    window.SoundEngine.playUiTick(680);
  }

  function triggerButton(itemId, nowMs) {
    const entry = state.physicsMap.get(itemId);
    if (!entry) return;
    const isOneShot = entry.item.type === 'btn_once';

    if (isOneShot) {
      if (entry.runtime.buttonActive) return;
      entry.runtime.buttonActive = true;
    } else {
      const last = state.buttonCooldowns.get(itemId) || 0;
      if (nowMs - last < 350) return;
      state.buttonCooldowns.set(itemId, nowMs);
      entry.runtime.buttonActive = !entry.runtime.buttonActive;
    }

    evaluatePoweredDevices();
    window.SoundEngine.playSwitchClick(entry.runtime.buttonActive);
    spawnParticles(entry.item.x, entry.item.y - 6, entry.runtime.buttonActive ? PALETTE.emeraldBright : PALETTE.crimsonBright, 9, 4.0);
  }

  function triggerFlagGoal(itemId) {
    const entry = state.physicsMap.get(itemId);
    if (!entry || entry.runtime.flagCleared) return;
    entry.runtime.flagCleared = true;

    window.SoundEngine.playFlagCleared();

    const colors = [PALETTE.emeraldBright, PALETTE.blueBright, '#dde7f2', PALETTE.emerald];
    for (let i = 0; i < 32; i++) {
      spawnParticles(entry.item.x + 12, entry.item.y - 20, colors[i % colors.length], 1, 5.8, true);
    }

    if (!state.goalCelebrated) {
      state.goalCelebrated = true;
      celebrationBanner.classList.remove('hidden');
    }
  }

  function resetSimulation() {
    if (state.engine) {
      World.clear(state.engine.world, false);
      Engine.clear(state.engine);
      state.engine = null;
    }
    state.physicsMap.clear();
    state.ropeRuntime = [];
    state.wallBodies = [];
    state.particles = [];
    state.trails.clear();
    state.goalCelebrated = false;
    state.mode = 'build';
    celebrationBanner.classList.add('hidden');

    if (window.innerWidth <= 768 && sidebar) {
      setDockCollapsed(state.dockCollapsedBeforeRun);
    }

    updateEmptyHint();
    updateTransportUI();
    renderInspector();
    window.SoundEngine.playUiTick(420);
  }

  function spawnParticles(x, y, color, count, speed, isBurst = false) {
    for (let i = 0; i < count; i++) {
      const ang = isBurst ? -Math.PI / 2 + (Math.random() - 0.5) * 2.2 : Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isBurst ? 2.4 : 0.4),
        life: 1.0,
        decay: isBurst ? 0.016 + Math.random() * 0.012 : 0.048 + Math.random() * 0.03,
        size: isBurst ? 3.2 + Math.random() * 3.2 : 1.7 + Math.random() * 2.0,
        color,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        isBurst,
      });
    }
  }

  function updateTransportUI() {
    const running = state.mode === 'run';
    btnPlay.classList.toggle('running', running);
    playIcon.textContent = running ? '↺' : '▶';
    playLabel.textContent = running ? 'EDIT' : 'RUN';
    btnReset.disabled = !running;
    btnWireTool.disabled = running;
    btnRopeTool.disabled = running;
    modePill.textContent = running ? 'RUNNING' : 'BUILD';
    modePill.classList.toggle('running', running);

    document.querySelectorAll('.part-card').forEach((el) => {
      el.classList.toggle('disabled', running);
    });
    updateUndoButtons();
  }

  // ==================== Marquee & Group Move Helpers ====================
  function computeMarqueeSelection(startW, endW, additive) {
    const rx1 = Math.min(startW.x, endW.x);
    const ry1 = Math.min(startW.y, endW.y);
    const rx2 = Math.max(startW.x, endW.x);
    const ry2 = Math.max(startW.y, endW.y);

    const nextIds = additive ? new Set(state.marqueeBaseIds) : new Set();
    const nextAnchors = additive ? new Set(state.marqueeBaseAnchors) : new Set();

    for (const it of state.items) {
      const b = getItemBounds(it);
      const intersects = b.maxX >= rx1 && b.minX <= rx2 && b.maxY >= ry1 && b.minY <= ry2;
      if (intersects) {
        nextIds.add(it.id);
      }
    }

    // Also include fixed rope anchors enclosed in the marquee so custom rope-pendulums move cleanly as a unit
    for (const r of state.ropes) {
      if (!r.a.itemId && r.a.x >= rx1 && r.a.x <= rx2 && r.a.y >= ry1 && r.a.y <= ry2) {
        nextAnchors.add(anchorKey(r.id, 'a'));
      }
      if (!r.b.itemId && r.b.x >= rx1 && r.b.x <= rx2 && r.b.y >= ry1 && r.b.y <= ry2) {
        nextAnchors.add(anchorKey(r.id, 'b'));
      }
    }

    state.selectedIds = nextIds;
    state.selectedAnchors = nextAnchors;
    state.selectedWireId = null;
    state.selectedRopeId = null;
  }

  function startGroupMove(pt, primaryId) {
    pushUndo();
    const itemsSnap = new Map();
    for (const it of getSelectedItems()) {
      itemsSnap.set(it.id, { item: it, x: it.x, y: it.y });
    }
    const anchorsSnap = new Map();
    state.selectedAnchors.forEach((key) => {
      const info = resolveAnchorKey(key);
      if (info) {
        anchorsSnap.set(key, { end: info.end, x: info.end.x, y: info.end.y });
      }
    });

    const refId = primaryId && itemsSnap.has(primaryId) ? primaryId : itemsSnap.keys().next().value || null;
    state.dragMode = 'move-group';
    state.dragStartWorld = pt;
    state.dragGroupSnapshot = {
      primaryId: refId,
      items: itemsSnap,
      anchors: anchorsSnap,
      moved: false,
    };
  }

  function cancelActiveSingleDrag() {
    if (!state.dragMode) return;
    if (state.dragMode === 'move' && state.dragItemSnapshot) {
      const sel = getSingleSelectedItem();
      if (sel) {
        sel.x = state.dragItemSnapshot.x;
        sel.y = state.dragItemSnapshot.y;
        syncRopesForItem(sel.id);
      }
      state.undoStack.pop();
      updateUndoButtons();
    } else if (state.dragMode === 'move-group' && state.dragGroupSnapshot) {
      state.dragGroupSnapshot.items.forEach(({ item, x, y }) => {
        item.x = x;
        item.y = y;
      });
      state.dragGroupSnapshot.anchors.forEach(({ end, x, y }) => {
        end.x = x;
        end.y = y;
      });
      state.undoStack.pop();
      updateUndoButtons();
    } else if (state.dragMode === 'marquee') {
      state.selectedIds = new Set(state.marqueeBaseIds);
      state.selectedAnchors = new Set(state.marqueeBaseAnchors);
      renderInspector();
    } else if ((state.dragMode === 'resize-left' || state.dragMode === 'resize-right' || state.dragMode === 'resize-top' || state.dragMode === 'rotate') && state.dragItemSnapshot) {
      const sel = getSingleSelectedItem();
      if (sel) Object.assign(sel, state.dragItemSnapshot);
      state.undoStack.pop();
      updateUndoButtons();
    }
    state.dragMode = null;
    state.dragPointerId = null;
    state.dragItemSnapshot = null;
    state.dragGroupSnapshot = null;
    state.wireDragFromId = null;
  }

  // ==================== Multi-Touch & Pointer Interactions ====================
  function findTopmostItem(wx, wy, filterFn = null, isTouch = false) {
    const pad = isTouch ? 10 / state.cam.zoom : 0;
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      if (filterFn && !filterFn(it)) continue;
      if (hitTestItem(it, wx, wy, pad)) return it;
    }
    return null;
  }

  function beginPinchZoom() {
    const pts = Array.from(state.activePointers.values());
    if (pts.length < 2) return;
    cancelActiveSingleDrag();
    state.isPanning = false;
    state.isPinching = true;
    state.suppressUntilAllUp = true;

    const p1 = getPointerCanvas(pts[0].x, pts[0].y);
    const p2 = getPointerCanvas(pts[1].x, pts[1].y);
    const midSx = (p1.sx + p2.sx) / 2;
    const midSy = (p1.sy + p2.sy) / 2;

    state.pinchStartDist = Math.max(10, Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy));
    state.pinchStartZoom = state.cam.zoom;
    state.pinchAnchorWorld = screenToWorld(midSx, midSy);
  }

  function updatePinchZoom() {
    const pts = Array.from(state.activePointers.values());
    if (pts.length < 2) return;
    const p1 = getPointerCanvas(pts[0].x, pts[0].y);
    const p2 = getPointerCanvas(pts[1].x, pts[1].y);
    const midSx = (p1.sx + p2.sx) / 2;
    const midSy = (p1.sy + p2.sy) / 2;
    const dist = Math.max(10, Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy));

    const ratio = dist / state.pinchStartDist;
    const nextZoom = Math.max(0.45, Math.min(2.2, state.pinchStartZoom * ratio));
    state.cam.zoom = nextZoom;
    state.cam.x = state.pinchAnchorWorld.x - midSx / nextZoom;
    state.cam.y = state.pinchAnchorWorld.y - midSy / nextZoom;
    btnZoomReset.textContent = `${Math.round(nextZoom * 100)}%`;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const isTouch = e.pointerType === 'touch';
    const ptr = getPointerCanvas(e.clientX, e.clientY);
    state.hoverWorld = ptr.world;
    state.hoverInside = ptr.inside;

    if (isTouch) {
      state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      if (state.activePointers.size === 2) {
        beginPinchZoom();
        return;
      }
      if (state.activePointers.size > 2 || state.suppressUntilAllUp) {
        return;
      }
    }

    // Right-click or Middle-click: cancel active non-select tool, or pan canvas
    if (e.button === 1 || e.button === 2) {
      if (e.button === 2 && state.tool !== 'select') {
        setActiveTool('select');
        return;
      }
      state.isPanning = true;
      state.dragPointerId = e.pointerId;
      state.panStartMouse = { x: e.clientX, y: e.clientY };
      state.panStartCam = { x: state.cam.x, y: state.cam.y };
      canvas.style.cursor = 'grabbing';
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      return;
    }

    // Pan Mode button active (great for one-finger mobile panning or Run mode exploration)
    if (state.panMode || state.mode !== 'build') {
      if (state.panMode || isTouch) {
        state.isPanning = true;
        state.dragPointerId = e.pointerId;
        state.panStartMouse = { x: e.clientX, y: e.clientY };
        state.panStartCam = { x: state.cam.x, y: state.cam.y };
        canvas.style.cursor = 'grabbing';
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      }
      return;
    }

    const pt = ptr.world;

    // 1. WIRE TOOL
    if (state.tool === 'wire') {
      const src = findTopmostItem(pt.x, pt.y, (it) => isWireSource(it.type), isTouch);
      if (src) {
        state.dragMode = 'wire-drag';
        state.dragPointerId = e.pointerId;
        state.wireDragFromId = src.id;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        window.SoundEngine.playUiTick(640);
        return;
      }
      const hitW = hitTestWires(pt.x, pt.y, isTouch);
      if (hitW) {
        pushUndo();
        state.wires = state.wires.filter((w) => w.id !== hitW.id);
        window.SoundEngine.playUiTick(320);
      }
      return;
    }

    // 2. ROPE TOOL
    if (state.tool === 'rope') {
      const targetItem = findTopmostItem(pt.x, pt.y, (it) => isRopeAttachable(it.type), isTouch);
      const endPt = targetItem
        ? { itemId: targetItem.id, x: targetItem.x, y: targetItem.y }
        : { itemId: null, x: snapVal(pt.x), y: snapVal(pt.y) };

      if (!state.ropeStartEnd) {
        state.ropeStartEnd = endPt;
        window.SoundEngine.playUiTick(600);
      } else {
        const a = state.ropeStartEnd;
        const b = endPt;
        const sameItem = a.itemId && b.itemId && a.itemId === b.itemId;
        const bothStatic = !a.itemId && !b.itemId;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);

        if (!sameItem && !bothStatic && dist >= 16) {
          pushUndo();
          const newRope = {
            id: nextId('rope'),
            a,
            b,
            length: Math.round(dist),
          };
          state.ropes.push(newRope);
          window.SoundEngine.playWireSnap();
        } else {
          window.SoundEngine.playUiTick(240);
        }
        state.ropeStartEnd = null;
      }
      return;
    }

    // 3. STAMP PLACEMENT TOOL
    if (state.tool === 'place' && state.placingType) {
      pushUndo();
      const created = createItemAt(state.placingType, pt.x, pt.y);
      if (created) {
        state.items.push(created);
        updateEmptyHint();
        window.SoundEngine.playUiTick(560);
        if (state.placingType !== 'domino') {
          setActiveTool('select');
          selectSingleItem(created.id);
        }
      }
      return;
    }

    // 4. SELECT MODE: Check handles on single selected item first
    const singleSel = getSingleSelectedItem();
    if (singleSel) {
      const hitH = hitTestHandles(singleSel, pt.x, pt.y, isTouch);
      if (hitH) {
        if (hitH.kind === 'wire-port') {
          state.dragMode = 'wire-drag';
          state.dragPointerId = e.pointerId;
          state.wireDragFromId = singleSel.id;
          try { canvas.setPointerCapture(e.pointerId); } catch {}
          window.SoundEngine.playUiTick(640);
          return;
        }
        pushUndo();
        state.dragMode = hitH.kind;
        state.dragPointerId = e.pointerId;
        state.dragStartWorld = pt;
        state.dragItemSnapshot = { ...singleSel };
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        return;
      }
    }

    // 5. Hit-test items (supports Shift-toggle & dragging a multi-selected group)
    const hitItem = findTopmostItem(pt.x, pt.y, null, isTouch);
    if (hitItem) {
      state.selectedWireId = null;
      state.selectedRopeId = null;

      if (e.shiftKey) {
        if (state.selectedIds.has(hitItem.id)) {
          state.selectedIds.delete(hitItem.id);
          renderInspector();
          window.SoundEngine.playUiTick(400);
          return;
        }
        state.selectedIds.add(hitItem.id);
      } else if (!state.selectedIds.has(hitItem.id)) {
        state.selectedIds.clear();
        state.selectedAnchors.clear();
        state.selectedIds.add(hitItem.id);
      }

      renderInspector();
      state.dragPointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch {}

      if (hasMultiSelection()) {
        startGroupMove(pt, hitItem.id);
      } else {
        pushUndo();
        state.dragMode = 'move';
        state.dragStartWorld = pt;
        state.dragItemSnapshot = { ...hitItem };
      }
      window.SoundEngine.playUiTick(480);
      return;
    }

    // 6. Hit-test fixed rope anchors directly (lets players drag DIY pendulum pivots!)
    const hitAnchorKey = hitTestFixedAnchors(pt.x, pt.y, isTouch);
    if (hitAnchorKey) {
      state.selectedWireId = null;
      state.selectedRopeId = null;
      if (!state.selectedAnchors.has(hitAnchorKey)) {
        state.selectedIds.clear();
        state.selectedAnchors.clear();
        state.selectedAnchors.add(hitAnchorKey);
      }
      renderInspector();
      state.dragPointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      startGroupMove(pt, null);
      window.SoundEngine.playUiTick(480);
      return;
    }

    // 6b. If multi-selection is active and user drags inside its bounding box, move the whole group!
    if (hasMultiSelection() && !e.shiftKey) {
      const gb = getGroupBounds();
      const pad = 10 / state.cam.zoom;
      if (gb && pt.x >= gb.minX - pad && pt.x <= gb.maxX + pad && pt.y >= gb.minY - pad && pt.y <= gb.maxY + pad) {
        state.dragPointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        startGroupMove(pt, null);
        window.SoundEngine.playUiTick(480);
        return;
      }
    }

    // 7. Hit-test wires & ropes
    const hitW = hitTestWires(pt.x, pt.y, isTouch);
    if (hitW) {
      state.selectedIds.clear();
      state.selectedAnchors.clear();
      state.selectedRopeId = null;
      state.selectedWireId = hitW.id;
      renderInspector();
      window.SoundEngine.playUiTick(500);
      return;
    }

    const hitR = hitTestRopes(pt.x, pt.y, isTouch);
    if (hitR) {
      state.selectedIds.clear();
      state.selectedAnchors.clear();
      state.selectedWireId = null;
      state.selectedRopeId = hitR.id;
      renderInspector();
      window.SoundEngine.playUiTick(500);
      return;
    }

    // 8. Empty space -> Start Marquee Box-Select!
    state.dragMode = 'marquee';
    state.dragPointerId = e.pointerId;
    state.dragStartScreen = { x: e.clientX, y: e.clientY };
    state.marqueeStartWorld = pt;
    state.marqueeEndWorld = pt;
    state.marqueeAdditive = !!e.shiftKey;
    state.marqueeBaseIds = new Set(state.selectedIds);
    state.marqueeBaseAnchors = new Set(state.selectedAnchors);
    if (!e.shiftKey) {
      state.selectedIds.clear();
      state.selectedAnchors.clear();
      state.selectedWireId = null;
      state.selectedRopeId = null;
      renderInspector();
    }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && state.activePointers.has(e.pointerId)) {
      state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
      if (state.isPinching) {
        updatePinchZoom();
        return;
      }
      if (state.suppressUntilAllUp) return;
    }

    const ptr = getPointerCanvas(e.clientX, e.clientY);
    state.hoverWorld = ptr.world;
    state.hoverInside = ptr.inside;

    if (state.isPanning) {
      const dx = (e.clientX - state.panStartMouse.x) / state.cam.zoom;
      const dy = (e.clientY - state.panStartMouse.y) / state.cam.zoom;
      state.cam.x = state.panStartCam.x - dx;
      state.cam.y = state.panStartCam.y - dy;
      return;
    }

    if (state.mode !== 'build') return;
    if (state.dragMode === 'palette-drag' || state.dragMode === 'wire-drag') return;

    const pt = ptr.world;

    // Marquee drag
    if (state.dragMode === 'marquee') {
      state.marqueeEndWorld = pt;
      const distScreen = Math.hypot(e.clientX - state.dragStartScreen.x, e.clientY - state.dragStartScreen.y);
      if (distScreen > 5) {
        computeMarqueeSelection(state.marqueeStartWorld, state.marqueeEndWorld, state.marqueeAdditive);
      }
      return;
    }

    // Group move drag
    if (state.dragMode === 'move-group' && state.dragGroupSnapshot) {
      const rawDx = pt.x - state.dragStartWorld.x;
      const rawDy = pt.y - state.dragStartWorld.y;
      let dx = rawDx;
      let dy = rawDy;

      const refSnap = state.dragGroupSnapshot.primaryId
        ? state.dragGroupSnapshot.items.get(state.dragGroupSnapshot.primaryId)
        : state.dragGroupSnapshot.anchors.values().next().value || null;
      if (refSnap && state.gridSnap) {
        dx = snapVal(refSnap.x + rawDx) - refSnap.x;
        dy = snapVal(refSnap.y + rawDy) - refSnap.y;
      } else if (state.gridSnap) {
        dx = snapVal(rawDx);
        dy = snapVal(rawDy);
      } else {
        dx = Math.round(rawDx);
        dy = Math.round(rawDy);
      }

      if (dx !== 0 || dy !== 0) state.dragGroupSnapshot.moved = true;

      const movedItemIds = new Set();
      state.dragGroupSnapshot.items.forEach(({ item, x, y }, id) => {
        item.x = x + dx;
        item.y = y + dy;
        movedItemIds.add(id);
      });

      const movedAnchorKeys = new Set();
      state.dragGroupSnapshot.anchors.forEach(({ end, x, y }, key) => {
        end.x = x + dx;
        end.y = y + dy;
        movedAnchorKeys.add(key);
      });

      syncRopesForGroupMove(movedItemIds, movedAnchorKeys);
      return;
    }

    const sel = getSingleSelectedItem();

    if (!sel || !state.dragMode || !state.dragItemSnapshot) {
      if (state.tool === 'select' && !state.panMode) {
        if (sel && hitTestHandles(sel, pt.x, pt.y)) {
          canvas.style.cursor = 'grab';
        } else if (findTopmostItem(pt.x, pt.y) || hitTestFixedAnchors(pt.x, pt.y)) {
          canvas.style.cursor = 'move';
        } else if (hasMultiSelection()) {
          const gb = getGroupBounds();
          const pad = 10 / state.cam.zoom;
          if (gb && pt.x >= gb.minX - pad && pt.x <= gb.maxX + pad && pt.y >= gb.minY - pad && pt.y <= gb.maxY + pad) {
            canvas.style.cursor = 'move';
          } else {
            canvas.style.cursor = 'default';
          }
        } else if (hitTestWires(pt.x, pt.y) || hitTestRopes(pt.x, pt.y)) {
          canvas.style.cursor = 'pointer';
        } else {
          canvas.style.cursor = 'default';
        }
      }
      return;
    }

    const snap = state.dragItemSnapshot;
    const cat = getCatalogItem(sel.type);

    if (state.dragMode === 'move') {
      const dx = pt.x - state.dragStartWorld.x;
      const dy = pt.y - state.dragStartWorld.y;
      sel.x = snapVal(snap.x + dx);
      sel.y = snapVal(snap.y + dy);
      syncRopesForItem(sel.id);
    } else if (state.dragMode === 'resize-left' || state.dragMode === 'resize-right') {
      const cos0 = Math.cos(snap.angle || 0);
      const sin0 = Math.sin(snap.angle || 0);
      const hw0 = snap.width / 2;
      const anchorX = state.dragMode === 'resize-right' ? snap.x - hw0 * cos0 : snap.x + hw0 * cos0;
      const anchorY = state.dragMode === 'resize-right' ? snap.y - hw0 * sin0 : snap.y + hw0 * sin0;

      const targetX = snapVal(pt.x);
      const targetY = snapVal(pt.y);
      const dx = state.dragMode === 'resize-right' ? targetX - anchorX : anchorX - targetX;
      const dy = state.dragMode === 'resize-right' ? targetY - anchorY : anchorY - targetY;
      const clampedW = Math.max(cat.minWidth || 60, Math.min(cat.maxWidth || 520, Math.hypot(dx, dy)));

      const newAngle = cat.rotatable ? Math.atan2(dy, dx) : snap.angle || 0;
      const sign = state.dragMode === 'resize-right' ? 1 : -1;
      sel.width = clampedW;
      sel.angle = newAngle;
      sel.x = anchorX + (sign * clampedW * Math.cos(newAngle)) / 2;
      sel.y = anchorY + (sign * clampedW * Math.sin(newAngle)) / 2;
      syncRopesForItem(sel.id);
      renderInspector();
    } else if (state.dragMode === 'resize-top') {
      const cos0 = Math.cos(snap.angle || 0);
      const sin0 = Math.sin(snap.angle || 0);
      const hh0 = snap.height / 2;
      const baseX = snap.x - hh0 * sin0;
      const baseY = snap.y + hh0 * cos0;

      const dx = snapVal(pt.x) - baseX;
      const dy = snapVal(pt.y) - baseY;
      const clampedH = Math.max(cat.minHeight || 80, Math.min(cat.maxHeight || 440, Math.hypot(dx, dy)));
      const newAngle = Math.atan2(dx, -dy);

      sel.height = clampedH;
      sel.angle = newAngle;
      sel.x = baseX + (clampedH * Math.sin(newAngle)) / 2;
      sel.y = baseY - (clampedH * Math.cos(newAngle)) / 2;
      renderInspector();
    } else if (state.dragMode === 'rotate') {
      const dx = pt.x - sel.x;
      const dy = pt.y - sel.y;
      let ang = Math.atan2(dx, -dy);
      if (state.gridSnap) {
        const step = (5 * Math.PI) / 180;
        ang = Math.round(ang / step) * step;
      }
      sel.angle = ang;
      renderInspector();
    }
  });

  function handlePointerRelease(e) {
    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      state.activePointers.delete(e.pointerId);
      if (state.isPinching && state.activePointers.size < 2) {
        state.isPinching = false;
      }
      if (state.activePointers.size === 0) {
        state.suppressUntilAllUp = false;
      }
      if (state.suppressUntilAllUp) return;
    }

    if (state.isPanning) {
      state.isPanning = false;
      state.dragPointerId = null;
      canvas.style.cursor = state.panMode ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
      return;
    }

    // Complete Marquee Box-Select
    if (state.dragMode === 'marquee') {
      const distScreen = Math.hypot(e.clientX - state.dragStartScreen.x, e.clientY - state.dragStartScreen.y);
      if (distScreen > 5) {
        computeMarqueeSelection(state.marqueeStartWorld, state.marqueeEndWorld, state.marqueeAdditive);
        if (state.selectedIds.size > 0) {
          window.SoundEngine.playUiTick(520);
        }
      } else if (!state.marqueeAdditive) {
        clearSelection();
      }
      renderInspector();
      state.dragMode = null;
      state.dragPointerId = null;
      return;
    }

    // Complete Group Move
    if (state.dragMode === 'move-group') {
      if (state.dragGroupSnapshot && !state.dragGroupSnapshot.moved) {
        state.undoStack.pop();
        updateUndoButtons();
      }
      state.dragMode = null;
      state.dragPointerId = null;
      state.dragGroupSnapshot = null;
      return;
    }

    // Complete Wire Drag
    if (state.dragMode === 'wire-drag' && state.wireDragFromId) {
      const ptr = getPointerCanvas(e.clientX, e.clientY);
      const target = findTopmostItem(ptr.world.x, ptr.world.y, (it) => isWireTarget(it.type), isTouch);
      if (target) {
        const exists = state.wires.some((w) => w.fromId === state.wireDragFromId && w.toId === target.id);
        if (!exists) {
          pushUndo();
          state.wires.push({ id: nextId('wire'), fromId: state.wireDragFromId, toId: target.id });
          window.SoundEngine.playWireSnap();
          renderInspector();
        }
      }
      state.wireDragFromId = null;
      state.dragMode = null;
      state.dragPointerId = null;
      return;
    }

    // Complete Palette Drag / Click
    if (state.dragMode === 'palette-drag' && state.paletteDragType) {
      const dragDist = Math.hypot(e.clientX - state.dragStartScreen.x, e.clientY - state.dragStartScreen.y);
      const ptr = getPointerCanvas(e.clientX, e.clientY);

      if (ptr.inside && dragDist > 18) {
        pushUndo();
        const created = createItemAt(state.paletteDragType, ptr.world.x, ptr.world.y);
        if (created) {
          state.items.push(created);
          updateEmptyHint();
          setActiveTool('select');
          selectSingleItem(created.id);
          window.SoundEngine.playUiTick(600);
        }
      } else if (dragDist <= 18) {
        if (state.tool === 'place' && state.placingType === state.paletteDragType) {
          setActiveTool('select');
        } else {
          setActiveTool('place', state.paletteDragType);
        }
      }

      state.paletteDragType = null;
      state.dragMode = null;
      state.dragPointerId = null;
      return;
    }

    if (state.dragMode) {
      if (state.dragMode === 'move' && state.dragItemSnapshot) {
        const sel = getSingleSelectedItem();
        if (sel && sel.x === state.dragItemSnapshot.x && sel.y === state.dragItemSnapshot.y) {
          state.undoStack.pop();
          updateUndoButtons();
        }
      }
      state.dragMode = null;
      state.dragPointerId = null;
      state.dragItemSnapshot = null;
    }
  }

  window.addEventListener('pointerup', handlePointerRelease);
  window.addEventListener('pointercancel', handlePointerRelease);

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    const ptr = getPointerCanvas(e.clientX, e.clientY);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(state.cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9), ptr.sx, ptr.sy);
      return;
    }
    if (state.mode !== 'build') return;
    const sel = getSingleSelectedItem();
    if (!sel) return;
    const cat = getCatalogItem(sel.type);
    if (!cat || !cat.rotatable) return;
    e.preventDefault();
    sel.angle = (sel.angle || 0) + (e.deltaY > 0 ? 1 : -1) * ((5 * Math.PI) / 180);
    renderInspector();
  }, { passive: false });

  if (btnPanMode) {
    btnPanMode.addEventListener('click', () => {
      setPanMode(!state.panMode);
      window.SoundEngine.playUiTick(state.panMode ? 520 : 440);
    });
  }
  btnZoomIn.addEventListener('click', () => setZoom(state.cam.zoom + 0.15));
  btnZoomOut.addEventListener('click', () => setZoom(state.cam.zoom - 0.15));
  btnZoomReset.addEventListener('click', resetCamera);

  // ==================== Keyboard Shortcuts ====================
  window.addEventListener('keydown', (e) => {
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT')) return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (state.mode === 'build') startSimulation();
      else resetSimulation();
      return;
    }

    if (e.code === 'Escape') {
      if (!saveModal.classList.contains('hidden')) {
        saveModal.classList.add('hidden');
      } else {
        setPanMode(false);
        setActiveTool('select');
        clearSelection();
      }
      return;
    }

    const k = e.key.toLowerCase();
    if (k === 'r' && state.mode === 'run') {
      resetSimulation();
      return;
    }
    if (k === 'g') { toggleGrid(); return; }
    if (k === 'm') {
      const next = window.SoundEngine.toggleMute();
      syncSoundUI();
      if (next !== 'mute') window.SoundEngine.playUiTick(540);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && k === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && k === 'y') {
      e.preventDefault();
      redo();
      return;
    }

    if (state.mode !== 'build') return;

    // Select All (Ctrl+A)
    if ((e.ctrlKey || e.metaKey) && k === 'a') {
      e.preventDefault();
      state.selectedIds = new Set(state.items.map((it) => it.id));
      state.selectedAnchors.clear();
      for (const r of state.ropes) {
        if (!r.a.itemId) state.selectedAnchors.add(anchorKey(r.id, 'a'));
        if (!r.b.itemId) state.selectedAnchors.add(anchorKey(r.id, 'b'));
      }
      state.selectedWireId = null;
      state.selectedRopeId = null;
      renderInspector();
      return;
    }

    if (k === 'w') {
      setActiveTool(state.tool === 'wire' ? 'select' : 'wire');
      return;
    }
    if (k === 't') {
      setActiveTool(state.tool === 'rope' ? 'select' : 'rope');
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selectedIds.size > 0 || state.selectedWireId || state.selectedRopeId) {
        e.preventDefault();
        deleteSelected();
      }
      return;
    }

    if (k === 'd' && state.selectedIds.size > 0) {
      e.preventDefault();
      duplicateSelected();
      return;
    }

    const sel = getSingleSelectedItem();
    if (sel && (k === 'q' || k === 'e')) {
      const cat = getCatalogItem(sel.type);
      if (cat && cat.rotatable) {
        pushUndo();
        sel.angle = (sel.angle || 0) + (k === 'e' ? 1 : -1) * ((5 * Math.PI) / 180);
        renderInspector();
      }
    }
  });

  // ==================== Toolbar Event Wiring ====================
  btnPlay.addEventListener('click', () => {
    if (state.mode === 'build') startSimulation();
    else resetSimulation();
  });

  btnReset.addEventListener('click', resetSimulation);

  btnSlowmo.addEventListener('click', () => {
    state.slowMo = !state.slowMo;
    btnSlowmo.classList.toggle('active', state.slowMo);
    window.SoundEngine.playUiTick(state.slowMo ? 340 : 540);
  });

  btnWireTool.addEventListener('click', () => {
    if (state.mode !== 'build') return;
    setActiveTool(state.tool === 'wire' ? 'select' : 'wire');
    window.SoundEngine.playUiTick(600);
  });

  btnRopeTool.addEventListener('click', () => {
    if (state.mode !== 'build') return;
    setActiveTool(state.tool === 'rope' ? 'select' : 'rope');
    window.SoundEngine.playUiTick(560);
  });

  btnUndo.addEventListener('click', undo);
  btnRedo.addEventListener('click', redo);

  function toggleGrid() {
    state.gridSnap = !state.gridSnap;
    btnGrid.classList.toggle('active', state.gridSnap);
    window.SoundEngine.playUiTick(480);
  }
  btnGrid.addEventListener('click', toggleGrid);

  btnClear.addEventListener('click', () => {
    if (state.mode === 'run') resetSimulation();
    if (state.items.length === 0 && state.ropes.length === 0) return;
    pushUndo();
    state.items = [];
    state.wires = [];
    state.ropes = [];
    clearSelection();
    updateEmptyHint();
    window.SoundEngine.playUiTick(300);
  });

  inspDupBtn.addEventListener('click', duplicateSelected);
  inspDelBtn.addEventListener('click', deleteSelected);

  // ==================== Save / Load System ====================
  function readSaves() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function writeSaves(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function renderSavedSlots() {
    const saves = readSaves();
    savedSlotsEl.innerHTML = '';
    if (saves.length === 0) {
      savedSlotsEl.innerHTML = '<div class="slot-empty">No saved blueprints yet. Build a mechanism and save it here!</div>';
      return;
    }

    saves.forEach((slot) => {
      const row = document.createElement('div');
      row.className = 'slot-item';
      const wCount = (slot.wires || []).length;
      const rCount = (slot.ropes || []).length;
      row.innerHTML = `
        <div class="slot-meta">
          <span class="slot-name">${escapeHtml(slot.name)}</span>
          <span class="slot-info">${slot.items.length} parts · ${wCount} wires · ${rCount} ropes · ${slot.savedAt}</span>
        </div>
        <div class="slot-btns">
          <button class="btn btn-small btn-load">Load</button>
          <button class="btn btn-small btn-danger btn-del-slot">Delete</button>
        </div>
      `;
      row.querySelector('.btn-load').addEventListener('click', () => {
        if (state.mode === 'run') resetSimulation();
        resetCamera();
        pushUndo();
        restoreBlueprint(slot);
        clearSelection();
        saveModal.classList.add('hidden');
        window.SoundEngine.playUiTick(600);
      });
      row.querySelector('.btn-del-slot').addEventListener('click', () => {
        writeSaves(readSaves().filter((s) => s.id !== slot.id));
        renderSavedSlots();
      });
      savedSlotsEl.appendChild(row);
    });
  }

  btnSaveModal.addEventListener('click', () => {
    renderSavedSlots();
    saveModal.classList.remove('hidden');
    saveNameInput.focus();
  });

  btnCloseModal.addEventListener('click', () => saveModal.classList.add('hidden'));
  saveModal.addEventListener('click', (e) => {
    if (e.target === saveModal) saveModal.classList.add('hidden');
  });

  btnSaveSlot.addEventListener('click', () => {
    const name = saveNameInput.value.trim() || `Mechanism #${readSaves().length + 1}`;
    const saves = readSaves();
    const snap = snapshotBlueprint();
    saves.unshift({
      id: `save_${Date.now()}`,
      name,
      savedAt: new Date().toLocaleString('en-US', { hour12: false }),
      ...snap,
    });
    writeSaves(saves);
    saveNameInput.value = '';
    renderSavedSlots();
    window.SoundEngine.playUiTick(660);
  });

  btnExportJson.addEventListener('click', () => {
    const data = JSON.stringify({ version: 3, ...snapshotBlueprint() }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diy-ball-rolling-mechanism-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  inputImportJson.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.items)) {
          if (state.mode === 'run') resetSimulation();
          resetCamera();
          pushUndo();
          restoreBlueprint(parsed);
          clearSelection();
          saveModal.classList.add('hidden');
          window.SoundEngine.playUiTick(640);
        }
      } catch {
        alert('Invalid blueprint file. Please select a .json file exported from this sandbox.');
      }
    };
    reader.readAsText(file);
    inputImportJson.value = '';
  });

  // ==================== Rendering ====================
  function drawTechGridBackground() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(-state.cam.x, -state.cam.y);

    const minX = Math.floor(state.cam.x / GRID_SIZE) * GRID_SIZE;
    const maxX = state.cam.x + viewW / state.cam.zoom + GRID_SIZE;
    const minY = Math.floor(state.cam.y / GRID_SIZE) * GRID_SIZE;
    const maxY = state.cam.y + viewH / state.cam.zoom + GRID_SIZE;

    const alpha = state.mode === 'build' ? (state.gridSnap ? 0.08 : 0.04) : 0.03;
    ctx.strokeStyle = `rgba(110, 152, 188, ${alpha})`;
    ctx.lineWidth = 1 / state.cam.zoom;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += GRID_SIZE) {
      ctx.moveTo(x + 0.5, minY);
      ctx.lineTo(x + 0.5, maxY);
    }
    for (let y = minY; y <= maxY; y += GRID_SIZE) {
      ctx.moveTo(minX, y + 0.5);
      ctx.lineTo(maxX, y + 0.5);
    }
    ctx.stroke();

    const minMajX = Math.floor(state.cam.x / 100) * 100;
    const minMajY = Math.floor(state.cam.y / 100) * 100;
    ctx.strokeStyle = `rgba(124, 176, 214, ${alpha * 1.75})`;
    ctx.beginPath();
    for (let x = minMajX; x <= maxX; x += 100) {
      ctx.moveTo(x + 0.5, minY);
      ctx.lineTo(x + 0.5, maxY);
    }
    for (let y = minMajY; y <= maxY; y += 100) {
      ctx.moveTo(minX, y + 0.5);
      ctx.lineTo(maxX, y + 0.5);
    }
    ctx.stroke();

    ctx.restore();
  }

  function drawAllWires() {
    for (const wire of state.wires) {
      const from = getItemById(wire.fromId);
      const to = getItemById(wire.toId);
      if (!from || !to) continue;

      const p1 = getWirePortPos(from);
      const p2 = getWirePortPos(to);
      const cp = getWireControlPoint(p1, p2);
      const selected = state.selectedWireId === wire.id;

      let energized = false;
      if (state.mode === 'run') {
        const srcEntry = state.physicsMap.get(wire.fromId);
        energized = !!(srcEntry && srcEntry.runtime.buttonActive);
      }

      const isReverse = (from.action || 'power') === 'reverse';
      const activeColor = isReverse ? PALETTE.crimsonBright : PALETTE.emeraldBright;
      const idleColor = isReverse ? 'rgba(181, 76, 90, 0.55)' : 'rgba(95, 150, 191, 0.56)';

      ctx.save();
      if (selected) {
        ctx.strokeStyle = '#dde7f2';
        ctx.lineWidth = 5.5 / state.cam.zoom;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.strokeStyle = energized ? activeColor : idleColor;
      ctx.lineWidth = (energized ? 2.6 : 2.0) / state.cam.zoom;
      if (energized) {
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = 6;
      } else {
        ctx.setLineDash([6 / state.cam.zoom, 5 / state.cam.zoom]);
      }
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (energized || state.mode === 'build') {
        const t = (state.timeSec * (energized ? 1.3 : 0.42)) % 1;
        const mt = 1 - t;
        const px = mt * mt * p1.x + 2 * mt * t * cp.x + t * t * p2.x;
        const py = mt * mt * p1.y + 2 * mt * t * cp.y + t * t * p2.y;
        ctx.fillStyle = energized ? '#eaf4fa' : activeColor;
        ctx.beginPath();
        ctx.arc(px, py, (energized ? 3.5 : 2.5) / state.cam.zoom, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = energized ? activeColor : PALETTE.blueBright;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 3.6 / state.cam.zoom, 0, Math.PI * 2);
      ctx.arc(p2.x, p2.y, 3.6 / state.cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (state.dragMode === 'wire-drag' && state.wireDragFromId) {
      const from = getItemById(state.wireDragFromId);
      if (from) {
        const p1 = getWirePortPos(from);
        const p2 = state.hoverWorld;
        const cp = getWireControlPoint(p1, p2);
        ctx.save();
        ctx.strokeStyle = PALETTE.blueBright;
        ctx.lineWidth = 2.2 / state.cam.zoom;
        ctx.setLineDash([6 / state.cam.zoom, 4 / state.cam.zoom]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawAllRopes() {
    for (const rope of state.ropes) {
      const p1 = getRopeEndPos(rope.a);
      const p2 = getRopeEndPos(rope.b);
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const slack = Math.max(0, rope.length - dist);
      const sag = slack > 1 ? Math.sqrt(Math.max(0, rope.length * rope.length - dist * dist)) * 0.42 : 0;
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2 + sag;
      const taut = dist >= rope.length - 2;
      const selected = state.selectedRopeId === rope.id;

      ctx.save();
      if (selected) {
        ctx.strokeStyle = '#dde7f2';
        ctx.lineWidth = 6.5 / state.cam.zoom;
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.strokeStyle = taut ? PALETTE.brass : '#7e93ab';
      ctx.lineWidth = 3.0 / state.cam.zoom;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = taut ? PALETTE.brassBright : '#bdcde0';
      ctx.lineWidth = 1.1 / state.cam.zoom;
      ctx.setLineDash([4 / state.cam.zoom, 4 / state.cam.zoom]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      [
        { end: rope.a, endKey: 'a', pos: p1 },
        { end: rope.b, endKey: 'b', pos: p2 },
      ].forEach(({ end, endKey, pos }) => {
        if (!end.itemId) {
          const isAnchorSelected = state.selectedAnchors.has(anchorKey(rope.id, endKey));
          if (isAnchorSelected) {
            ctx.strokeStyle = PALETTE.blueBright;
            ctx.lineWidth = 1.8 / state.cam.zoom;
            ctx.setLineDash([3 / state.cam.zoom, 3 / state.cam.zoom]);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, 12 / state.cam.zoom, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.fillStyle = '#253142';
          ctx.strokeStyle = PALETTE.brass;
          ctx.lineWidth = 1.5 / state.cam.zoom;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 6.8 / state.cam.zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          drawMetalBolt(ctx, pos.x, pos.y, 3.0 / state.cam.zoom, PALETTE.brass);
        } else {
          ctx.fillStyle = PALETTE.brass;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 4.0 / state.cam.zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#101824';
          ctx.lineWidth = 1.1 / state.cam.zoom;
          ctx.stroke();
        }
      });
      ctx.restore();
    }

    if (state.tool === 'rope' && state.ropeStartEnd) {
      const p1 = { x: state.ropeStartEnd.x, y: state.ropeStartEnd.y };
      const snapObj = findTopmostItem(state.hoverWorld.x, state.hoverWorld.y, (it) => isRopeAttachable(it.type));
      const p2 = snapObj
        ? { x: snapObj.x, y: snapObj.y }
        : { x: snapVal(state.hoverWorld.x), y: snapVal(state.hoverWorld.y) };
      const dist = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y));

      ctx.save();
      ctx.strokeStyle = PALETTE.brassBright;
      ctx.lineWidth = 2.4 / state.cam.zoom;
      ctx.setLineDash([6 / state.cam.zoom, 4 / state.cam.zoom]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = PALETTE.brassBright;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 4.8 / state.cam.zoom, 0, Math.PI * 2);
      ctx.arc(p2.x, p2.y, 4.8 / state.cam.zoom, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `bold ${11 / state.cam.zoom}px ui-monospace, monospace`;
      ctx.fillStyle = PALETTE.brassBright;
      ctx.fillText(`${dist}px`, (p1.x + p2.x) / 2 + 8 / state.cam.zoom, (p1.y + p2.y) / 2 - 6 / state.cam.zoom);
      ctx.restore();
    }
  }

  function drawToolOverlays() {
    if (state.tool === 'wire' || state.dragMode === 'wire-drag') {
      const dragging = state.dragMode === 'wire-drag';
      for (const it of state.items) {
        if (!dragging && isWireSource(it.type)) {
          const p = getWirePortPos(it);
          ctx.save();
          ctx.strokeStyle = PALETTE.blueBright;
          ctx.lineWidth = 1.8 / state.cam.zoom;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 12 / state.cam.zoom, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (isWireTarget(it.type)) {
          const p = getWirePortPos(it);
          const pulse = 1 + Math.sin(state.timeSec * 5.5) * 0.14;
          ctx.save();
          ctx.strokeStyle = dragging ? PALETTE.emeraldBright : 'rgba(124, 176, 214, 0.5)';
          ctx.lineWidth = (dragging ? 2.3 : 1.4) / state.cam.zoom;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (14 * pulse) / state.cam.zoom, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    if (state.tool === 'rope') {
      for (const it of state.items) {
        if (!isRopeAttachable(it.type)) continue;
        ctx.save();
        ctx.strokeStyle = 'rgba(196, 150, 84, 0.65)';
        ctx.lineWidth = 1.8 / state.cam.zoom;
        ctx.setLineDash([4 / state.cam.zoom, 4 / state.cam.zoom]);
        ctx.beginPath();
        ctx.arc(it.x, it.y, 24 / state.cam.zoom, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawItemSelectionOutline(item) {
    ctx.save();
    ctx.strokeStyle = PALETTE.blueBright;
    ctx.lineWidth = 1.6 / state.cam.zoom;
    ctx.setLineDash([5 / state.cam.zoom, 4 / state.cam.zoom]);

    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle || 0);
    if (item.type === 'ball') {
      ctx.beginPath();
      ctx.arc(0, 0, (item.radius || 18) + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === 'magnet') {
      ctx.beginPath();
      ctx.arc(0, 0, (item.radius || 22) + 8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === 'spinner') {
      ctx.beginPath();
      ctx.arc(0, 0, (item.size || 96) / 2 + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const w = (item.width || 60) + 10;
      const h = (item.height || 24) + 10;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  function drawSelectionOverlays() {
    const selected = getSelectedItems();
    if (selected.length === 0) return;

    // Draw individual outlines on every selected item
    for (const item of selected) {
      drawItemSelectionOutline(item);
    }

    // If multi-select, draw the enclosing group frame
    if (hasMultiSelection()) {
      const gb = getGroupBounds();
      if (gb) {
        const pad = 10 / state.cam.zoom;
        ctx.save();
        ctx.fillStyle = 'rgba(95, 150, 191, 0.06)';
        ctx.strokeStyle = 'rgba(132, 180, 214, 0.65)';
        ctx.lineWidth = 1.4 / state.cam.zoom;
        ctx.setLineDash([6 / state.cam.zoom, 4 / state.cam.zoom]);
        ctx.fillRect(gb.minX - pad, gb.minY - pad, gb.maxX - gb.minX + pad * 2, gb.maxY - gb.minY + pad * 2);
        ctx.strokeRect(gb.minX - pad, gb.minY - pad, gb.maxX - gb.minX + pad * 2, gb.maxY - gb.minY + pad * 2);
        ctx.restore();
      }
      return;
    }

    // Single selection -> draw resize/rotate/wire handles
    const item = selected[0];
    const handles = getHandlesForItem(item);
    handles.forEach((h) => {
      if (h.kind === 'rotate') {
        ctx.save();
        ctx.strokeStyle = PALETTE.blueBright;
        ctx.lineWidth = 1.4 / state.cam.zoom;
        ctx.beginPath();
        ctx.moveTo(item.x, item.y);
        ctx.lineTo(h.x, h.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      const isWireH = h.kind === 'wire-port';
      const accent = isWireH ? PALETTE.emeraldBright : PALETTE.blueBright;
      ctx.fillStyle = isWireH ? '#122920' : '#132030';
      ctx.beginPath();
      ctx.arc(h.x, h.y, 8.5 / state.cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8 / state.cam.zoom;
      ctx.stroke();
      if (isWireH) {
        ctx.fillStyle = PALETTE.emeraldBright;
        ctx.font = `bold ${10 / state.cam.zoom}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡', h.x, h.y + 0.5 / state.cam.zoom);
      } else {
        drawMetalBolt(ctx, h.x, h.y, 4.3 / state.cam.zoom, accent);
      }
      ctx.restore();
    });
  }

  function drawMarqueeBox() {
    if (state.dragMode !== 'marquee') return;
    const x = Math.min(state.marqueeStartWorld.x, state.marqueeEndWorld.x);
    const y = Math.min(state.marqueeStartWorld.y, state.marqueeEndWorld.y);
    const w = Math.abs(state.marqueeEndWorld.x - state.marqueeStartWorld.x);
    const h = Math.abs(state.marqueeEndWorld.y - state.marqueeStartWorld.y);
    if (w < 2 && h < 2) return;

    ctx.save();
    ctx.fillStyle = 'rgba(95, 150, 191, 0.14)';
    ctx.strokeStyle = 'rgba(132, 180, 214, 0.85)';
    ctx.lineWidth = 1.4 / state.cam.zoom;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function updateAndDrawEffects(dt) {
    if (state.mode === 'run') {
      state.trails.forEach((pts, itemId) => {
        if (pts.length < 2) return;
        const entry = state.physicsMap.get(itemId);
        const isRed = entry && entry.item.material === 'rubber';
        const rgb = isRed ? '181, 76, 90' : '124, 176, 214';
        for (let i = 1; i < pts.length; i++) {
          const alpha = (i / pts.length) * 0.34;
          ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
          ctx.lineWidth = (i / pts.length) * 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
      });
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.vy += (p.isBurst ? 0.16 : 0.24) * dt * 60;
      p.vx *= 0.99;
      p.rot += p.vRot * dt * 60;
      p.life -= p.decay * dt * 60;

      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.isBurst) {
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ==================== Main Loop ====================
  let lastFrameTime = performance.now();

  function loop(now) {
    const rawDt = Math.min(0.067, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    const timeScale = state.slowMo && state.mode === 'run' ? 0.4 : 1.0;
    const dt = rawDt * timeScale;
    state.timeSec += dt;

    if (state.mode === 'run' && state.engine) {
      const fixedStepMs = 1000 / 120;
      state.simAccum += dt * 1000;
      let steps = 0;
      while (state.simAccum >= fixedStepMs && steps < 10) {
        Engine.update(state.engine, fixedStepMs);
        state.simAccum -= fixedStepMs;
        steps++;
      }

      state.physicsMap.forEach((entry, itemId) => {
        const rt = entry.runtime;
        if (rt.springAnim > 0) rt.springAnim = Math.max(0, rt.springAnim - dt * 5.2);

        if (entry.item.type === 'ball' && entry.mainBody) {
          const pos = entry.mainBody.position;
          let pts = state.trails.get(itemId);
          if (!pts) {
            pts = [];
            state.trails.set(itemId, pts);
          }
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(pos.x - last.x, pos.y - last.y) > 4) {
            pts.push({ x: pos.x, y: pos.y });
            if (pts.length > 24) pts.shift();
          }
        }
      });
    }

    drawTechGridBackground();

    ctx.save();
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(-state.cam.x, -state.cam.y);

    drawAllWires();
    updateAndDrawEffects(dt);

    const drawOrder = (t) => {
      if (t === 'gravity' || t === 'magnet') return 0;
      if (t === 'ramp' || t === 'conveyor' || t === 'spring' || t === 'btn_once' || t === 'btn_toggle') return 1;
      if (t === 'seesaw' || t === 'spinner' || t === 'flag') return 2;
      return 3;
    };

    const sortedItems = [...state.items].sort((a, b) => drawOrder(a.type) - drawOrder(b.type));

    for (const item of sortedItems) {
      if (state.mode === 'run') {
        const entry = state.physicsMap.get(item.id);
        const pose =
          entry && entry.mainBody && !entry.mainBody.isStatic
            ? { x: entry.mainBody.position.x, y: entry.mainBody.position.y, angle: entry.mainBody.angle }
            : { x: item.x, y: item.y, angle: item.angle || 0 };
        drawPart(ctx, item, pose, entry ? entry.runtime : null, state.timeSec, false);
      } else {
        let buildPowered = true;
        if (isWireTarget(item.type)) {
          const hasPowerWire = state.wires.some((w) => {
            if (w.toId !== item.id) return false;
            const src = getItemById(w.fromId);
            return src && (src.action || 'power') === 'power';
          });
          if (hasPowerWire) buildPowered = !!item.startOn;
        }
        drawPart(
          ctx,
          item,
          { x: item.x, y: item.y, angle: item.angle || 0 },
          { running: false, powered: buildPowered, effectiveDir: item.dir || 1 },
          state.timeSec,
          false
        );
      }
    }

    drawAllRopes();

    if (state.mode === 'build') {
      drawToolOverlays();
      drawSelectionOverlays();
      drawMarqueeBox();

      const ghostType = state.paletteDragType || (state.tool === 'place' ? state.placingType : null);
      if (ghostType && state.hoverInside) {
        const ghost = createItemAt(ghostType, state.hoverWorld.x, state.hoverWorld.y);
        if (ghost) {
          drawPart(ctx, ghost, { x: ghost.x, y: ghost.y, angle: ghost.angle || 0 }, { running: false, powered: true }, state.timeSec, true);
        }
      }
    }

    ctx.restore();

    // Brushed alloy bottom deck trim
    ctx.fillStyle = '#101723';
    ctx.fillRect(0, viewH - 5, viewW, 5);
    ctx.fillStyle = 'rgba(124, 176, 214, 0.32)';
    ctx.fillRect(0, viewH - 5, viewW, 1.2);

    requestAnimationFrame(loop);
  }

  // ==================== Init ====================
  function init() {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(resizeCanvas).observe(stageWrap);
    }
    buildPalette();
    syncSoundUI();
    updateEmptyHint();
    updateTransportUI();
    requestAnimationFrame(loop);
  }

  init();
})();
