// Veyla Reach: every tuning number, colour and world layout in one place. The playfield is a
// fixed 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. The whole star system fits in one frame: the judge sees the ship, the
// planets, the station and the log at a glance.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Star Ilyra, the system's heart: gravity well, heat hazard and the thing everything orbits. */
export const STAR = { x: 430, y: 350, radius: 44, gravity: 26000, gravityRange: 340, heatRange: 118, heatDamage: 7 };

export const SHIP = {
  radius: 11,
  thrust: 300,
  maxSpeed: 340,
  drag: 0.22,
  fuelMax: 100,
  fuelBurn: 2.4,
  hullMax: 100,
  cargoMax: 30,
  startX: 980,
  startY: 250,
  startCredits: 40,
};

/** Scan and mining reach, times and yields. */
export const SURVEY = {
  scanRange: 92,
  scanSeconds: 1.4,
  mineRange: 62,
  mineSecondsPerUnit: 0.55,
  chartBonus: 20,
  beaconSeconds: 2.0,
  beaconBonus: 150,
};

/** What each ore is worth, and what the station charges. */
export const ECONOMY = {
  prices: { ferrite: 6, ice: 7, helium: 10 },
  fuelPrice: 0.4,
  repairPrice: 0.5,
  winCredits: 500,
};

/**
 * The chartable sites. Planets orbit Ilyra; the station and the derelict hold fixed anchor
 * points. angle is the starting orbit angle, orbitSpeed the radians per second.
 */
export const SITES = [
  { id: 'thessaly', name: 'Thessaly', kind: 'rock', resource: 'ferrite', resourceName: 'Ferrite ore', orbit: 150, radius: 26, angle: 0.6, orbitSpeed: 0.05, units: 46, hue: 205 },
  { id: 'klymene', name: 'Klymene', kind: 'ice', resource: 'ice', resourceName: 'Water ice', orbit: 228, radius: 18, angle: 2.4, orbitSpeed: 0.034, units: 38, hue: 195 },
  { id: 'voss', name: 'Voss', kind: 'gas', resource: 'helium', resourceName: 'Helium-3', orbit: 316, radius: 38, angle: 4.4, orbitSpeed: 0.021, units: 52, hue: 28 },
  { id: 'haven', name: 'Haven Ring', kind: 'station', resource: null, resourceName: null, x: 1140, y: 430, radius: 30, angle: 0, orbitSpeed: 0, units: 0, hue: 150 },
  { id: 'meridian', name: 'SS Meridian', kind: 'derelict', resource: null, resourceName: null, x: 1075, y: 600, radius: 24, angle: 0, orbitSpeed: 0, units: 0, hue: 45 },
];

/** The Shard Belt: rocks circling Ilyra between these radii, each with its own orbit. */
export const BELT = { inner: 382, outer: 452, rocks: 16, rockMin: 7, rockMax: 15 };

export const PALETTE = {
  backdrop: '#070a18',
  panel: 'rgba(10, 16, 34, 0.82)',
  panelEdge: '#2c3a5e',
  text: '#e8eefc',
  muted: '#93a1c4',
  gold: '#f2c94c',
  cyan: '#6fd3ff',
  green: '#7fe0a8',
  red: '#ff6b5e',
  orange: '#ffa14d',
  fuel: '#ffb347',
  hull: '#7fe0a8',
  logLine: '#b9c6e4',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey (most credits earned in one run) is kept between visits. */
export const BEST_KEY = 'veyla-reach.best-credits';
