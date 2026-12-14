// Drawing only: the battle state and the current screen in, pixels out. The 1280x720 logical field
// is scaled to fit the window and centred. Terrain is a chunky isometric diamond grid; units are flat
// geometric tokens with clear side colours, facing wedges and health bars, and every action reads at
// a glance. Nothing here changes the rules.
import { ANIM, FIELD, FONT, GRID, LOG_LINES, PALETTE, TILE } from './config.js';
import {
  OUTCOME_VICTORY,
  PHASE_ACT,
  PHASE_ENEMY,
  PHASE_MOVE,
  PHASE_OVER,
  PHASE_PAUSE,
  PHASE_SELECT,
  SIDE_ENEMY,
  SIDE_PLAYER,
} from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';

const HALF_W = TILE.width / 2;
const HALF_H = TILE.height / 2;
const DEEP = [0, 1, 0, -1];
const DEEP_R = [-1, 0, 1, 0];
const WAIT_BUTTON = { x: 1098, y: 606, w: 148, h: 46 };

function tileCenter(c, r) {
  return {
    x: TILE.originX + (c - r) * HALF_W,
    y: TILE.originY + (c + r) * HALF_H,
  };
}

function inBounds(c, r) {
  return c >= 0 && c < GRID.cols && r >= 0 && r < GRID.rows;
}

function parseKey(key) {
  const [c, r] = key.split(',').map(Number);
  return { c, r };
}

