// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, play, paused, game over and victory.
//
// ?seed=N fixes the survey. ?shot=title|explore|mine|victory (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DISCOVERY, EVENT_DOCK, EVENT_HIT, EVENT_MINE, EVENT_OVER, EVENT_SCAN, EVENT_SELL, EVENT_VICTORY } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const nebula = new Image();
nebula.src = './assets/nebula.jpg';
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, nebula);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best survey then lasts this visit only.
  }
}

// For play-testing and screenshots: the live world and screen, readable from the console.
let screen = SCREEN_TITLE;
let best = readBest();
window.__world = world;
window.__screen = () => screen;

function runShot(name) {
  const scene = stageShot(name, world);
  screen = scene.screen;
  renderer.clearTrail();
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.objectives());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  if (nebula.complete) requestAnimationFrame(paint);
  else {
    nebula.addEventListener('load', () => requestAnimationFrame(paint), { once: true });
    nebula.addEventListener('error', () => requestAnimationFrame(paint), { once: true });
  }
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();

  const input = createInput(canvas, (event) => {
    if (screen !== SCREEN_PLAY) return;
    const rect = canvas.getBoundingClientRect();
    const fx = ((event.clientX - rect.left) / rect.width) * FIELD.width;
    const fy = ((event.clientY - rect.top) / rect.height) * FIELD.height;
    let nearest = null;
    let nearestDist = 60;
    for (const site of world.state.sites) {
      const dist = Math.hypot(site.x - fx, site.y - fy);
      if (dist < nearestDist) {
        nearest = site;
        nearestDist = dist;
      }
    }
    world.state.targetId = nearest ? nearest.id : null;
    if (nearest) announce(`Course set for ${nearest.name}.`);
  });

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    world.reset();
    renderer.clearTrail();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Chart the Reach: scan planets, mine ore, sell at Haven Ring.');
  }

  function endGame() {
    screen = world.state.over === 'victory' ? SCREEN_VICTORY : SCREEN_OVER;
    const earned = Math.floor(world.state.ship.earned);
    if (earned > best) {
      best = earned;
      saveBest(best);
    }
    announce(screen === SCREEN_VICTORY
      ? `Survey complete. ${earned} credits earned. Best ${best}.`
      : `Survey lost. ${earned} credits earned. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_VICTORY) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function playEvents(events) {
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_SCAN) {
      audio.scanPing();
      announce('Site charted.');
    }
    if (events & EVENT_MINE) audio.mineTick();
    if (events & EVENT_SELL) audio.coin();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_DISCOVERY) {
      audio.scanPing();
      announce('Beacon recovered.');
    }
    if (events & EVENT_VICTORY) audio.victory();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { x: 0, y: 0 }, false, true);
      return;
    }
    const events = world.step(STEP, input.thrust(), input.interacting(), false);
    audio.setThrust(world.state.ship.thrusting);
    playEvents(events);
    if (events & (EVENT_OVER | EVENT_VICTORY)) {
      audio.setThrust(false);
      endGame();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, world.objectives());
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Veyla Reach. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
