// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The battlefield is an 8x8 diamond grid. originX/originY are the centre of tile (0, 0). */
export const GRID = { cols: 8, rows: 8 };
export const TILE = { width: 104, height: 52, originX: 640, originY: 158 };

export const TERRAIN = {
  GRASS: 'grass',
  STONE: 'stone',
  COVER: 'cover',
  WATER: 'water',
};

/** Cover soaks 30% of an incoming hit. Facing makes a frontal hit weaker, a rear hit stronger. */
export const COMBAT = {
  coverMultiplier: 0.7,
  frontMultiplier: 0.85,
  rearMultiplier: 1.25,
  minimumDamage: 1,
};

/** The four squad roles, plus the turret the Engineer can place once. Both sides use these rules. */
export const UNIT_TYPES = {
  vanguard: {
    name: 'Vanguard',
    short: 'V',
    maxHp: 34,
    damage: 11,
    move: 3,
    range: 1,
    initiative: 14,
    role: 'melee',
  },
  ranger: {
    name: 'Ranger',
    short: 'R',
    maxHp: 24,
    damage: 9,
    move: 3,
    range: 2,
    initiative: 18,
    role: 'ranged',
  },
  medic: {
    name: 'Medic',
    short: 'M',
    maxHp: 22,
    damage: 5,
    heal: 9,
    move: 3,
    range: 1,
    initiative: 10,
    role: 'medic',
  },
  engineer: {
    name: 'Engineer',
    short: 'E',
    maxHp: 26,
    damage: 7,
    move: 2,
    range: 1,
    initiative: 8,
    role: 'engineer',
  },
  turret: {
    name: 'Turret',
    short: 'T',
    maxHp: 10,
    damage: 6,
    move: 0,
    range: 2,
    initiative: 6,
    role: 'turret',
  },
};

/** Starting cells. Player holds the lower rank; the enemy mirrors it from the upper rank. */
export const DEPLOYMENT = {
  player: [
    { type: 'medic', c: 2, r: 6 },
    { type: 'vanguard', c: 3, r: 7 },
    { type: 'ranger', c: 4, r: 7 },
    { type: 'engineer', c: 5, r: 6 },
  ],
  enemy: [
    { type: 'engineer', c: 2, r: 1 },
    { type: 'vanguard', c: 3, r: 0 },
    { type: 'ranger', c: 4, r: 0 },
    { type: 'medic', c: 5, r: 1 },
  ],
};

/** Movement, hit feedback and the enemy's beat between decisions. */
export const ANIM = {
  move: 0.15,
  shake: 0.22,
  shakePixels: 7,
  flash: 0.22,
  floatTime: 0.8,
  floatRise: 48,
  enemyPause: 0.42,
  damageHold: 0.18,
};

export const LOG_LINES = 3;

export const PALETTE = {
  backdrop: '#0b0e14',
  boardEdge: '#0c1017',
  grassA: '#4f7a3a',
  grassB: '#467036',
  grassEdge: '#3b5f2d',
  stoneA: '#6b7280',
  stoneB: '#626977',
  stoneEdge: '#4d535e',
  waterA: '#2f6f9a',
  waterB: '#2a6288',
  waterEdge: '#214c6a',
  waterLine: '#78c4e6',
  coverA: '#8a6a3f',
  coverB: '#7a5a35',
  coverEdge: '#5f4528',
  coverDetail: '#c49a5a',
  player: '#4fc3f7',
  playerDeep: '#227c9e',
  enemy: '#e5534b',
  enemyDeep: '#a8322c',
  text: '#eef1f5',
  muted: '#8b93a3',
  panel: '#252b38',
  panelEdge: '#343d4f',
  panelDeep: '#1b202b',
  gold: '#f2c94c',
  move: '#4fc3f7',
  attack: '#e5534b',
  heal: '#5dd39e',
  select: '#ffd75e',
  hpGood: '#5dd39e',
  hpMid: '#f2c94c',
  hpLow: '#e5534b',
  damageText: '#ffe27a',
  healText: '#7ef2b8',
  shadow: 'rgba(0, 0, 0, 0.30)',
  overlay: 'rgba(7, 10, 16, 0.80)',
  rangeFill: 'rgba(79, 195, 247, 0.18)',
  attackFill: 'rgba(229, 83, 75, 0.26)',
  healFill: 'rgba(93, 211, 158, 0.26)',
  deployFill: 'rgba(242, 201, 76, 0.24)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The title shown on the page, the canvas label and the status lines. */
export const GAME_TITLE = 'Iron Line';