function roundRectPath(context, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function panel(context, x, y, w, h, fill, stroke) {
  roundRectPath(context, x, y, w, h, 10);
  context.fillStyle = fill;
  context.fill();
  if (stroke) {
    context.strokeStyle = stroke;
    context.lineWidth = 2;
    context.stroke();
  }
}

function diamondPath(context, cx, cy, scale) {
  context.beginPath();
  context.moveTo(cx, cy - HALF_H * scale);
  context.lineTo(cx + HALF_W * scale, cy);
  context.lineTo(cx, cy + HALF_H * scale);
  context.lineTo(cx - HALF_W * scale, cy);
  context.closePath();
}

function sideColor(side) {
  return side === SIDE_PLAYER ? PALETTE.player : PALETTE.enemy;
}

function sideDeep(side) {
  return side === SIDE_PLAYER ? PALETTE.playerDeep : PALETTE.enemyDeep;
}

function hpColor(ratio) {
  if (ratio > 0.55) return PALETTE.hpGood;
  if (ratio > 0.28) return PALETTE.hpMid;
  return PALETTE.hpLow;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function setFont(size, weight) {
    const key = `${weight} ${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
  }

  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic', weight = 600) {
    setFont(size, weight);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function clientToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const px = ((clientX - rect.left) * canvas.width) / rect.width;
    const py = ((clientY - rect.top) * canvas.height) / rect.height;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function pickTile(clientX, clientY) {
    const point = clientToField(clientX, clientY);
    if (!point) return null;
    const a = (point.x - TILE.originX) / HALF_W;
    const b = (point.y - TILE.originY) / HALF_H;
    const c = Math.round((a + b) / 2);
    const r = Math.round((b - a) / 2);
    if (!inBounds(c, r)) return null;
    const center = tileCenter(c, r);
    const dx = Math.abs(point.x - center.x) / HALF_W;
    const dy = Math.abs(point.y - center.y) / HALF_H;
    if (dx + dy > 1.002) return null;
    return { c, r };
  }

  function hitWait(fieldX, fieldY) {
    return (
      fieldX >= WAIT_BUTTON.x &&
      fieldX <= WAIT_BUTTON.x + WAIT_BUTTON.w &&
      fieldY >= WAIT_BUTTON.y &&
      fieldY <= WAIT_BUTTON.y + WAIT_BUTTON.h
    );
  }

  function drawBackdrop() {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.lineJoin = 'round';
    context.lineCap = 'round';
  }

  function drawBoardShadow() {
    const top = TILE.originY - HALF_H + 10;
    const middle = TILE.originY + (GRID.rows - 1) * HALF_H + 10;
    const bottom = TILE.originY + (GRID.cols + GRID.rows - 1) * HALF_H + 10;
    const left = TILE.originX - GRID.rows * HALF_W;
    const right = TILE.originX + GRID.cols * HALF_W;
    context.save();
    context.beginPath();
    context.moveTo(TILE.originX, top);
    context.lineTo(right, middle);
    context.lineTo(TILE.originX, bottom);
    context.lineTo(left, middle);
    context.closePath();
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    context.fill();
    context.restore();
  }

  function drawTile(tile, c, r) {
    const center = tileCenter(c, r);
    const cx = center.x;
    const cy = center.y;
    let fill = PALETTE.grassA;
    let edge = PALETTE.grassEdge;
    if (tile.terrain === 'stone') {
      fill = tile.variant ? PALETTE.stoneA : PALETTE.stoneB;
      edge = PALETTE.stoneEdge;
    } else if (tile.terrain === 'water') {
      fill = tile.variant ? PALETTE.waterA : PALETTE.waterB;
      edge = PALETTE.waterEdge;
    } else if (tile.terrain === 'cover') {
      fill = tile.variant ? PALETTE.coverA : PALETTE.coverB;
      edge = PALETTE.coverEdge;
    } else {
      fill = tile.variant ? PALETTE.grassA : PALETTE.grassB;
    }

    diamondPath(context, cx, cy, 1);
    context.fillStyle = fill;
    context.fill();
    context.strokeStyle = edge;
    context.lineWidth = 2;
    context.stroke();

    context.save();
    if (tile.terrain === 'grass') {
      if (tile.variant === 0) {
        context.strokeStyle = PALETTE.grassEdge;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(cx - 12, cy + 7);
        context.lineTo(cx - 10, cy + 1);
        context.moveTo(cx - 7, cy + 7);
        context.lineTo(cx - 6, cy + 2);
        context.moveTo(cx + 10, cy - 2);
        context.lineTo(cx + 12, cy - 8);
        context.stroke();
      } else {
        context.strokeStyle = PALETTE.grassEdge;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(cx - 18, cy - 2);
        context.lineTo(cx - 16, cy - 8);
        context.moveTo(cx + 8, cy + 8);
        context.lineTo(cx + 10, cy + 2);
        context.stroke();
      }
    } else if (tile.terrain === 'stone') {
      context.fillStyle = PALETTE.stoneB;
      context.strokeStyle = PALETTE.stoneEdge;
      context.lineWidth = 2;
      roundRectPath(context, cx - 14, cy - 3, 28, 9, 3);
      context.fill();
      context.stroke();
      context.beginPath();
      context.moveTo(cx - 6, cy - 10);
      context.lineTo(cx + 5, cy - 7);
      context.stroke();
    } else if (tile.terrain === 'water') {
      context.strokeStyle = PALETTE.waterLine;
      context.globalAlpha = 0.5;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(cx - 22, cy - 3);
      context.quadraticCurveTo(cx - 12, cy - 9, cx - 2, cy - 3);
      context.quadraticCurveTo(cx + 8, cy + 3, cx + 18, cy - 3);
      context.moveTo(cx - 14, cy + 8);
      context.quadraticCurveTo(cx - 4, cy + 2, cx + 6, cy + 8);
      context.quadraticCurveTo(cx + 16, cy + 14, cx + 26, cy + 8);
      context.stroke();
    } else if (tile.terrain === 'cover') {
      context.fillStyle = PALETTE.coverDetail;
      context.strokeStyle = PALETTE.coverEdge;
      context.lineWidth = 2;
      roundRectPath(context, cx - 16, cy - 11, 32, 13, 3);
      context.fill();
      context.stroke();
      context.beginPath();
      context.moveTo(cx - 11, cy - 11);
      context.lineTo(cx - 11, cy + 2);
      context.moveTo(cx + 11, cy - 11);
      context.lineTo(cx + 11, cy + 2);
      context.stroke();
      context.fillStyle = PALETTE.coverA;
      context.fillRect(cx - 16, cy + 2, 32, 5);
      context.strokeRect(cx - 16, cy + 2, 32, 5);
    }
    context.restore();
  }

  function drawMoveOverlay(state) {
    if (state.phase !== PHASE_MOVE) return;
    context.save();
    for (const [key, node] of state.moveMap) {
      if (node.cost === 0) continue;
      const { c, r } = parseKey(key);
      const center = tileCenter(c, r);
      diamondPath(context, center.x, center.y, 0.94);
      context.fillStyle = PALETTE.rangeFill;
      context.fill();
      context.strokeStyle = PALETTE.move;
      context.globalAlpha = 0.65;
      context.lineWidth = 2;
      context.stroke();
    }
    context.restore();
  }

  function drawTargetOverlay(state) {
    if (state.phase !== PHASE_ACT) return;
    context.save();
    const drawTileMark = (c, r, fill, stroke) => {
      const center = tileCenter(c, r);
      diamondPath(context, center.x, center.y, 0.94);
      context.fillStyle = fill;
      context.fill();
      context.strokeStyle = stroke;
      context.globalAlpha = 0.85;
      context.lineWidth = 3;
      context.stroke();
      context.globalAlpha = 1;
    };
    for (const id of state.targets.enemies) {
      const unit = state.units.find((candidate) => candidate.id === id);
      if (unit && unit.alive) drawTileMark(unit.c, unit.r, PALETTE.attackFill, PALETTE.attack);
    }
    for (const id of state.targets.allies) {
      const unit = state.units.find((candidate) => candidate.id === id);
      if (unit && unit.alive) drawTileMark(unit.c, unit.r, PALETTE.healFill, PALETTE.heal);
    }
    for (const spot of state.targets.deploy) {
      drawTileMark(spot.c, spot.r, PALETTE.deployFill, PALETTE.gold);
    }
    context.restore();
  }

  function drawPath(state) {
    if (state.phase !== PHASE_MOVE || state.path.length < 2) return;
    context.save();
    context.strokeStyle = PALETTE.select;
    context.fillStyle = PALETTE.select;
    context.lineWidth = 3;
    context.globalAlpha = 0.95;
    for (let index = 1; index < state.path.length; index += 1) {
      const from = tileCenter(state.path[index - 1].c, state.path[index - 1].r);
      const to = tileCenter(state.path[index].c, state.path[index].r);
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const tipX = to.x - Math.cos(angle) * 8;
      const tipY = to.y - Math.sin(angle) * 8;
      context.beginPath();
      context.moveTo(tipX + Math.cos(angle) * 7, tipY + Math.sin(angle) * 7);
      context.lineTo(tipX + Math.cos(angle + 2.5) * 7, tipY + Math.sin(angle + 2.5) * 7);
      context.lineTo(tipX + Math.cos(angle - 2.5) * 7, tipY + Math.sin(angle - 2.5) * 7);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawEnemyTrail(state) {
    if (!state.anim || state.anim.after !== 'enemy' || state.anim.path.length < 2) return;
    context.save();
    context.strokeStyle = PALETTE.attack;
    context.lineWidth = 3;
    context.globalAlpha = 0.55;
    context.beginPath();
    for (let index = 0; index < state.anim.path.length; index += 1) {
      const point = tileCenter(state.anim.path[index].c, state.anim.path[index].r);
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    }
    context.stroke();
    context.restore();
  }

  function drawCursor(state) {
    if (state.phase !== PHASE_SELECT && state.phase !== PHASE_MOVE && state.phase !== PHASE_ACT) return;
    const center = tileCenter(state.cursor.c, state.cursor.r);
    context.save();
    context.setLineDash([8, 6]);
    context.strokeStyle = state.phase === PHASE_ACT ? PALETTE.text : PALETTE.select;
    context.lineWidth = 3;
    context.globalAlpha = 0.85;
    diamondPath(context, center.x, center.y, 0.96);
    context.stroke();
    context.restore();
  }

  function drawReadyRings(state) {
    if (state.phase !== PHASE_SELECT) return;
    const pulse = 0.45 + 0.25 * Math.sin(state.time * 5);
    context.save();
    context.strokeStyle = PALETTE.select;
    context.lineWidth = 3;
    context.globalAlpha = pulse;
    for (const unit of state.units) {
      if (unit.side !== SIDE_PLAYER || !unit.alive || unit.acted || unit.role === 'turret') continue;
      const center = tileCenter(unit.c, unit.r);
      diamondPath(context, center.x, center.y, 0.9);
      context.stroke();
    }
    context.restore();
  }

  function drawSelectionRing(state) {
    const active = state.activeUnitId ? state.units.find((unit) => unit.id === state.activeUnitId) : null;
    if (!active || !active.alive) return;
    const center = tileCenter(active.c, active.r);
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 6);
    context.save();
    context.strokeStyle = active.side === SIDE_PLAYER ? PALETTE.select : PALETTE.attack;
    context.lineWidth = 5;
    context.globalAlpha = 0.85;
    diamondPath(context, center.x, center.y, 0.84 + 0.04 * pulse);
    context.stroke();
    context.lineWidth = 2;
    context.globalAlpha = 0.5;
    diamondPath(context, center.x, center.y, 0.94);
    context.stroke();
    context.restore();
  }

  function unitPosition(state, unit) {
    if (state.anim && state.anim.unitId === unit.id) {
      const anim = state.anim;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = t * t * (3 - 2 * t);
      const span = Math.max(1, anim.path.length - 1);
      const progress = eased * span;
      const index = Math.min(span - 1, Math.floor(progress));
      const fraction = progress - index;
      const from = tileCenter(anim.path[index].c, anim.path[index].r);
      const to = tileCenter(anim.path[index + 1].c, anim.path[index + 1].r);
      return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
    }
    return tileCenter(unit.c, unit.r);
  }

  function drawShadow(x, y) {
    context.save();
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(x, y + 8, 19, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawFacing(unit, x, y) {
    const dx = DEEP[unit.facing];
    const dy = DEEP_R[unit.facing];
    const px = x + dx * 17;
    const py = y - 25 + dy * 17;
    const pxPerp = -dy;
    const pyPerp = dx;
    context.save();
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.moveTo(px + dx * 6, py + dy * 6);
    context.lineTo(px + pxPerp * 4, py + pyPerp * 4);
    context.lineTo(px - pxPerp * 4, py - pyPerp * 4);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawBody(unit, x, y, fill, deep) {
    context.save();
    context.fillStyle = fill;
    context.strokeStyle = deep;
    context.lineWidth = 2;
    if (unit.role === 'vanguard') {
      context.beginPath();
      context.moveTo(x - 14, y - 42);
      context.lineTo(x + 14, y - 42);
      context.lineTo(x + 14, y - 22);
      context.lineTo(x, y - 11);
      context.lineTo(x - 14, y - 22);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - 7, y - 31);
      context.lineTo(x, y - 23);
      context.lineTo(x + 7, y - 31);
      context.stroke();
    } else if (unit.role === 'ranger') {
      context.beginPath();
      context.moveTo(x, y - 45);
      context.lineTo(x + 16, y - 12);
      context.lineTo(x - 16, y - 12);
      context.closePath();
      context.fill();
      context.stroke();
      context.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y - 24, 7, -1.1, 1.1);
      context.stroke();
    } else if (unit.role === 'medic') {
      context.beginPath();
      context.arc(x, y - 26, 16, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = '#f4fff8';
      context.fillRect(x - 3, y - 36, 6, 20);
      context.fillRect(x - 10, y - 29, 20, 6);
    } else if (unit.role === 'engineer') {
      roundRectPath(context, x - 15, y - 42, 30, 31, 6);
      context.fill();
      context.stroke();
      context.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(x, y - 26, 8, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(x - 12, y - 26);
      context.lineTo(x + 12, y - 26);
      context.moveTo(x, y - 38);
      context.lineTo(x, y - 14);
      context.stroke();
    } else {
      context.beginPath();
      context.moveTo(x - 15, y - 12);
      context.lineTo(x + 15, y - 12);
      context.lineTo(x + 10, y - 22);
      context.lineTo(x - 10, y - 22);
      context.closePath();
      context.fill();
      context.stroke();
      context.beginPath();
      context.arc(x, y - 27, 9, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      const dx = DEEP[unit.facing];
      const dy = DEEP_R[unit.facing];
      context.fillStyle = deep;
      context.fillRect(x + dx * 8 - 3 + (dx > 0 ? 6 : 0), y - 30 + dy * 8, dx === 0 ? 6 : 14, dy === 0 ? 6 : 14);
      context.strokeStyle = '#f4f7fb';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x + dx * 12, y - 27 + dy * 12);
      context.lineTo(x + dx * 20, y - 27 + dy * 20);
      context.stroke();
    }
    context.restore();
  }

  function drawUnit(state, unit) {
    const position = unitPosition(state, unit);
    const x = position.x;
    const y = position.y;
    if (!unit.alive) {
      context.save();
      context.strokeStyle = PALETTE.muted;
      context.globalAlpha = 0.55;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - 10, y - 8);
      context.lineTo(x + 10, y + 8);
      context.moveTo(x + 10, y - 8);
      context.lineTo(x - 10, y + 8);
      context.stroke();
      context.restore();
      return;
    }
    drawShadow(x, y);
    const fill = sideColor(unit.side);
    const deep = sideDeep(unit.side);
    drawBody(unit, x, y, fill, deep);
    if (unit.flash > 0) {
      context.save();
      context.globalAlpha = Math.min(0.7, unit.flash / ANIM.flash);
      drawBody(unit, x, y, '#ffffff', '#ffffff');
      context.restore();
    }
    drawFacing(unit, x, y);
    text(unit.short, x, y - 17, 11, deep, 'center', 'middle', 800);
    const ratio = unit.hp / unit.maxHp;
    context.save();
    context.fillStyle = PALETTE.panelDeep;
    context.fillRect(x - 18, y - 54, 36, 6);
    context.fillStyle = hpColor(ratio);
    context.fillRect(x - 17, y - 53, 34 * ratio, 4);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x - 18, y - 54, 36, 6);
    context.restore();
  }

  function drawUnits(state) {
    const units = state.units
      .filter((unit) => unit.alive)
      .slice()
      .sort((a, b) => {
        if (a.c + a.r !== b.c + b.r) return a.c + a.r - (b.c + b.r);
        return a.c - b.c;
      });
    for (const unit of units) drawUnit(state, unit);
    for (const unit of state.units) if (!unit.alive) drawUnit(state, unit);
  }

  function drawFloats(state) {
    context.save();
    context.textAlign = 'center';
    for (const floater of state.floats) {
      const t = Math.min(1, floater.age / floater.life);
      const center = tileCenter(floater.c, floater.r);
      context.globalAlpha = 1 - t;
      text(
        floater.text,
        center.x,
        center.y - 42 - ANIM.floatRise * t,
        24,
        floater.color === 'heal' ? PALETTE.healText : PALETTE.damageText,
        'center',
        'middle',
        800,
      );
    }
    context.restore();
  }

  function drawField(state) {
    drawBackdrop();
    const shakeAmount = state.shake > 0 ? ANIM.shakePixels * (state.shake / ANIM.shake) : 0;
    const shakeX = Math.sin(state.time * 83) * shakeAmount;
    const shakeY = Math.cos(state.time * 67) * shakeAmount * 0.6;
    context.save();
    context.translate(shakeX, shakeY);
    drawBoardShadow();
    for (let r = 0; r < GRID.rows; r += 1) {
      for (let c = 0; c < GRID.cols; c += 1) drawTile(state.grid[r][c], c, r);
    }
    drawMoveOverlay(state);
    drawTargetOverlay(state);
    drawPath(state);
    drawEnemyTrail(state);
    drawReadyRings(state);
    drawSelectionRing(state);
    drawUnits(state);
    drawCursor(state);
    drawFloats(state);
    context.restore();
  }

  function drawHpBar(x, y, w, h, ratio) {
    context.fillStyle = PALETTE.panelDeep;
    context.fillRect(x, y, w, h);
    context.fillStyle = hpColor(ratio);
    context.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * ratio), h - 2);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
  }

  function drawSquadCard(state, unit, x, y, w, h) {
    const active = state.activeUnitId === unit.id;
    const ready =
      state.phase === PHASE_SELECT && unit.side === SIDE_PLAYER && unit.alive && !unit.acted && unit.role !== 'turret';
    context.save();
    if (!unit.alive) context.globalAlpha = 0.42;
    panel(context, x, y, w, h, PALETTE.panelDeep, active ? PALETTE.gold : PALETTE.panelEdge);
    context.fillStyle = sideColor(unit.side);
    roundRectPath(context, x + 6, y + 8, 22, 22, 5);
    context.fill();
    text(unit.short, x + 17, y + 19, 12, sideDeep(unit.side), 'center', 'middle', 800);
    text(unit.name, x + 33, y + 17, 10, unit.alive ? PALETTE.text : PALETTE.muted, 'left', 'alphabetic', 700);
    drawHpBar(x + 33, y + 23, w - 40, 6, unit.hp / unit.maxHp);
    text(
      unit.alive ? `${unit.hp}/${unit.maxHp}` : 'DOWN',
      x + 33,
      y + 43,
      9,
      unit.alive ? PALETTE.muted : PALETTE.muted,
      'left',
      'alphabetic',
      600,
    );
    if (ready) {
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.arc(x + w - 9, y + 9, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    if (unit.acted && unit.alive) {
      context.fillStyle = PALETTE.muted;
      context.globalAlpha = 0.55;
      context.fillRect(x + 6, y + h - 5, w - 12, 2);
    }
    context.restore();
  }

  function squadUnits(state, side) {
    const order = ['vanguard', 'ranger', 'medic', 'engineer'];
    const units = [];
    for (const type of order) {
      const unit = state.units.find((candidate) => candidate.side === side && candidate.type === type);
      if (unit) units.push(unit);
    }
    return units;
  }

  function drawSquadPanel(state, side) {
    const isPlayer = side === SIDE_PLAYER;
    const x = isPlayer ? 20 : 840;
    const w = 420;
    const y = 14;
    const h = 94;
    panel(context, x, y, w, h, PALETTE.panel, PALETTE.panelEdge);
    text(isPlayer ? 'YOUR SQUAD' : 'ENEMY SQUAD', x + 14, y + 20, 12, isPlayer ? PALETTE.player : PALETTE.enemy, 'left', 'alphabetic', 800);
    const units = squadUnits(state, side);
    for (let index = 0; index < units.length; index += 1) {
      drawSquadCard(state, units[index], x + 10 + index * 100, y + 30, 94, 54);
    }
  }

  function phaseLabel(state) {
    if (state.phase === PHASE_SELECT) return 'YOUR MOVE';
    if (state.phase === PHASE_MOVE) return 'MOVE';
    if (state.phase === PHASE_ACT) return 'ACTION';
    if (state.phase === PHASE_OVER) return state.outcome === OUTCOME_VICTORY ? 'VICTORY' : 'DEFEAT';
    if (state.activeSide === SIDE_PLAYER && (state.phase === PHASE_ENEMY || state.phase === PHASE_PAUSE)) return 'TURRET FIRE';
    return 'ENEMY TURN';
  }

  function drawInitiative(state) {
    if (state.slots.length === 0) return;
    const pipW = 19;
    const gap = 3;
    const total = state.slots.length * (pipW + gap) - gap;
    let x = FIELD.width / 2 - total / 2;
    const y = 84;
    for (const slot of state.slots) {
      const unit = state.units.find((candidate) => candidate.id === slot.unitId);
      if (!unit) continue;
      const current = state.activeUnitId === unit.id;
      context.save();
      context.globalAlpha = !unit.alive ? 0.28 : unit.acted ? 0.45 : 1;
      context.fillStyle = sideColor(unit.side);
      roundRectPath(context, x, y, pipW, 15, 4);
      context.fill();
      context.strokeStyle = current ? PALETTE.gold : PALETTE.panelEdge;
      context.lineWidth = current ? 2 : 1;
      context.stroke();
      text(unit.short, x + pipW / 2, y + 8, 9, sideDeep(unit.side), 'center', 'middle', 800);
      context.restore();
      x += pipW + gap;
    }
  }

  function drawCenterPanel(state) {
    const x = 452;
    const w = 376;
    const y = 14;
    const h = 94;
    panel(context, x, y, w, h, PALETTE.panel, PALETTE.panelEdge);
    text('IRON LINE', FIELD.width / 2, y + 32, 25, PALETTE.gold, 'center', 'alphabetic', 800);
    text(`ROUND ${state.round}  ·  ${phaseLabel(state)}`, FIELD.width / 2, y + 54, 14, PALETTE.text, 'center', 'alphabetic', 700);
    drawInitiative(state);
  }

  function drawLog(state) {
    const x = 20;
    const y = 566;
    const w = 600;
    const h = 134;
    panel(context, x, y, w, h, PALETTE.panel, PALETTE.panelEdge);
    text('BATTLE LOG', x + 18, y + 24, 12, PALETTE.muted, 'left', 'alphabetic', 800);
    const lines = state.log.slice(-LOG_LINES);
    for (let index = 0; index < LOG_LINES; index += 1) {
      const line = lines[index];
      if (!line) continue;
      const latest = index === lines.length - 1;
      text(line, x + 18, y + 54 + index * 27, 15, latest ? PALETTE.text : PALETTE.muted, 'left', 'alphabetic', latest ? 700 : 500);
    }
  }

  function roleBlurb(unit) {
    if (unit.role === 'vanguard') return 'Melee shield · holds the front';
    if (unit.role === 'ranger') return 'Ranged · strikes at two tiles';
    if (unit.role === 'medic') return `Healer · mends an adjacent ally for ${unit.heal}`;
    if (unit.role === 'engineer') return unit.deployed ? 'Support · turret deployed' : 'Support · places one turret';
    return 'Emplacement · fires at two tiles';
  }

  function interactionPrompt(state) {
    if (state.phase === PHASE_SELECT) return 'Pick a ready ally: click it, or arrows + Enter.';
    if (state.phase === PHASE_MOVE) return 'Click a blue tile to move · Enter on your tile to stay · Esc cancels.';
    if (state.phase === PHASE_ACT) {
      if (state.targets.allies.length > 0) return 'Click a green ally to heal · red enemy to attack · Space waits.';
      if (state.targets.deploy.length > 0) return 'Click a gold tile to deploy · red enemy to attack · Space waits.';
      return 'Click a red enemy to attack · Space waits.';
    }
    if (state.phase === PHASE_OVER) return 'Press R or click to redeploy.';
    return 'The enemy is moving.';
  }

  function drawInfo(state) {
    const x = 640;
    const y = 566;
    const w = 620;
    const h = 134;
    panel(context, x, y, w, h, PALETTE.panel, PALETTE.panelEdge);
    const active = state.activeUnitId ? state.units.find((unit) => unit.id === state.activeUnitId) : null;
    if (active) {
      text(active.name.toUpperCase(), x + 20, y + 32, 20, sideColor(active.side), 'left', 'alphabetic', 800);
      text(
        `HP ${active.hp}/${active.maxHp}    ATK ${active.damage}    MOVE ${active.move}    RANGE ${active.range}`,
        x + 20,
        y + 58,
        14,
        PALETTE.text,
        'left',
        'alphabetic',
        700,
      );
      text(roleBlurb(active), x + 20, y + 82, 14, PALETTE.muted, 'left', 'alphabetic', 500);
    } else {
      const ready = state.units.filter(
        (unit) => unit.side === SIDE_PLAYER && unit.alive && !unit.acted && unit.role !== 'turret',
      ).length;
      text('YOUR MOVE', x + 20, y + 32, 20, PALETTE.gold, 'left', 'alphabetic', 800);
      text(`${ready} unit${ready === 1 ? '' : 's'} ready to act.`, x + 20, y + 58, 14, PALETTE.text, 'left', 'alphabetic', 700);
      text('Select a unit to see its range and weapons.', x + 20, y + 82, 14, PALETTE.muted, 'left', 'alphabetic', 500);
    }
    text(interactionPrompt(state), x + 20, y + 112, 14, PALETTE.muted, 'left', 'alphabetic', 500);
    if (state.phase === PHASE_ACT) {
      panel(context, WAIT_BUTTON.x, WAIT_BUTTON.y, WAIT_BUTTON.w, WAIT_BUTTON.h, PALETTE.gold, PALETTE.coverEdge);
      text('WAIT', WAIT_BUTTON.x + WAIT_BUTTON.w / 2, WAIT_BUTTON.y + 21, 16, PALETTE.backdrop, 'center', 'alphabetic', 800);
      text('SPACE', WAIT_BUTTON.x + WAIT_BUTTON.w / 2, WAIT_BUTTON.y + 38, 10, PALETTE.backdrop, 'center', 'alphabetic', 700);
    }
  }

  function drawHud(state) {
    drawSquadPanel(state, SIDE_PLAYER);
    drawCenterPanel(state);
    drawSquadPanel(state, SIDE_ENEMY);
    drawLog(state);
    drawInfo(state);
  }

  function drawTitle() {
    context.save();
    context.fillStyle = PALETTE.overlay;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 720;
    const h = 424;
    const x = (FIELD.width - w) / 2;
    const y = 154;
    panel(context, x, y, w, h, PALETTE.panel, PALETTE.panelEdge);
    context.fillStyle = PALETTE.gold;
    context.fillRect(x + 40, y + 34, w - 80, 4);
    text('IRON LINE', FIELD.width / 2, y + 104, 68, PALETTE.gold, 'center', 'alphabetic', 800);
    text('A TURN-BASED TACTICS SKIRMISH', FIELD.width / 2, y + 136, 15, PALETTE.muted, 'center', 'alphabetic', 700);
    text('Eight tiles square. Two squads. One narrow line.', FIELD.width / 2, y + 182, 21, PALETTE.text, 'center', 'alphabetic', 600);
    text('Vanguard · Ranger · Medic · Engineer face the same four roles.', FIELD.width / 2, y + 210, 16, PALETTE.muted, 'center', 'alphabetic', 500);
    text('CLICK A UNIT OR USE ARROWS + ENTER', FIELD.width / 2, y + 262, 15, PALETTE.text, 'center', 'alphabetic', 700);
    text('MOVE TO A BLUE TILE · CLICK A RED TARGET TO ATTACK', FIELD.width / 2, y + 288, 15, PALETTE.text, 'center', 'alphabetic', 700);
    text('SPACE WAITS · ESC CANCELS · R RESTARTS', FIELD.width / 2, y + 314, 15, PALETTE.muted, 'center', 'alphabetic', 700);
    text('Cover soaks 30% · rear hits cut deeper', FIELD.width / 2, y + 350, 14, PALETTE.muted, 'center', 'alphabetic', 500);
    text('PRESS ENTER OR CLICK TO DEPLOY', FIELD.width / 2, y + 394, 22, PALETTE.gold, 'center', 'alphabetic', 800);
    context.restore();
  }

  function drawEnd(state) {
    context.save();
    context.fillStyle = PALETTE.overlay;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const victory = state.outcome === OUTCOME_VICTORY;
    const w = 640;
    const h = 340;
    const x = (FIELD.width - w) / 2;
    const y = 190;
    panel(context, x, y, w, h, PALETTE.panel, victory ? PALETTE.heal : PALETTE.attack);
    context.fillStyle = victory ? PALETTE.heal : PALETTE.attack;
    context.fillRect(x + 40, y + 34, w - 80, 4);
    text(victory ? 'VICTORY' : 'DEFEAT', FIELD.width / 2, y + 112, 64, victory ? PALETTE.heal : PALETTE.attack, 'center', 'alphabetic', 800);
    text(
      victory ? 'The line holds. The field is yours.' : 'The line is broken. The field is lost.',
      FIELD.width / 2,
      y + 150,
      21,
      PALETTE.text,
      'center',
      'alphabetic',
      600,
    );
    const survivors = state.units.filter(
      (unit) => unit.side === SIDE_PLAYER && unit.alive && unit.role !== 'turret',
    ).length;
    const enemiesDown = state.units.filter(
      (unit) => unit.side === SIDE_ENEMY && !unit.alive && unit.role !== 'turret',
    ).length;
    text(`ROUNDS  ${state.round}`, FIELD.width / 2, y + 204, 17, PALETTE.muted, 'center', 'alphabetic', 700);
    text(
      victory ? `SURVIVORS  ${survivors} / 4` : `ENEMIES DOWN  ${enemiesDown} / 4`,
      FIELD.width / 2,
      y + 232,
      17,
      PALETTE.muted,
      'center',
      'alphabetic',
      700,
    );
    text('PRESS R OR CLICK TO REDEPLOY', FIELD.width / 2, y + 292, 22, PALETTE.gold, 'center', 'alphabetic', 800);
    context.restore();
  }

  function draw(state, screen) {
    drawField(state);
    if (screen === SCREEN_TITLE) {
      drawTitle();
      return;
    }
    drawHud(state);
    if (state.phase === PHASE_OVER && state.outcome) drawEnd(state);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, pickTile, clientToField, hitWait };
}
