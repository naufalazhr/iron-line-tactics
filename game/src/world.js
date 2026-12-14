// The battle's rules and state, with no drawing and no browser in it: an 8x8 terrain grid, two
// squads sharing the same unit rules, initiative slots, movement, attacks, healing, turrets and a
// deterministic enemy AI. update() advances animations and enemy beats; every public action changes
// state immediately so a screenshot can stage any turn without running the clock.
import { ANIM, COMBAT, DEPLOYMENT, GRID, LOG_LINES, TERRAIN, UNIT_TYPES } from './config.js';

export const SIDE_PLAYER = 'player';
export const SIDE_ENEMY = 'enemy';

export const PHASE_SELECT = 'select';
export const PHASE_MOVE = 'move';
export const PHASE_ACT = 'act';
export const PHASE_ENEMY = 'enemy';
export const PHASE_ANIM = 'anim';
export const PHASE_PAUSE = 'pause';
export const PHASE_OVER = 'over';

export const OUTCOME_VICTORY = 'victory';
export const OUTCOME_DEFEAT = 'defeat';

const DIRECTIONS = [
  { dc: 0, dr: -1 },
  { dc: 1, dr: 0 },
  { dc: 0, dr: 1 },
  { dc: -1, dr: 0 },
];

const cellKey = (c, r) => `${c},${r}`;

function inBounds(c, r) {
  return c >= 0 && c < GRID.cols && r >= 0 && r < GRID.rows;
}

function opposite(direction) {
  return (direction + 2) % 4;
}

function distance(a, b) {
  return Math.abs(a.c - b.c) + Math.abs(a.r - b.r);
}

function directionBetween(fromC, fromR, toC, toR) {
  const dc = toC - fromC;
  const dr = toR - fromR;
  if (Math.abs(dc) >= Math.abs(dr)) return dc >= 0 ? 1 : 3;
  return dr >= 0 ? 2 : 0;
}

