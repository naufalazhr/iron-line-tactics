// Boot and the one loop: pointer and key events are queued, the battle advances in fixed 1/60 s
// steps, and the renderer paints whatever the world holds. The page's status region is updated from
// the battle's notices, so phase, unit and result changes are announced without the rules knowing
// about the DOM.
//
// ?seed=N fixes the terrain and therefore the battle. ?shot=start|play|end|victory stages that
// scene, paints it twice and sets window.__shotReady for the screenshot harness.
import { GAME_TITLE, STEP } from './config.js';
import { createRandom } from './random.js';
import { PHASE_ACT, PHASE_MOVE, PHASE_OVER, PHASE_SELECT, createWorld } from './world.js';
import {
  INPUT_CANCEL,
  INPUT_CONFIRM,
  INPUT_HOVER,
  INPUT_MOVE,
  INPUT_POINTER,
  INPUT_RESTART,
  INPUT_WAIT,
  createInput,
} from './input.js';
import { SCREEN_PLAY, SCREEN_TITLE, createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let lastNoticeSeq = world.state.noticeSeq;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.start();
    screen = SCREEN_PLAY;
    accumulator = 0;
  }

  function handleInput() {
    const events = input.take();
    for (const event of events) {
      if (screen === SCREEN_TITLE) {
        if (event.type === INPUT_CONFIRM || event.type === INPUT_WAIT || event.type === INPUT_POINTER) startGame();
        continue;
      }
      if (world.state.outcome) {
        if (
          event.type === INPUT_RESTART ||
          event.type === INPUT_POINTER ||
          event.type === INPUT_CONFIRM ||
          event.type === INPUT_WAIT
        ) {
          startGame();
        }
        continue;
      }
      if (event.type === INPUT_POINTER) {
        const field = renderer.clientToField(event.x, event.y);
        if (!field) continue;
        if (world.state.phase === PHASE_ACT && renderer.hitWait(field.x, field.y)) {
          world.wait();
          continue;
        }
        const tile = renderer.pickTile(event.x, event.y);
        if (tile) world.activateAt(tile.c, tile.r);
      } else if (event.type === INPUT_HOVER) {
        if (
          world.state.phase === PHASE_SELECT ||
          world.state.phase === PHASE_MOVE ||
          world.state.phase === PHASE_ACT
        ) {
          const tile = renderer.pickTile(event.x, event.y);
          if (tile) world.setCursor(tile.c, tile.r);
        }
      } else if (event.type === INPUT_MOVE) {
        world.moveCursor(event.dc, event.dr);
      } else if (event.type === INPUT_CONFIRM) {
        world.confirm();
      } else if (event.type === INPUT_WAIT) {
        world.wait();
      } else if (event.type === INPUT_CANCEL) {
        world.cancel();
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleInput();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        world.update(STEP);
        accumulator -= STEP;
        if (world.state.phase === PHASE_OVER) {
          accumulator = 0;
          break;
        }
      }
    } else {
      accumulator = 0;
    }
    if (world.state.noticeSeq !== lastNoticeSeq) {
      lastNoticeSeq = world.state.noticeSeq;
      announce(world.state.notice);
    }
    renderer.draw(world.state, screen);
  }

  announce(`${GAME_TITLE}. Press Enter or click to deploy.`);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
