// The game's rules and state, with no drawing and no browser in it: the survey ship's
// Newtonian flight, Ilyra's gravity and heat, the orbiting planets, the Shard Belt, scanning,
// mining, docking and trade at Haven Ring, the mission log, the three objectives and the win
// and loss conditions. step() advances one fixed step and returns what happened as bit flags,
// so the caller can react (sound, announcements) without the world knowing about screens.

import { BELT, ECONOMY, FIELD, SHIP, SITES, STAR, SURVEY } from './config.js';

export const EVENT_HIT = 1;
export const EVENT_SCAN = 2;
export const EVENT_MINE = 4;
export const EVENT_SELL = 8;
export const EVENT_DOCK = 16;
export const EVENT_DISCOVERY = 32;
export const EVENT_VICTORY = 64;
export const EVENT_OVER = 128;

const CHARTABLE = ['thessaly', 'klymene', 'voss', 'meridian', 'haven'];

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const ship = {
    x: SHIP.startX, y: SHIP.startY, vx: 0, vy: 0, angle: Math.PI,
    fuel: SHIP.fuelMax, hull: SHIP.hullMax, credits: SHIP.startCredits, earned: 0,
    cargo: { ferrite: 0, ice: 0, helium: 0 }, thrusting: false,
  };
  const sites = SITES.map((def) => ({
    ...def, x: def.x ?? 0, y: def.y ?? 0, charted: false, scanProgress: 0,
    beaconProgress: 0, beaconRecovered: false, unitsLeft: def.units, mined: false,
  }));
  const rocks = [];
  for (let i = 0; i < BELT.rocks; i += 1) {
    rocks.push({
      angle: random() * Math.PI * 2,
      radius: BELT.inner + random() * (BELT.outer - BELT.inner),
      size: BELT.rockMin + random() * (BELT.rockMax - BELT.rockMin),
      spin: (random() - 0.5) * 1.2,
      rot: random() * Math.PI * 2,
      x: 0, y: 0,
    });
  }
  const particles = [];
  const log = [];
  const state = {
    ship, sites, rocks, particles, log,
    elapsed: 0, over: null, docked: false, targetId: null,
    hitCooldown: 0, strandedTimer: 0, scanTarget: null, mineTarget: null,
  };

  function clock() {
    const total = Math.floor(state.elapsed);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `T+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function addLog(text) {
    log.push({ t: clock(), text });
    if (log.length > 7) log.shift();
  }

  function cargoTotal() {
    return ship.cargo.ferrite + ship.cargo.ice + ship.cargo.helium;
  }

  function chartedCount() {
    return sites.filter((site) => site.charted).length;
  }

  function siteById(id) {
    return sites.find((site) => site.id === id) ?? null;
  }

  function placeSites() {
    for (const site of sites) {
      if (site.orbit) {
        site.x = STAR.x + Math.cos(site.angle) * site.orbit;
        site.y = STAR.y + Math.sin(site.angle) * site.orbit;
      }
    }
    for (const rock of rocks) {
      rock.x = STAR.x + Math.cos(rock.angle) * rock.radius;
      rock.y = STAR.y + Math.sin(rock.angle) * rock.radius;
    }
  }

  function reset() {
    ship.x = SHIP.startX;
    ship.y = SHIP.startY;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = Math.PI;
    ship.fuel = SHIP.fuelMax;
    ship.hull = SHIP.hullMax;
    ship.credits = SHIP.startCredits;
    ship.earned = 0;
    ship.cargo = { ferrite: 0, ice: 0, helium: 0 };
    ship.thrusting = false;
    for (const site of sites) {
      site.charted = false;
      site.scanProgress = 0;
      site.beaconProgress = 0;
      site.beaconRecovered = false;
      site.unitsLeft = site.units;
      site.mined = false;
    }
    particles.length = 0;
    log.length = 0;
    state.elapsed = 0;
    state.over = null;
    state.docked = false;
    state.targetId = null;
    state.hitCooldown = 0;
    state.strandedTimer = 0;
    state.scanTarget = null;
    state.mineTarget = null;
    addLog('Survey launched from Haven Ring. Chart the Reach.');
    placeSites();
  }

  function burst(x, y, count, color) {
    for (let i = 0; i < count; i += 1) {
      if (particles.length > 120) return;
      const a = random() * Math.PI * 2;
      const speed = 20 + random() * 60;
      particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 0.5 + random() * 0.4, color });
    }
  }

  function damage(amount, cause) {
    if (state.hitCooldown > 0) return 0;
    ship.hull = Math.max(0, ship.hull - amount);
    state.hitCooldown = 0.8;
    addLog(`${cause} — hull ${Math.round(ship.hull)}%.`);
    return EVENT_HIT;
  }

  function dockTrade() {
    let events = 0;
    const total = cargoTotal();
    if (total > 0) {
      let value = 0;
      for (const kind of ['ferrite', 'ice', 'helium']) {
        value += ship.cargo[kind] * ECONOMY.prices[kind];
        ship.cargo[kind] = 0;
      }
      ship.credits += value;
      ship.earned += value;
      addLog(`Sold ${total} units of ore at Haven Ring — +${value} credits.`);
      events |= EVENT_SELL;
    }
    const fuelNeed = SHIP.fuelMax - ship.fuel;
    if (fuelNeed > 0.5) {
      const cost = Math.min(ship.credits, Math.ceil(fuelNeed * ECONOMY.fuelPrice));
      const bought = cost / ECONOMY.fuelPrice;
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + bought);
      ship.credits -= cost;
      if (bought > 1) addLog(`Refuelled ${Math.round(bought)} units — ${cost} credits.`);
    }
    const hullNeed = SHIP.hullMax - ship.hull;
    if (hullNeed > 0.5) {
      const cost = Math.min(ship.credits, Math.ceil(hullNeed * ECONOMY.repairPrice));
      const fixed = cost / ECONOMY.repairPrice;
      ship.hull = Math.min(SHIP.hullMax, ship.hull + fixed);
      ship.credits -= cost;
      if (fixed > 1) addLog(`Hull patched ${Math.round(fixed)}% — ${cost} credits.`);
    }
    if (!sites.find((s) => s.id === 'haven').charted) {
      sites.find((s) => s.id === 'haven').charted = true;
      addLog('Charted Haven Ring — the Reach has a home port.');
    }
    return events;
  }

  /**
   * One fixed step. `thrust` is the -1..1 thrust vector, `interact` holds E (scan / mine).
   * With `harmless` set (the title screen's backdrop) the ship drifts, nothing is scanned or
   * mined, and nothing can hurt it.
   */
  function step(dt, thrust, interact, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.hitCooldown > 0) state.hitCooldown -= dt;

    for (const site of sites) {
      if (site.orbit) site.angle += site.orbitSpeed * dt;
    }
    for (const rock of rocks) {
      rock.angle += 0.008 * dt * (380 / rock.radius);
      rock.rot += rock.spin * dt;
    }
    placeSites();

    // --- flight: thrust, star gravity, drag, then integrate ---
    const thrusting = !harmless && ship.fuel > 0 && (thrust.x !== 0 || thrust.y !== 0);
    ship.thrusting = thrusting;
    if (thrusting) {
      const len = Math.hypot(thrust.x, thrust.y) || 1;
      ship.vx += (thrust.x / len) * SHIP.thrust * dt;
      ship.vy += (thrust.y / len) * SHIP.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
      ship.angle = Math.atan2(thrust.y, thrust.x);
    }
    const starDist = distance(ship.x, ship.y, STAR.x, STAR.y);
    if (starDist < STAR.gravityRange && starDist > STAR.radius) {
      const pull = Math.min(70, STAR.gravity / (starDist * starDist));
      ship.vx += ((STAR.x - ship.x) / starDist) * pull * dt;
      ship.vy += ((STAR.y - ship.y) / starDist) * pull * dt;
    }
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 16) { ship.x = 16; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > FIELD.width - 16) { ship.x = FIELD.width - 16; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 16) { ship.y = 16; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > FIELD.height - 16) { ship.y = FIELD.height - 16; ship.vy = -Math.abs(ship.vy) * 0.5; }

    if (!harmless) {
      // --- heat near Ilyra ---
      if (starDist < STAR.heatRange) {
        ship.hull = Math.max(0, ship.hull - STAR.heatDamage * dt);
      }
      // --- collisions with planets, the station and the derelict ---
      for (const site of sites) {
        const d = distance(ship.x, ship.y, site.x, site.y);
        const min = site.radius + SHIP.radius;
        if (d < min && d > 0.01) {
          const nx = (ship.x - site.x) / d;
          const ny = (ship.y - site.y) / d;
          ship.x = site.x + nx * min;
          ship.y = site.y + ny * min;
          const dot = ship.vx * nx + ship.vy * ny;
          if (dot < 0) {
            ship.vx -= 1.6 * dot * nx;
            ship.vy -= 1.6 * dot * ny;
          }
          if (site.kind !== 'station') events |= damage(8, `Impact with ${site.name}`);
        }
      }
      // --- collisions with belt rocks ---
      for (const rock of rocks) {
        const d = distance(ship.x, ship.y, rock.x, rock.y);
        const min = rock.size + SHIP.radius - 2;
        if (d < min && d > 0.01) {
          const nx = (ship.x - rock.x) / d;
          const ny = (ship.y - rock.y) / d;
          ship.x = rock.x + nx * min;
          ship.y = rock.y + ny * min;
          const dot = ship.vx * nx + ship.vy * ny;
          if (dot < 0) {
            ship.vx -= 1.6 * dot * nx;
            ship.vy -= 1.6 * dot * ny;
          }
          events |= damage(6, 'Struck a shard rock');
        }
      }
    }

    // --- docking at Haven Ring: slow and close trades, refuels and repairs ---
    const haven = siteById('haven');
    const havenDist = distance(ship.x, ship.y, haven.x, haven.y);
    const shipSpeed = Math.hypot(ship.vx, ship.vy);
    if (!harmless && havenDist < haven.radius + 42 && shipSpeed < 70) {
      if (!state.docked) {
        state.docked = true;
        addLog('Docked at Haven Ring.');
        events |= EVENT_DOCK;
      }
      events |= dockTrade();
    } else if (havenDist > haven.radius + 70 || shipSpeed > 120) {
      state.docked = false;
    }

    // --- scan, mine and the Meridian beacon ---
    state.scanTarget = null;
    state.mineTarget = null;
    if (!harmless && interact && !state.docked && !state.over) {
      let nearest = null;
      let nearestDist = Infinity;
      for (const site of sites) {
        if (site.kind === 'station') continue;
        const d = distance(ship.x, ship.y, site.x, site.y) - site.radius;
        if (d < SURVEY.scanRange && d < nearestDist) {
          nearest = site;
          nearestDist = d;
        }
      }
      if (nearest) {
        if (!nearest.charted) {
          state.scanTarget = nearest;
          nearest.scanProgress += dt / SURVEY.scanSeconds;
          if (nearest.scanProgress >= 1) {
            nearest.charted = true;
            nearest.scanProgress = 0;
            ship.credits += SURVEY.chartBonus;
            ship.earned += SURVEY.chartBonus;
            const found = nearest.resource
              ? `${nearest.name} charted — ${nearest.resourceName}, ${nearest.unitsLeft} units. +${SURVEY.chartBonus} credits.`
              : `${nearest.name} charted — a drifting hulk, and a beacon blinking inside. +${SURVEY.chartBonus} credits.`;
            addLog(found);
            burst(nearest.x, nearest.y, 10, '#6fd3ff');
            events |= EVENT_SCAN;
          }
        } else if (nearest.kind === 'derelict' && !nearest.beaconRecovered) {
          state.scanTarget = nearest;
          nearest.beaconProgress += dt / SURVEY.beaconSeconds;
          if (nearest.beaconProgress >= 1) {
            nearest.beaconRecovered = true;
            ship.credits += SURVEY.beaconBonus;
            ship.earned += SURVEY.beaconBonus;
            addLog(`Beacon recovered from the SS Meridian — +${SURVEY.beaconBonus} credits.`);
            burst(nearest.x, nearest.y, 16, '#f2c94c');
            events |= EVENT_DISCOVERY;
          }
        } else if (nearest.resource && nearest.unitsLeft > 0 && cargoTotal() < SHIP.cargoMax) {
          state.mineTarget = nearest;
          nearest.mined = true;
          nearest.scanProgress += dt / SURVEY.mineSecondsPerUnit;
          if (nearest.scanProgress >= 1) {
            nearest.scanProgress = 0;
            nearest.unitsLeft -= 1;
            ship.cargo[nearest.resource] += 1;
            burst(ship.x, ship.y, 3, '#f2c94c');
            events |= EVENT_MINE;
            if (nearest.unitsLeft === 0) addLog(`${nearest.name} is mined out.`);
          }
        }
      }
    } else {
      for (const site of sites) {
        if (!site.charted) site.scanProgress = Math.max(0, site.scanProgress - dt * 0.5);
      }
    }

    // --- particles ---
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // --- loss and victory ---
    if (!harmless && !state.over) {
      if (ship.hull <= 0) {
        state.over = 'destroyed';
        addLog('Hull failure. The Kestrel is lost.');
        events |= EVENT_OVER;
      } else if (ship.fuel <= 0 && shipSpeed < 8 && havenDist > 350) {
        state.strandedTimer += dt;
        if (state.strandedTimer > 6) {
          state.over = 'stranded';
          addLog('Out of fuel, adrift too far from Haven Ring.');
          events |= EVENT_OVER;
        }
      } else {
        state.strandedTimer = 0;
      }
      const meridian = siteById('meridian');
      if (chartedCount() === CHARTABLE.length && ship.earned >= ECONOMY.winCredits && meridian.beaconRecovered) {
        state.over = 'victory';
        addLog('Survey complete — the Reach is charted.');
        events |= EVENT_VICTORY;
      }
    }
    if (state.over) {
      state.scanTarget = null;
      state.mineTarget = null;
    }
    return events;
  }

  reset();
  return {
    state, reset, step, cargoTotal, chartedCount, siteById,
    objectives() {
      return {
        charted: chartedCount(),
        chartedTotal: CHARTABLE.length,
        earned: Math.floor(ship.earned),
        earnedTarget: ECONOMY.winCredits,
        beacon: siteById('meridian').beaconRecovered,
      };
    },
  };
}