export function createWorld(random) {
  const state = {
    grid: buildGrid(random),
    units: [],
    slots: [],
    slotIndex: 0,
    round: 1,
    phase: PHASE_SELECT,
    activeSide: SIDE_PLAYER,
    activeUnitId: null,
    selectedId: null,
    cursor: { c: 3, r: 6 },
    moveMap: new Map(),
    path: [],
    targets: { enemies: [], allies: [], deploy: [] },
    log: [],
    notice: '',
    noticeSeq: 0,
    outcome: null,
    time: 0,
    anim: null,
    enemyPlan: null,
    pauseTimer: 0,
    pending: null,
    shake: 0,
    floats: [],
    turretSerial: 0,
  };

  function notify(message) {
    state.notice = message;
    state.noticeSeq += 1;
  }

  function pushLog(line) {
    state.log.push(line);
    if (state.log.length > LOG_LINES) state.log.splice(0, state.log.length - LOG_LINES);
  }

  function byId(id) {
    for (let index = 0; index < state.units.length; index += 1) {
      if (state.units[index].id === id) return state.units[index];
    }
    return null;
  }

  function unitAt(c, r, ignoreId) {
    for (let index = 0; index < state.units.length; index += 1) {
      const unit = state.units[index];
      if (unit.alive && unit.id !== ignoreId && unit.c === c && unit.r === r) return unit;
    }
    return null;
  }

  function terrainAt(c, r) {
    return state.grid[r][c].terrain;
  }

  function isWater(c, r) {
    return terrainAt(c, r) === TERRAIN.WATER;
  }

  function label(unit) {
    return unit.side === SIDE_PLAYER ? `Your ${unit.name}` : `Enemy ${unit.name}`;
  }

  function createUnit(side, typeKey, c, r, suffix) {
    const spec = UNIT_TYPES[typeKey];
    return {
      id: `${side}-${typeKey}${suffix === undefined ? '' : `-${suffix}`}`,
      side,
      type: typeKey,
      name: spec.name,
      short: spec.short,
      role: spec.role,
      maxHp: spec.maxHp,
      hp: spec.maxHp,
      damage: spec.damage,
      heal: spec.heal ?? 0,
      move: spec.move,
      range: spec.range,
      initiative: spec.initiative,
      c,
      r,
      facing: side === SIDE_PLAYER ? 0 : 2,
      acted: false,
      alive: true,
      deployed: false,
      flash: 0,
    };
  }

  function reset() {
    state.units = [];
    state.turretSerial = 0;
    for (const spot of DEPLOYMENT.player) state.units.push(createUnit(SIDE_PLAYER, spot.type, spot.c, spot.r));
    for (const spot of DEPLOYMENT.enemy) state.units.push(createUnit(SIDE_ENEMY, spot.type, spot.c, spot.r));
    state.slots = [];
    state.slotIndex = 0;
    state.round = 1;
    state.phase = PHASE_SELECT;
    state.activeSide = SIDE_PLAYER;
    state.activeUnitId = null;
    state.selectedId = null;
    state.cursor = { c: 3, r: 6 };
    state.moveMap = new Map();
    state.path = [];
    state.targets = { enemies: [], allies: [], deploy: [] };
    state.log = [];
    state.outcome = null;
    state.time = 0;
    state.anim = null;
    state.enemyPlan = null;
    state.pauseTimer = 0;
    state.pending = null;
    state.shake = 0;
    state.floats = [];
  }

  function buildSlots() {
    state.slots = state.units
      .filter((unit) => unit.alive)
      .slice()
      .sort((a, b) => {
        if (a.initiative !== b.initiative) return b.initiative - a.initiative;
        if (a.side !== b.side) return a.side === SIDE_PLAYER ? -1 : 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      })
      .map((unit) => ({ unitId: unit.id, side: unit.side, auto: unit.role === 'turret' }));
    state.slotIndex = 0;
  }

  function readyPlayers() {
    return state.units.filter(
      (unit) => unit.side === SIDE_PLAYER && unit.alive && !unit.acted && unit.role !== 'turret',
    );
  }

  function isSelectable(unit) {
    return Boolean(
      unit &&
        state.phase === PHASE_SELECT &&
        unit.side === SIDE_PLAYER &&
        unit.alive &&
        !unit.acted &&
        unit.role !== 'turret',
    );
  }

  function clearSelection() {
    state.moveMap = new Map();
    state.path = [];
    state.targets = { enemies: [], allies: [], deploy: [] };
  }

  function start() {
    reset();
    for (const unit of state.units) unit.acted = false;
    buildSlots();
    pushLog('Round 1. Hold the line.');
    advanceSlot();
  }

  function startRound() {
    state.round += 1;
    for (const unit of state.units) if (unit.alive) unit.acted = false;
    state.activeUnitId = null;
    state.selectedId = null;
    clearSelection();
    pushLog(`Round ${state.round}.`);
    buildSlots();
    advanceSlot();
  }

  function advanceSlot() {
    if (state.outcome) return;
    while (state.slotIndex < state.slots.length) {
      const slot = state.slots[state.slotIndex];
      state.slotIndex += 1;
      const unit = byId(slot.unitId);
      if (!unit || !unit.alive || unit.acted) continue;

      if (slot.auto) {
        beginAutoUnit(unit);
        return;
      }

      if (slot.side === SIDE_PLAYER) {
        const ready = readyPlayers();
        if (ready.length === 0) continue;
        state.activeSide = SIDE_PLAYER;
        state.activeUnitId = null;
        state.selectedId = null;
        state.phase = PHASE_SELECT;
        clearSelection();
        const cursorUnit = unitAt(state.cursor.c, state.cursor.r);
        if (!cursorUnit || !cursorUnit.alive || cursorUnit.side !== SIDE_PLAYER || cursorUnit.acted) {
          state.cursor = { c: ready[0].c, r: ready[0].r };
        }
        notify(`Round ${state.round}. Your move. Choose a ready unit.`);
        return;
      }

      beginEnemyTurn(unit);
      return;
    }
    startRound();
  }

  function beginAutoUnit(unit) {
    state.activeSide = unit.side;
    state.activeUnitId = unit.id;
    state.selectedId = null;
    state.phase = PHASE_ENEMY;
    clearSelection();
    notify(`${label(unit)} opens fire.`);
    const target = weakestInRange(unit.c, unit.r, unit);
    if (target) attackTarget(unit, target);
    else {
      unit.facing = directionBetween(unit.c, unit.r, unit.c, unit.r + (unit.side === SIDE_PLAYER ? -1 : 1));
      pushLog(`${label(unit)} holds position.`);
      notify(`${label(unit)} holds position.`);
    }
    if (state.outcome) return;
    state.phase = PHASE_PAUSE;
    state.pauseTimer = ANIM.damageHold;
    state.pending = { kind: 'finishEnemy', unitId: unit.id };
  }

  function selectUnit(unit) {
    state.selectedId = unit.id;
    state.activeUnitId = unit.id;
    state.activeSide = SIDE_PLAYER;
    state.phase = PHASE_MOVE;
    state.cursor = { c: unit.c, r: unit.r };
    state.moveMap = reachableMap(unit);
    state.path = [];
    state.targets = { enemies: [], allies: [], deploy: [] };
    notify(`${label(unit)} selected. Move up to ${unit.move} tiles.`);
  }

  function selectUnitById(id) {
    if (state.phase !== PHASE_SELECT) return false;
    const unit = byId(id);
    if (!isSelectable(unit)) return false;
    selectUnit(unit);
    return true;
  }

  function selectAt(c, r) {
    if (state.phase !== PHASE_SELECT) return false;
    const unit = unitAt(c, r);
    if (unit && isSelectable(unit)) {
      selectUnit(unit);
      return true;
    }
    state.cursor = { c, r };
    return false;
  }

  function setCursor(c, r) {
    if (!inBounds(c, r)) return;
    if (state.phase !== PHASE_SELECT && state.phase !== PHASE_MOVE && state.phase !== PHASE_ACT) return;
    state.cursor = { c, r };
    if (state.phase === PHASE_MOVE) state.path = pathToCursor();
  }

  function moveCursor(dc, dr) {
    setCursor(state.cursor.c + dc, state.cursor.r + dr);
  }

  function pathToCursor() {
    const unit = byId(state.selectedId);
    if (!unit) return [];
    const map = state.moveMap;
    let nodeKey = cellKey(state.cursor.c, state.cursor.r);
    if (!map.has(nodeKey)) return [];
    const path = [];
    while (nodeKey !== null) {
      const [c, r] = nodeKey.split(',').map(Number);
      path.push({ c, r });
      const node = map.get(nodeKey);
      nodeKey = node.prev;
    }
    path.reverse();
    return path;
  }

  function commitMove(c, r) {
    const unit = byId(state.selectedId);
    if (!unit) return;
    const node = state.moveMap.get(cellKey(c, r));
    if (!node) {
      notify('That tile is out of reach.');
      return;
    }
    const path = pathToCursor();
    if (path.length <= 1) {
      enterActPhase(unit);
      return;
    }
    const last = path[path.length - 1];
    const before = path[path.length - 2];
    unit.facing = directionBetween(before.c, before.r, last.c, last.r);
    unit.c = last.c;
    unit.r = last.r;
    state.cursor = { c: last.c, r: last.r };
    state.phase = PHASE_ANIM;
    state.anim = {
      unitId: unit.id,
      path: path.map((step) => ({ c: step.c, r: step.r })),
      elapsed: 0,
      duration: ANIM.move,
      after: 'player',
    };
    state.moveMap = new Map();
    state.path = [];
    state.targets = { enemies: [], allies: [], deploy: [] };
    notify(`${label(unit)} moves.`);
  }

  function enterActPhase(unit) {
    state.phase = PHASE_ACT;
    state.path = [];
    state.targets = collectTargets(unit);
    const count = state.targets.enemies.length + state.targets.allies.length + state.targets.deploy.length;
    if (count === 0) notify(`${label(unit)} has no targets in range. Press Space to wait.`);
    else if (state.targets.allies.length > 0) notify(`${label(unit)} can heal an adjacent ally, attack a target, or wait.`);
    else if (state.targets.deploy.length > 0) notify(`${label(unit)} can deploy a turret, attack a target, or wait.`);
    else notify(`${label(unit)} can attack ${state.targets.enemies.length} target${state.targets.enemies.length === 1 ? '' : 's'}, or wait.`);
  }

  function collectTargets(unit) {
    const targets = { enemies: [], allies: [], deploy: [] };
    for (const other of state.units) {
      if (!other.alive || other.id === unit.id) continue;
      const reach = distance(unit, other);
      if (other.side !== unit.side && reach <= unit.range) targets.enemies.push(other.id);
      if (other.side === unit.side && unit.role === 'medic' && reach === 1 && other.hp < other.maxHp) {
        targets.allies.push(other.id);
      }
    }
    if (unit.role === 'engineer' && !unit.deployed) {
      for (const direction of DIRECTIONS) {
        const c = unit.c + direction.dc;
        const r = unit.r + direction.dr;
        if (!inBounds(c, r) || isWater(c, r) || unitAt(c, r)) continue;
        targets.deploy.push({ c, r });
      }
    }
    return targets;
  }

  function activateAt(c, r) {
    if (state.phase === PHASE_SELECT) {
      selectAt(c, r);
      return;
    }
    if (state.phase === PHASE_MOVE) {
      const unit = byId(state.selectedId);
      if (!unit) return;
      if (unit.c === c && unit.r === r) {
        enterActPhase(unit);
        return;
      }
      state.cursor = { c, r };
      commitMove(c, r);
      return;
    }
    if (state.phase !== PHASE_ACT) return;
    const active = byId(state.activeUnitId);
    if (!active) return;
    const enemyId = state.targets.enemies.find((id) => {
      const target = byId(id);
      return target && target.c === c && target.r === r;
    });
    if (enemyId) {
      state.cursor = { c, r };
      attackTarget(active, byId(enemyId));
      endPlayerAction(active);
      return;
    }
    const allyId = state.targets.allies.find((id) => {
      const target = byId(id);
      return target && target.c === c && target.r === r;
    });
    if (allyId) {
      state.cursor = { c, r };
      healTarget(active, byId(allyId));
      endPlayerAction(active);
      return;
    }
    const deploy = state.targets.deploy.find((spot) => spot.c === c && spot.r === r);
    if (deploy) {
      state.cursor = { c, r };
      deployTurret(active, c, r);
      endPlayerAction(active);
      return;
    }
    if (active.c === c && active.r === r) {
      waitAction();
      return;
    }
    state.cursor = { c, r };
    notify('Choose a highlighted target, or press Space to wait.');
  }

  function confirm() {
    if (state.phase === PHASE_SELECT) {
      if (!selectAt(state.cursor.c, state.cursor.r)) notify('Choose a ready unit.');
      return;
    }
    if (state.phase === PHASE_MOVE) {
      activateAt(state.cursor.c, state.cursor.r);
      return;
    }
    if (state.phase === PHASE_ACT) {
      const active = byId(state.activeUnitId);
      if (!active) return;
      if (active.c === state.cursor.c && active.r === state.cursor.r) {
        waitAction();
        return;
      }
      const hasTarget =
        state.targets.enemies.some((id) => {
          const unit = byId(id);
          return unit && unit.c === state.cursor.c && unit.r === state.cursor.r;
        }) ||
        state.targets.allies.some((id) => {
          const unit = byId(id);
          return unit && unit.c === state.cursor.c && unit.r === state.cursor.r;
        }) ||
        state.targets.deploy.some((spot) => spot.c === state.cursor.c && spot.r === state.cursor.r);
      if (hasTarget) activateAt(state.cursor.c, state.cursor.r);
      else notify('No target there. Press Space to wait.');
    }
  }

  function waitAction() {
    if (state.phase !== PHASE_ACT) return;
    const unit = byId(state.activeUnitId);
    if (!unit) return;
    const target = nearestEnemyUnit(unit);
    if (target) unit.facing = directionBetween(unit.c, unit.r, target.c, target.r);
    pushLog(`${label(unit)} waits.`);
    notify(`${label(unit)} waits.`);
    endPlayerAction(unit);
  }

  function cancel() {
    if (state.phase !== PHASE_MOVE) return;
    state.selectedId = null;
    state.activeUnitId = null;
    state.phase = PHASE_SELECT;
    clearSelection();
    notify('Selection cleared. Choose a ready unit.');
  }

  function endPlayerAction(unit) {
    unit.acted = true;
    state.selectedId = null;
    if (state.outcome) {
      state.phase = PHASE_OVER;
      state.activeUnitId = null;
      return;
    }
    state.phase = PHASE_PAUSE;
    state.pauseTimer = ANIM.damageHold;
    state.pending = { kind: 'advance' };
  }

  function addFloat(c, r, text, color) {
    state.floats.push({ c, r, text, color, age: 0, life: ANIM.floatTime });
  }

  function attackTarget(attacker, target) {
    if (!attacker || !target || !target.alive) return false;
    const result = damageFor(attacker, target);
    target.hp = Math.max(0, target.hp - result.damage);
    target.flash = ANIM.flash;
    attacker.facing = directionBetween(attacker.c, attacker.r, target.c, target.r);
    state.shake = ANIM.shake;
    addFloat(target.c, target.r, `-${result.damage}`, 'damage');
    const tags = [];
    if (result.cover) tags.push('cover');
    if (result.facing === 'rear') tags.push('rear');
    else if (result.facing === 'front') tags.push('front');
    const suffix = tags.length > 0 ? ` (${tags.join(', ')})` : '';
    let line = `${label(attacker)} hits ${label(target)} for ${result.damage}${suffix}.`;
    if (target.hp === 0) {
      target.alive = false;
      line += ` ${label(target)} falls.`;
    }
    pushLog(line);
    notify(line);
    checkOutcome();
    return true;
  }

  function healTarget(healer, target) {
    if (!healer || !target || !target.alive) return false;
    const amount = Math.min(healer.heal, target.maxHp - target.hp);
    target.hp += amount;
    healer.facing = directionBetween(healer.c, healer.r, target.c, target.r);
    addFloat(target.c, target.r, `+${amount}`, 'heal');
    const line = `${label(healer)} heals ${label(target)} for ${amount}.`;
    pushLog(line);
    notify(line);
    return true;
  }

  function deployTurret(engineer, c, r) {
    if (engineer.role !== 'engineer' || engineer.deployed) return false;
    if (!inBounds(c, r) || isWater(c, r) || unitAt(c, r)) return false;
    state.turretSerial += 1;
    const turret = createUnit(engineer.side, 'turret', c, r, state.turretSerial);
    turret.acted = true;
    engineer.deployed = true;
    engineer.facing = directionBetween(engineer.c, engineer.r, c, r);
    state.units.push(turret);
    addFloat(c, r, 'TURRET', 'heal');
    const line = `${label(engineer)} deploys a turret.`;
    pushLog(line);
    notify(line);
    return true;
  }

  function damageFor(attacker, target) {
    let damage = attacker.damage;
    const cover = terrainAt(target.c, target.r) === TERRAIN.COVER;
    if (cover) damage *= COMBAT.coverMultiplier;
    const attackDirection = directionBetween(target.c, target.r, attacker.c, attacker.r);
    let facing = 'side';
    if (target.facing === attackDirection) {
      damage *= COMBAT.frontMultiplier;
      facing = 'front';
    } else if (target.facing === opposite(attackDirection)) {
      damage *= COMBAT.rearMultiplier;
      facing = 'rear';
    }
    return { damage: Math.max(COMBAT.minimumDamage, Math.round(damage)), cover, facing };
  }

  function checkOutcome() {
    if (state.outcome) return true;
    const playerAlive = state.units.some((unit) => unit.side === SIDE_PLAYER && unit.alive);
    const enemyAlive = state.units.some((unit) => unit.side === SIDE_ENEMY && unit.alive);
    if (!enemyAlive) {
      state.outcome = OUTCOME_VICTORY;
      state.phase = PHASE_OVER;
      state.activeUnitId = null;
      state.selectedId = null;
      state.pending = null;
      state.anim = null;
      pushLog('Victory. The line holds.');
      notify('Victory. All enemy units are down.');
      return true;
    }
    if (!playerAlive) {
      state.outcome = OUTCOME_DEFEAT;
      state.phase = PHASE_OVER;
      state.activeUnitId = null;
      state.selectedId = null;
      state.pending = null;
      state.anim = null;
      pushLog('Defeat. The line is broken.');
      notify('Defeat. All your units are down.');
      return true;
    }
    return false;
  }

  function reachableMap(unit) {
    const map = new Map();
    const startKey = cellKey(unit.c, unit.r);
    map.set(startKey, { cost: 0, prev: null });
    const queue = [{ c: unit.c, r: unit.r, cost: 0 }];
    for (let index = 0; index < queue.length; index += 1) {
      const node = queue[index];
      if (node.cost >= unit.move) continue;
      for (const direction of DIRECTIONS) {
        const c = node.c + direction.dc;
        const r = node.r + direction.dr;
        if (!inBounds(c, r) || isWater(c, r) || unitAt(c, r, unit.id)) continue;
        const key = cellKey(c, r);
        if (map.has(key)) continue;
        map.set(key, { cost: node.cost + 1, prev: cellKey(node.c, node.r) });
        queue.push({ c, r, cost: node.cost + 1 });
      }
    }
    return map;
  }

  function distanceMap(fromC, fromR) {
    const map = new Map();
    if (!inBounds(fromC, fromR) || isWater(fromC, fromR)) return map;
    const startKey = cellKey(fromC, fromR);
    map.set(startKey, 0);
    const queue = [{ c: fromC, r: fromR }];
    for (let index = 0; index < queue.length; index += 1) {
      const node = queue[index];
      const nextDistance = map.get(cellKey(node.c, node.r)) + 1;
      for (const direction of DIRECTIONS) {
        const c = node.c + direction.dc;
        const r = node.r + direction.dr;
        if (!inBounds(c, r) || isWater(c, r)) continue;
        const key = cellKey(c, r);
        if (map.has(key)) continue;
        map.set(key, nextDistance);
        queue.push({ c, r });
      }
    }
    return map;
  }

  function pathFromMap(map, unit, c, r) {
    let key = cellKey(c, r);
    const path = [];
    while (key !== null && key !== undefined) {
      const [stepC, stepR] = key.split(',').map(Number);
      path.push({ c: stepC, r: stepR });
      const node = map.get(key);
      key = node ? node.prev : null;
    }
    path.reverse();
    if (path.length === 0) path.push({ c: unit.c, r: unit.r });
    return path;
  }

  function nearestEnemyUnit(unit) {
    const map = distanceMap(unit.c, unit.r);
    let best = null;
    let bestDistance = Infinity;
    for (const other of state.units) {
      if (!other.alive || other.side === unit.side) continue;
      const reach = map.get(cellKey(other.c, other.r));
      if (reach === undefined) continue;
      if (reach < bestDistance) {
        bestDistance = reach;
        best = other;
      }
    }
    return best;
  }

  function weakestInRange(c, r, attacker) {
    let best = null;
    for (const other of state.units) {
      if (!other.alive || other.side === attacker.side) continue;
      if (Math.abs(other.c - c) + Math.abs(other.r - r) > attacker.range) continue;
      if (best === null || other.hp < best.hp) best = other;
    }
    return best;
  }

  function healableAlly(c, r, medic) {
    let best = null;
    for (const other of state.units) {
      if (!other.alive || other.side !== medic.side || other.id === medic.id) continue;
      if (Math.abs(other.c - c) + Math.abs(other.r - r) !== 1) continue;
      if (other.hp >= other.maxHp) continue;
      if (best === null || other.hp < best.hp) best = other;
    }
    return best;
  }

  function deploySpots(c, r) {
    const spots = [];
    for (const direction of DIRECTIONS) {
      const spotC = c + direction.dc;
      const spotR = r + direction.dr;
      if (!inBounds(spotC, spotR) || isWater(spotC, spotR) || unitAt(spotC, spotR)) continue;
      spots.push({ c: spotC, r: spotR });
    }
    return spots;
  }

  function beginEnemyTurn(unit) {
    state.activeSide = SIDE_ENEMY;
    state.activeUnitId = unit.id;
    state.selectedId = unit.id;
    state.phase = PHASE_ENEMY;
    clearSelection();
    notify(`${label(unit)} moves.`);
    const plan = planEnemyAction(unit);
    if (plan.path.length > 1) {
      const last = plan.path[plan.path.length - 1];
      const before = plan.path[plan.path.length - 2];
      unit.facing = directionBetween(before.c, before.r, last.c, last.r);
      unit.c = last.c;
      unit.r = last.r;
      state.cursor = { c: last.c, r: last.r };
      state.phase = PHASE_ANIM;
      state.anim = {
        unitId: unit.id,
        path: plan.path.map((step) => ({ c: step.c, r: step.r })),
        elapsed: 0,
        duration: ANIM.move,
        after: 'enemy',
      };
      state.enemyPlan = plan;
    } else {
      state.cursor = { c: unit.c, r: unit.r };
      performEnemyAction(unit, plan.action);
    }
  }

  function planEnemyAction(unit) {
    if (unit.role === 'turret') {
      const target = weakestInRange(unit.c, unit.r, unit);
      return { path: [{ c: unit.c, r: unit.r }], action: target ? { type: 'attack', targetId: target.id } : { type: 'wait' } };
    }
    const target = nearestEnemyUnit(unit);
    if (!target) return { path: [{ c: unit.c, r: unit.r }], action: { type: 'wait' } };
    const targetDistances = distanceMap(target.c, target.r);
    const reachable = reachableMap(unit);
    let best = null;
    let bestScore = Infinity;
    for (const [key, node] of reachable) {
      const [c, r] = key.split(',').map(Number);
      const reach = targetDistances.get(key);
      if (reach === undefined) continue;
      const attack = weakestInRange(c, r, unit);
      const heal = unit.role === 'medic' ? healableAlly(c, r, unit) : null;
      const deploy = unit.role === 'engineer' && !unit.deployed ? deploySpots(c, r) : [];
      let score = reach * 100 + node.cost * 0.1;
      if (attack) score -= 200;
      if (heal) score -= 260;
      if (deploy.length > 0) score -= 60;
      if (terrainAt(c, r) === TERRAIN.COVER) score -= 20;
      if (score < bestScore) {
        bestScore = score;
        best = { c, r, attack, heal, deploy, node };
      }
    }
    if (!best) return { path: [{ c: unit.c, r: unit.r }], action: { type: 'wait' } };
    const path = pathFromMap(reachable, unit, best.c, best.r);
    let action = { type: 'wait' };
    if (unit.role === 'medic' && best.heal) {
      action = { type: 'heal', targetId: best.heal.id };
    } else if (unit.role === 'engineer' && !unit.deployed && best.deploy.length > 0) {
      let spot = best.deploy[0];
      let spotScore = Infinity;
      for (const option of best.deploy) {
        const reach = targetDistances.get(cellKey(option.c, option.r));
        const coverBonus = terrainAt(option.c, option.r) === TERRAIN.COVER ? -10 : 0;
        const score = (reach === undefined ? 99 : reach) + coverBonus;
        if (score < spotScore) {
          spotScore = score;
          spot = option;
        }
      }
      action = { type: 'deploy', c: spot.c, r: spot.r };
    } else if (best.attack) {
      action = { type: 'attack', targetId: best.attack.id };
    }
    return { path, action };
  }

  function performEnemyAction(unit, action) {
    if (!action || action.type === 'wait') {
      const target = nearestEnemyUnit(unit);
      if (target) unit.facing = directionBetween(unit.c, unit.r, target.c, target.r);
      pushLog(`${label(unit)} waits.`);
      notify(`${label(unit)} waits.`);
    } else if (action.type === 'attack') {
      const target = byId(action.targetId);
      if (target && target.alive && distance(unit, target) <= unit.range) attackTarget(unit, target);
      else {
        pushLog(`${label(unit)} waits.`);
        notify(`${label(unit)} waits.`);
      }
    } else if (action.type === 'heal') {
      const target = byId(action.targetId);
      if (target && target.alive && distance(unit, target) === 1) healTarget(unit, target);
      else {
        pushLog(`${label(unit)} waits.`);
        notify(`${label(unit)} waits.`);
      }
    } else if (action.type === 'deploy') {
      if (!deployTurret(unit, action.c, action.r)) {
        pushLog(`${label(unit)} waits.`);
        notify(`${label(unit)} waits.`);
      }
    }
    if (state.outcome) return;
    state.phase = PHASE_PAUSE;
    state.pauseTimer = ANIM.enemyPause;
    state.pending = { kind: 'finishEnemy', unitId: unit.id };
  }

  function finishMove() {
    const anim = state.anim;
    state.anim = null;
    if (!anim) return;
    const unit = byId(anim.unitId);
    if (!unit || !unit.alive) return;
    if (anim.after === 'player') {
      enterActPhase(unit);
    } else {
      const plan = state.enemyPlan;
      state.enemyPlan = null;
      if (!state.outcome && plan) performEnemyAction(unit, plan.action);
    }
  }

  function update(dt) {
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    for (const unit of state.units) {
      if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt);
    }
    for (let index = state.floats.length - 1; index >= 0; index -= 1) {
      const floater = state.floats[index];
      floater.age += dt;
      if (floater.age >= floater.life) state.floats.splice(index, 1);
    }
    if (state.anim) {
      state.anim.elapsed += dt;
      if (state.anim.elapsed >= state.anim.duration) finishMove();
      return;
    }
    if (state.pauseTimer > 0) {
      state.pauseTimer -= dt;
      if (state.pauseTimer > 0) return;
      const pending = state.pending;
      state.pending = null;
      if (!pending) return;
      if (pending.kind === 'advance') {
        advanceSlot();
      } else if (pending.kind === 'finishEnemy') {
        const unit = byId(pending.unitId);
        if (unit) unit.acted = true;
        state.activeUnitId = null;
        state.selectedId = null;
        advanceSlot();
      }
    }
  }

  function forceOutcome(outcome) {
    state.outcome = outcome;
    state.phase = PHASE_OVER;
    state.activeUnitId = null;
    state.selectedId = null;
    state.pending = null;
    state.pauseTimer = 0;
    state.anim = null;
    state.enemyPlan = null;
    for (const unit of state.units) {
      if (outcome === OUTCOME_VICTORY && unit.side === SIDE_ENEMY) {
        unit.alive = false;
        unit.hp = 0;
      }
      if (outcome === OUTCOME_DEFEAT && unit.side === SIDE_PLAYER) {
        unit.alive = false;
        unit.hp = 0;
      }
    }
    const line = outcome === OUTCOME_VICTORY ? 'Victory. The line holds.' : 'Defeat. The line is broken.';
    pushLog(line);
    notify(outcome === OUTCOME_VICTORY ? 'Victory. All enemy units are down.' : 'Defeat. All your units are down.');
  }

  reset();

  return {
    state,
    reset,
    start,
    update,
    selectAt,
    selectUnitById,
    activateAt,
    setCursor,
    moveCursor,
    confirm,
    wait: waitAction,
    cancel,
    forceOutcome,
  };
}

