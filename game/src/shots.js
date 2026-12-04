// The screenshot scenes behind ?shot=title|explore|mine|victory. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot (thrust
// toward the target site, brake to a hover, hold E to scan and mine, dock at Haven Ring to sell
// and refuel), so the frame is what a real game looks like and the same seed always gives the
// same frame. The victory scene plays a whole survey to its end: three planets mined, three
// dockings, the Meridian beacon recovered.
import { FIELD, SHIP, STAR, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY } from './render.js';

const TITLE_SECONDS = 5;
const MAX_LEG_STEPS = 60 * 45;

/** Bang-bang steering toward a point: full thrust while the velocity is far from the wanted one.
 * `slowAt` is the distance inside which the wanted speed eases toward a hover, so the ship
 * settles at a standoff instead of flying into what it is approaching. */
function steer(state, tx, ty, cruise, slowAt) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const stopAt = slowAt || 0;
  let wx = 0;
  let wy = 0;
  if (dist > stopAt) {
    // Ease the wanted speed down as the standoff closes, so the ship settles instead of
    // flying into what it is approaching.
    const wanted = Math.min(cruise, 30 + (dist - stopAt) * 1.0);
    wx = (dx / dist) * wanted;
    wy = (dy / dist) * wanted;
  }
  let ax = wx - ship.vx;
  let ay = wy - ship.vy;
  const starDist = Math.hypot(ship.x - STAR.x, ship.y - STAR.y);
  if (starDist < 175) {
    ax += ((ship.x - STAR.x) / starDist) * 260;
    ay += ((ship.y - STAR.y) / starDist) * 260;
  }
  const error = Math.hypot(ax, ay);
  if (error < 28) return { x: 0, y: 0 };
  return { x: ax / error, y: ay / error };
}

/** Step the world until `decide` says done (or the step budget runs out, or the run ends). */
function stepUntil(world, decide, maxSteps) {
  for (let index = 0; index < maxSteps; index += 1) {
    if (world.state.over) return false;
    const order = decide(world.state);
    if (order.done) return true;
    world.step(STEP, order.thrust || { x: 0, y: 0 }, !!order.interact, false);
  }
  return false;
}

function speedOf(state) {
  return Math.hypot(state.ship.vx, state.ship.vy);
}

/** Fly to a site and settle near it: within `arrive` of its centre and slower than 60. */
function flyTo(world, site, arrive) {
  return stepUntil(world, (state) => {
    const dist = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    const done = dist < arrive && speedOf(state) < 60;
    return { done, thrust: done ? { x: 0, y: 0 } : steer(state, site.x, site.y, 250, arrive) };
  }, MAX_LEG_STEPS);
}

/** A point that holds `standoff` away from a moving site, on the ship's side of it: the site
 * orbits, so the hold point moves with it instead of the planet drifting into a parked ship. */
function standoffPoint(state, site, standoff) {
  const dx = state.ship.x - site.x;
  const dy = state.ship.y - site.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: site.x + (dx / d) * standoff, y: site.y + (dy / d) * standoff };
}

/** Hold position near a site and work it: scan it, then mine it until the cargo target is met. */
function survey(world, site, cargoTarget) {
  return stepUntil(world, (state) => {
    const ship = state.ship;
    const cargo = ship.cargo.ferrite + ship.cargo.ice + ship.cargo.helium;
    const worked = site.charted && (!site.resource || site.unitsLeft === 0 || cargo >= cargoTarget);
    const done = worked && speedOf(state) < 40;
    let thrust = { x: 0, y: 0 };
    if (!done) {
      const point = standoffPoint(state, site, site.radius + 58);
      thrust = steer(state, point.x, point.y, 160, 10);
    }
    return { done, thrust, interact: !worked };
  }, MAX_LEG_STEPS);
}

/** Dock at Haven Ring and wait until the trade, refuel and repair are done. */
function dock(world) {
  const haven = world.siteById('haven');
  flyTo(world, haven, haven.radius + 30);
  return stepUntil(world, (state) => {
    const cargo = state.ship.cargo.ferrite + state.ship.cargo.ice + state.ship.cargo.helium;
    const done = state.docked && cargo === 0 && state.ship.fuel > 95;
    return { done, thrust: { x: 0, y: 0 }, interact: false };
  }, 60 * 8);
}

/** Recover the Meridian beacon: scan the derelict, then hold E on its signal. */
function recoverBeacon(world) {
  const meridian = world.siteById('meridian');
  flyTo(world, meridian, meridian.radius + 62);
  return stepUntil(world, (state) => {
    const done = meridian.beaconRecovered;
    const point = standoffPoint(state, meridian, meridian.radius + 58);
    const thrust = steer(state, point.x, point.y, 140, 10);
    return { done, thrust, interact: true };
  }, MAX_LEG_STEPS);
}

/** Fly toward a site and settle near it, trail behind, log full. */
function cruiseToward(world, site, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const state = world.state;
    const point = standoffPoint(state, site, site.radius + 95);
    world.step(STEP, steer(state, point.x, point.y, 250, 30), false, false);
  }
}

/**
 * Set `world` to the named scene (title, explore, mine or victory; any other name is title)
 * and return the screen to draw over it and the best survey to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'explore') {
    const thessaly = world.siteById('thessaly');
    const klymene = world.siteById('klymene');
    flyTo(world, thessaly, thessaly.radius + 78);
    survey(world, thessaly, 6);
    cruiseToward(world, klymene, 7);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'mine') {
    // Thessaly stays in the middle of the map, so the mining beam and the planet both read.
    const thessaly = world.siteById('thessaly');
    flyTo(world, thessaly, thessaly.radius + 78);
    survey(world, thessaly, 18);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'victory') {
    for (const id of ['thessaly', 'klymene', 'voss']) {
      const site = world.siteById(id);
      flyTo(world, site, site.radius + 78);
      survey(world, site, SHIP.cargoMax);
      dock(world);
    }
    recoverBeacon(world);
    const won = world.state.over === 'victory';
    return { screen: won ? SCREEN_VICTORY : world.state.over === null ? SCREEN_PLAY : SCREEN_OVER, best: Math.floor(world.state.ship.earned) };
  }
  for (let index = 0; index < TITLE_SECONDS / STEP; index += 1) {
    world.step(STEP, { x: 0, y: 0 }, false, true);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
