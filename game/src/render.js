// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop colour.
// The nebula photograph backs the whole map; planets, the star and the station are drawn
// procedurally in layered gradients, so every frame is the game's own art. Text that holds a
// number is rebuilt only when the number changes, so a frame allocates nothing.
import { FIELD, FONT, PALETTE, SHIP, STAR, SURVEY } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_VICTORY = 'victory';

/** Seeded surface detail per planet: craters and bands fixed by the site's id, not by chance. */
function surfaceFeatures(seed, count) {
  const random = createRandom(seed);
  const features = [];
  for (let i = 0; i < count; i += 1) {
    features.push({ a: random() * Math.PI * 2, r: 0.15 + random() * 0.7, s: 0.08 + random() * 0.2, tone: random() });
  }
  return features;
}

function cachedLabel(prefix) {
  let value = '';
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/** Word-wrap a log line to at most `width` characters a line, for the mission log panel. */
function wrapLogLine(line, width) {
  const words = line.split(' ');
  const lines = [''];
  for (const word of words) {
    if (lines[lines.length - 1].length + word.length + 1 > width && lines[lines.length - 1].length > 0) {
      lines.push(word);
    } else {
      lines[lines.length - 1] += (lines[lines.length - 1].length > 0 ? ' ' : '') + word;
    }
  }
  return lines;
}

export function createRenderer(canvas, nebula) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const creditsLabel = cachedLabel('⧫ ');
  const oreLabel = cachedLabel('Ore ');
  const sitesLabel = cachedLabel('Sites ');

  function formatClock(seconds) {
    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `T+${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const trail = [];

  // A fixed starfield: 220 stars placed once from a seed, twinkling on the world's clock.
  const starRandom = createRandom(20261204);
  const stars = [];
  for (let i = 0; i < 220; i += 1) {
    stars.push({ x: starRandom() * FIELD.width, y: starRandom() * FIELD.height, r: 0.5 + starRandom() * 1.3, tw: starRandom() * Math.PI * 2 });
  }
  const featuresBySite = new Map();
  for (const id of ['thessaly', 'klymene', 'voss']) featuresBySite.set(id, surfaceFeatures(id.length * 977 + id.charCodeAt(0), 9));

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

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function bar(x, y, width, height, fraction, color, back) {
    context.fillStyle = back || 'rgba(255,255,255,0.14)';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, fraction)) * width, height);
  }

  function drawBackdrop(state) {
    if (nebula && nebula.complete && nebula.naturalWidth > 0) {
      context.drawImage(nebula, 0, 0, FIELD.width, FIELD.height);
    } else {
      const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
      grad.addColorStop(0, '#0a0e24');
      grad.addColorStop(1, '#05070f');
      context.fillStyle = grad;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    for (const star of stars) {
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(state.elapsed * 1.4 + star.tw));
      context.globalAlpha = alpha;
      context.fillStyle = '#dfe8ff';
      context.fillRect(star.x, star.y, star.r, star.r);
    }
    context.globalAlpha = 1;
  }

  function drawStar(state) {
    const flicker = 1 + 0.05 * Math.sin(state.elapsed * 2.1);
    const glow = context.createRadialGradient(STAR.x, STAR.y, STAR.radius * 0.4, STAR.x, STAR.y, STAR.radius * 3.2 * flicker);
    glow.addColorStop(0, 'rgba(255, 236, 170, 0.85)');
    glow.addColorStop(0.25, 'rgba(255, 178, 80, 0.35)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(STAR.x, STAR.y, STAR.radius * 3.2 * flicker, 0, Math.PI * 2);
    context.fill();
    const body = context.createRadialGradient(STAR.x - 10, STAR.y - 12, 4, STAR.x, STAR.y, STAR.radius);
    body.addColorStop(0, '#fff8dd');
    body.addColorStop(0.55, '#ffd76a');
    body.addColorStop(1, '#ff8c2e');
    context.fillStyle = body;
    context.beginPath();
    context.arc(STAR.x, STAR.y, STAR.radius, 0, Math.PI * 2);
    context.fill();
    text('ILYRA', STAR.x, STAR.y + STAR.radius + 20, 13, PALETTE.muted, 'center');
    text('heat hazard', STAR.x, STAR.y + STAR.radius + 36, 11, 'rgba(255,140,90,0.85)', 'center');
  }

  function drawOrbit(site) {
    if (!site.orbit) return;
    context.strokeStyle = 'rgba(160, 190, 255, 0.16)';
    context.setLineDash([4, 8]);
    context.beginPath();
    context.arc(STAR.x, STAR.y, site.orbit, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
  }

  function drawPlanet(site, state) {
    const features = featuresBySite.get(site.id) || [];
    const base = context.createRadialGradient(site.x - site.radius * 0.35, site.y - site.radius * 0.4, site.radius * 0.1, site.x, site.y, site.radius);
    if (site.kind === 'rock') {
      base.addColorStop(0, '#d98a5f');
      base.addColorStop(0.6, '#9c5a38');
      base.addColorStop(1, '#5e2f1c');
    } else if (site.kind === 'ice') {
      base.addColorStop(0, '#eef7ff');
      base.addColorStop(0.6, '#a8cfe8');
      base.addColorStop(1, '#5d84a8');
    } else {
      base.addColorStop(0, '#ffe9b8');
      base.addColorStop(0.5, '#e8a34c');
      base.addColorStop(1, '#8a5a24');
    }
    context.fillStyle = base;
    context.beginPath();
    context.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
    context.fill();
    if (site.kind === 'gas') {
      context.save();
      context.beginPath();
      context.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
      context.clip();
      for (let i = 0; i < 5; i += 1) {
        context.fillStyle = i % 2 ? 'rgba(255, 220, 160, 0.35)' : 'rgba(160, 90, 30, 0.3)';
        context.fillRect(site.x - site.radius, site.y - site.radius + (i * site.radius * 2) / 5, site.radius * 2, site.radius * 0.32);
      }
      context.fillStyle = 'rgba(200, 70, 40, 0.55)';
      context.beginPath();
      context.ellipse(site.x + site.radius * 0.3, site.y + site.radius * 0.25, site.radius * 0.3, site.radius * 0.16, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    } else {
      for (const f of features) {
        const cx = site.x + Math.cos(f.a) * f.r * site.radius;
        const cy = site.y + Math.sin(f.a) * f.r * site.radius;
        context.fillStyle = f.tone > 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.16)';
        context.beginPath();
        context.arc(cx, cy, f.s * site.radius, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.strokeStyle = 'rgba(180, 220, 255, 0.28)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(site.x, site.y, site.radius + 2, 0, Math.PI * 2);
    context.stroke();
    context.lineWidth = 1;
    const labelY = site.y - site.radius - 10;
    text(site.name, site.x, labelY, 14, PALETTE.text, 'center', true);
    if (!site.charted) {
      text('? uncharted', site.x, site.y + site.radius + 16, 11, PALETTE.gold, 'center');
    } else if (site.resource) {
      text(`${site.resourceName} · ${site.unitsLeft}u left`, site.x, site.y + site.radius + 16, 11, PALETTE.green, 'center');
    }
  }

  function drawStation(site, state) {
    const blink = 0.5 + 0.5 * Math.sin(state.elapsed * 3);
    context.strokeStyle = '#9fd8c9';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(site.x, site.y, site.radius, 0, Math.PI * 2);
    context.stroke();
    context.lineWidth = 2;
    context.beginPath();
    context.arc(site.x, site.y, site.radius * 0.55, 0, Math.PI * 2);
    context.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + state.elapsed * 0.15;
      context.beginPath();
      context.moveTo(site.x + Math.cos(a) * site.radius * 0.55, site.y + Math.sin(a) * site.radius * 0.55);
      context.lineTo(site.x + Math.cos(a) * site.radius, site.y + Math.sin(a) * site.radius);
      context.stroke();
    }
    context.fillStyle = `rgba(127, 224, 168, ${0.4 + 0.6 * blink})`;
    context.beginPath();
    context.arc(site.x, site.y, 4, 0, Math.PI * 2);
    context.fill();
    text(site.name, site.x, site.y - site.radius - 10, 14, PALETTE.text, 'center', true);
    text(state.docked ? 'DOCKED — trading, refuelling' : 'dock: slow to under 70 speed', site.x, site.y + site.radius + 16, 11, state.docked ? PALETTE.green : PALETTE.muted, 'center');
  }

  function drawDerelict(site, state) {
    const blink = 0.5 + 0.5 * Math.sin(state.elapsed * 2.4);
    context.save();
    context.translate(site.x, site.y);
    context.rotate(-0.5);
    context.fillStyle = '#8a7f6a';
    context.fillRect(-26, -7, 52, 14);
    context.fillStyle = '#5d5344';
    context.fillRect(-34, -4, 12, 8);
    context.fillStyle = '#a89a7c';
    context.fillRect(6, -11, 18, 8);
    context.strokeStyle = 'rgba(255, 90, 70, 0.7)';
    context.beginPath();
    context.moveTo(-8, -7);
    context.lineTo(2, 7);
    context.stroke();
    context.restore();
    context.fillStyle = `rgba(255, 80, 60, ${0.35 + 0.65 * blink})`;
    context.beginPath();
    context.arc(site.x + 14, site.y - 14, 3.5, 0, Math.PI * 2);
    context.fill();
    text(site.name, site.x, site.y - site.radius - 10, 14, PALETTE.text, 'center', true);
    if (!site.charted) text('? uncharted', site.x, site.y + site.radius + 16, 11, PALETTE.gold, 'center');
    else if (!site.beaconRecovered) text('beacon inside — hold E to recover', site.x, site.y + site.radius + 16, 11, PALETTE.gold, 'center');
    else text('beacon recovered', site.x, site.y + site.radius + 16, 11, PALETTE.green, 'center');
  }

  function drawBelt(state) {
    context.strokeStyle = 'rgba(200, 180, 140, 0.12)';
    context.beginPath();
    context.arc(STAR.x, STAR.y, 417, 0, Math.PI * 2);
    context.stroke();
    for (const rock of state.rocks) {
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.rot);
      context.fillStyle = '#7a6a55';
      context.beginPath();
      context.moveTo(-rock.size, -rock.size * 0.6);
      context.lineTo(rock.size * 0.7, -rock.size);
      context.lineTo(rock.size, rock.size * 0.5);
      context.lineTo(-rock.size * 0.4, rock.size);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(255, 230, 190, 0.25)';
      context.beginPath();
      context.moveTo(-rock.size, -rock.size * 0.6);
      context.lineTo(rock.size * 0.7, -rock.size);
      context.lineTo(0, 0);
      context.closePath();
      context.fill();
      context.restore();
    }
    text('THE SHARD BELT', STAR.x + 300, STAR.y - 400, 12, 'rgba(200,180,140,0.75)', 'center');
  }

  function drawShip(state) {
    const ship = state.ship;
    trail.push({ x: ship.x, y: ship.y });
    if (trail.length > 26) trail.shift();
    for (let i = 1; i < trail.length; i += 1) {
      context.globalAlpha = (i / trail.length) * 0.5;
      context.strokeStyle = '#8fdcff';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(trail[i - 1].x, trail[i - 1].y);
      context.lineTo(trail[i].x, trail[i].y);
      context.stroke();
    }
    context.globalAlpha = 1;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    context.scale(1.3, 1.3);
    if (ship.thrusting) {
      const flick = 14 + 8 * Math.sin(state.elapsed * 40);
      const flame = context.createLinearGradient(-10, 0, -10 - flick, 0);
      flame.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      flame.addColorStop(1, 'rgba(255, 90, 40, 0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-10, -5);
      context.lineTo(-10 - flick, 0);
      context.lineTo(-10, 5);
      context.closePath();
      context.fill();
    }
    const hullGrad = context.createLinearGradient(0, -8, 0, 8);
    hullGrad.addColorStop(0, '#dfe9ff');
    hullGrad.addColorStop(0.5, '#7fa8d8');
    hullGrad.addColorStop(1, '#3c5a86');
    context.fillStyle = hullGrad;
    context.beginPath();
    context.moveTo(16, 0);
    context.lineTo(-8, -9);
    context.lineTo(-13, -4);
    context.lineTo(-13, 4);
    context.lineTo(-8, 9);
    context.closePath();
    context.fill();
    context.fillStyle = '#1b2f4d';
    context.beginPath();
    context.arc(6, 0, 3.4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#9fe8ff';
    context.beginPath();
    context.arc(6, 0, 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (ship.hull < 35) {
      context.fillStyle = `rgba(255, 90, 70, ${0.25 + 0.2 * Math.sin(state.elapsed * 6)})`;
      context.beginPath();
      context.arc(ship.x, ship.y, 20, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawScanAndMine(state) {
    const ship = state.ship;
    if (state.scanTarget) {
      const site = state.scanTarget;
      const progress = site.charted ? site.beaconProgress : site.scanProgress;
      const label = site.charted ? 'RECOVERING BEACON' : 'SCANNING';
      context.strokeStyle = 'rgba(111, 211, 255, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(site.x, site.y, site.radius + 14, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      context.stroke();
      context.lineWidth = 1;
      text(`${label} ${(progress * 100) | 0}%`, site.x, site.y - site.radius - 28, 12, PALETTE.cyan, 'center', true);
    }
    if (state.mineTarget) {
      const site = state.mineTarget;
      context.strokeStyle = 'rgba(242, 201, 76, 0.85)';
      context.lineWidth = 2;
      context.setLineDash([6, 5]);
      context.beginPath();
      context.moveTo(ship.x, ship.y);
      context.lineTo(site.x, site.y);
      context.stroke();
      context.setLineDash([]);
      text('MINING…', site.x, site.y - site.radius - 28, 12, PALETTE.gold, 'center', true);
    }
    for (const p of state.particles) {
      context.globalAlpha = Math.max(0, p.life * 1.6);
      context.fillStyle = p.color;
      context.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    context.globalAlpha = 1;
  }

  function drawNavTarget(state) {
    if (!state.targetId) return;
    const site = state.sites.find((s) => s.id === state.targetId);
    if (!site) return;
    const ship = state.ship;
    const dist = Math.hypot(site.x - ship.x, site.y - ship.y);
    context.strokeStyle = 'rgba(127, 224, 168, 0.55)';
    context.setLineDash([3, 7]);
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(site.x, site.y);
    context.stroke();
    context.setLineDash([]);
    context.strokeStyle = 'rgba(127, 224, 168, 0.9)';
    context.beginPath();
    context.arc(site.x, site.y, site.radius + 8, 0, Math.PI * 2);
    context.stroke();
    text(`${site.name} — ${Math.round(dist)}u`, (ship.x + site.x) / 2, (ship.y + site.y) / 2 - 10, 12, PALETTE.green, 'center');
  }

  function drawHud(state, objectives) {
    const ship = state.ship;
    context.fillStyle = 'rgba(6, 10, 24, 0.78)';
    context.fillRect(0, 0, FIELD.width, 46);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 46, FIELD.width, 1);
    context.textBaseline = 'top';
    text('VEYLA REACH', 16, 13, 18, PALETTE.text, 'left', true);
    text(formatClock(state.elapsed), 16, 30, 11, PALETTE.muted, 'left');
    text(creditsLabel(Math.floor(ship.credits)), 250, 12, 20, PALETTE.gold, 'left', true);
    text('credits', 250, 32, 10, PALETTE.muted, 'left');
    text('FUEL', 400, 13, 12, PALETTE.muted, 'left', true);
    bar(400, 30, 130, 10, ship.fuel / SHIP.fuelMax, ship.fuel < 25 ? PALETTE.red : PALETTE.fuel);
    text('HULL', 560, 13, 12, PALETTE.muted, 'left', true);
    bar(560, 30, 130, 10, ship.hull / SHIP.hullMax, ship.hull < 35 ? PALETTE.red : PALETTE.hull);
    const oreTotal = ship.cargo.ferrite + ship.cargo.ice + ship.cargo.helium;
    text(oreLabel(`${oreTotal}/${SHIP.cargoMax}`), 730, 12, 20, PALETTE.text, 'left', true);
    text(`fer ${ship.cargo.ferrite} · ice ${ship.cargo.ice} · he ${ship.cargo.helium}`, 730, 32, 10, PALETTE.muted, 'left');
    text(sitesLabel(`${objectives.charted}/${objectives.chartedTotal}`), 950, 12, 20, PALETTE.text, 'left', true);
    text('sites charted', 950, 32, 10, PALETTE.muted, 'left');
    text(`EARNED ${objectives.earned}/${objectives.earnedTarget}`, 1100, 12, 14, objectives.earned >= objectives.earnedTarget ? PALETTE.green : PALETTE.text, 'left', true);
    text(objectives.beacon ? 'beacon ✓' : 'beacon …', 1100, 30, 11, objectives.beacon ? PALETTE.green : PALETTE.muted, 'left');
  }

  function drawLogPanel(state, objectives) {
    const x = FIELD.width - 308;
    const y = 58;
    const height = 232;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, 296, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x, y, 296, height);
    context.textBaseline = 'top';
    text('MISSION LOG', x + 12, y + 10, 13, PALETTE.gold, 'left', true);
    let ly = y + 34;
    for (const entry of state.log.slice(-3)) {
      const wrapped = wrapLogLine(`${entry.t}  ${entry.text}`, 46);
      for (const line of wrapped.slice(0, 2)) {
        text(line, x + 12, ly, 11, PALETTE.logLine, 'left');
        ly += 15;
      }
    }
    const oy = y + 130;
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x + 12, oy, 272, 1);
    text('OBJECTIVES', x + 12, oy + 8, 13, PALETTE.gold, 'left', true);
    const lines = [
      [`Chart all ${objectives.chartedTotal} sites`, objectives.charted === objectives.chartedTotal],
      [`Earn ${objectives.earnedTarget} credits`, objectives.earned >= objectives.earnedTarget],
      ['Recover the Meridian beacon', objectives.beacon],
    ];
    let lineY = oy + 30;
    for (const [label, done] of lines) {
      text(done ? '✓' : '○', x + 12, lineY, 13, done ? PALETTE.green : PALETTE.muted, 'left');
      text(label, x + 32, lineY, 12.5, done ? PALETTE.green : PALETTE.text, 'left');
      lineY += 20;
    }
  }

  function drawHints() {
    context.textBaseline = 'top';
    text('WASD / arrows — thrust    E — scan / mine (hold)    Click a planet — set course    P — pause    M — mute', 16, FIELD.height - 24, 12.5, 'rgba(200, 212, 240, 0.75)', 'left');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(6, 10, 24, 0.88)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 1;
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 118 + i * 32, 19, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 20, PALETTE.gold, 'center');
  }

  /** Paint one frame: the map, then the HUD and log, then a panel for the screen. */
  function draw(state, screen, best, objectives) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackdrop(state);
    for (const site of state.sites) drawOrbit(site);
    drawBelt(state);
    drawStar(state);
    for (const site of state.sites) {
      if (site.kind === 'station') drawStation(site, state);
      else if (site.kind === 'derelict') drawDerelict(site, state);
      else drawPlanet(site, state);
    }
    drawNavTarget(state);
    drawShip(state);
    drawScanAndMine(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('VEYLA REACH', ['Chart the Reach. Mine it. Bring the survey home.', 'A survey ship, five sites, one star that bites.', best > 0 ? `Best survey yet: ${best} credits earned.` : ''], 'Press Space or click to launch');
      return;
    }
    drawHud(state, objectives);
    drawLogPanel(state, objectives);
    drawHints();
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The Reach waits for no one. Except now.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const cause = state.over === 'stranded'
        ? 'Out of fuel, adrift beyond rescue.'
        : 'Hull failure — the Kestrel is lost.';
      drawPanel('Survey lost', [cause, `Credits earned: ${Math.floor(state.ship.earned)}  ·  Sites charted: ${objectives.charted}/${objectives.chartedTotal}`], 'Press Space or click to fly again');
    } else if (screen === SCREEN_VICTORY) {
      drawPanel('SURVEY COMPLETE', [`All ${objectives.chartedTotal} sites charted. Beacon home.`, `Credits earned: ${Math.floor(state.ship.earned)}  ·  Time ${formatClock(state.elapsed)}`, 'The Reach is mapped — and it was worth the fuel.'], 'Press Space or click to survey again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, clearTrail() { trail.length = 0; } };
}
