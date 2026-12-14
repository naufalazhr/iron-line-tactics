// The screenshot scenes behind ?shot=start|play|end|victory. Each one is built by playing the real
// rules forward with a fixed, deterministic policy: no input and no random calls beyond the seeded
// terrain, so the same seed always paints the same frame. The play scene stops on a player slot and
// selects a unit, leaving its move range on screen. The two finished scenes run a short exchange,
// then settle the battle into the requested result.
import { STEP, TERRAIN } from './config.js';
import { PHASE_ACT, PHASE_MOVE, PHASE_OVER, PHASE_SELECT, OUTCOME_DEFEAT, OUTCOME_VICTORY, SIDE_PLAYER } from './world.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_ACTIONS = 6;
const FINISH_ACTIONS = 6;
const SAFE_ACTIONS = 2;
const MAX_STEPS = 30000;
const UNIT_ORDER = ['ranger', 'vanguard', 'medic', 'engineer'];

function stepUntil(world, predicate) {
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (predicate(world.state)) return true;
    world.update(STEP);
    if (world.state.phase === PHASE_OVER) return predicate(world.state);
  }
  return predicate(world.state);
}

function readyPlayerUnit(state) {
  for (const type of UNIT_ORDER) {
    const unit = state.units.find(
      (candidate) =>
        candidate.side === SIDE_PLAYER &&
        candidate.type === type &&
        candidate.alive &&
        !candidate.acted,
    );
    if (unit) return unit;
  }
  return null;
}

function weakest(state, ids) {
  let best = null;
  for (const id of ids) {
    const unit = state.units.find((candidate) => candidate.id === id);
    if (!unit || !unit.alive) continue;
    if (!best || unit.hp < best.hp) best = unit;
  }
  return best;
}

function nearestEnemyDistance(state, side, c, r) {
  let best = 99;
  for (const unit of state.units) {
    if (!unit.alive || unit.side === side) continue;
    const reach = Math.abs(unit.c - c) + Math.abs(unit.r - r);
    if (reach < best) best = reach;
  }
  return best;
}

function bestMove(state, unit) {
  let best = null;
  let bestScore = Infinity;
  for (const [key, node] of state.moveMap) {
    const [c, r] = key.split(',').map(Number);
    let canAttack = false;
    for (const other of state.units) {
      if (!other.alive || other.side === unit.side) continue;
      if (Math.abs(other.c - c) + Math.abs(other.r - r) <= unit.range) {
        canAttack = true;
        break;
      }
    }
    const near = nearestEnemyDistance(state, unit.side, c, r);
    const cover = state.grid[r][c].terrain === TERRAIN.COVER ? -3 : 0;
    const score = (canAttack ? -100 : 0) + near * 10 + cover + node.cost * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = { c, r };
    }
  }
  return best ?? { c: unit.c, r: unit.r };
}

function autoAct(world) {
  const state = world.state;
  const unit = state.units.find((candidate) => candidate.id === state.activeUnitId);
  if (!unit) return;
  if (state.targets.allies.length > 0) {
    const target = weakest(state, state.targets.allies);
    if (target) {
      world.activateAt(target.c, target.r);
      return;
    }
  }
  if (state.targets.enemies.length > 0) {
    const target = weakest(state, state.targets.enemies);
    if (target) {
      world.activateAt(target.c, target.r);
      return;
    }
  }
  if (state.targets.deploy.length > 0) {
    const spot = state.targets.deploy[0];
    world.activateAt(spot.c, spot.r);
    return;
  }
  world.wait();
}

function autoPlayerTurn(world) {
  const state = world.state;
  const unit = readyPlayerUnit(state);
  if (!unit) return;
  world.selectUnitById(unit.id);
  if (state.phase !== PHASE_MOVE) return;
  const destination = bestMove(state, unit);
  world.activateAt(destination.c, destination.r);
  stepUntil(world, (current) => current.phase === PHASE_ACT || current.phase === PHASE_OVER);
  if (state.phase === PHASE_OVER) return;
  autoAct(world);
  stepUntil(world, (current) => current.phase === PHASE_SELECT || current.phase === PHASE_OVER);
}

function autoBattle(world, actions) {
  let taken = 0;
  for (let step = 0; step < MAX_STEPS && taken < actions && !world.state.outcome; step += 1) {
    if (world.state.phase === PHASE_SELECT) {
      autoPlayerTurn(world);
      taken += 1;
    } else {
      world.update(STEP);
    }
  }
}

function settleToSelect(world) {
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (world.state.outcome || world.state.phase === PHASE_SELECT) return;
    world.update(STEP);
  }
}

/**
 * Set `world` to the named scene (start, play, end or victory; any other name is start) and return
 * the screen to draw.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'end' && name !== 'victory') {
    world.reset();
    return { screen: SCREEN_TITLE };
  }

  if (name === 'play') {
    world.start();
    autoBattle(world, PLAY_ACTIONS);
    if (world.state.outcome) {
      world.start();
      autoBattle(world, SAFE_ACTIONS);
    }
    settleToSelect(world);
    if (!world.state.outcome) {
      const unit = readyPlayerUnit(world.state);
      if (unit) world.selectUnitById(unit.id);
    }
    return { screen: SCREEN_PLAY };
  }

  world.start();
  autoBattle(world, FINISH_ACTIONS);
  if (world.state.outcome) {
    world.start();
    autoBattle(world, SAFE_ACTIONS);
  }
  world.forceOutcome(name === 'victory' ? OUTCOME_VICTORY : OUTCOME_DEFEAT);
  return { screen: SCREEN_PLAY };
}