function buildGrid(random) {
  const grid = [];
  const spawns = new Set();
  for (const spot of DEPLOYMENT.player) spawns.add(cellKey(spot.c, spot.r));
  for (const spot of DEPLOYMENT.enemy) spawns.add(cellKey(spot.c, spot.r));

  for (let r = 0; r < GRID.rows; r += 1) {
    const row = [];
    for (let c = 0; c < GRID.cols; c += 1) {
      row.push({ terrain: TERRAIN.GRASS, variant: random() < 0.5 ? 0 : 1 });
    }
    grid.push(row);
  }

  const stones = [
    [0, 3],
    [7, 4],
    [2, 2],
    [5, 5],
  ];
  for (const [c, r] of stones) {
    if (!spawns.has(cellKey(c, r))) grid[r][c].terrain = TERRAIN.STONE;
  }

  const water = [
    [3, 3],
    [4, 3],
    [3, 4],
    [4, 4],
  ];
  for (const [c, r] of water) {
    if (!spawns.has(cellKey(c, r))) grid[r][c].terrain = TERRAIN.WATER;
  }

  const coverCandidates = [
    [1, 4],
    [6, 3],
    [2, 5],
    [5, 2],
    [3, 2],
    [4, 5],
    [1, 6],
    [6, 1],
    [4, 1],
    [3, 6],
    [0, 5],
    [7, 2],
  ];
  const covers = [];
  for (const [c, r] of coverCandidates) {
    if (covers.length >= 6) break;
    if (spawns.has(cellKey(c, r))) continue;
    if (grid[r][c].terrain !== TERRAIN.GRASS) continue;
    if (random() < 0.62) {
      grid[r][c].terrain = TERRAIN.COVER;
      covers.push([c, r]);
    }
  }
  for (const [c, r] of coverCandidates) {
    if (covers.length >= 5) break;
    if (spawns.has(cellKey(c, r))) continue;
    if (grid[r][c].terrain !== TERRAIN.GRASS) continue;
    grid[r][c].terrain = TERRAIN.COVER;
    covers.push([c, r]);
  }

  while (!gridConnected(grid, water)) {
    const removed = water.pop();
    if (!removed) break;
    grid[removed[1]][removed[0]].terrain = TERRAIN.GRASS;
  }
  return grid;
}

function gridConnected(grid, water) {
  const start = DEPLOYMENT.player[1];
  const goal = DEPLOYMENT.enemy[1];
  const seen = new Set([cellKey(start.c, start.r)]);
  const queue = [{ c: start.c, r: start.r }];
  for (let index = 0; index < queue.length; index += 1) {
    const node = queue[index];
    for (const direction of DIRECTIONS) {
      const c = node.c + direction.dc;
      const r = node.r + direction.dr;
      if (!inBounds(c, r)) continue;
      if (grid[r][c].terrain === TERRAIN.WATER) continue;
      const key = cellKey(c, r);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ c, r });
    }
  }
  return seen.has(cellKey(goal.c, goal.r));
}
