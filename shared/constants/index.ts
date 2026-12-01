export const GAME_NAME = 'TURBO TRACKS';

/** Fixed simulation rate shared by client prediction and the authoritative server. */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
/** Server -> client snapshot rate. */
export const SNAPSHOT_RATE = 20;

export const MAX_RACERS = 8;
export const MIN_RACERS = 1;
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const COUNTDOWN_SECONDS = 3.5;
/** After the first racer finishes, the rest get this long before the race is closed. */
export const FINISH_GRACE_SECONDS = 40;
export const RECONNECT_GRACE_MS = 60_000;

// ---------------- physics ----------------
export const GRAVITY = 30;
/** Arcade "magnetic grip" that keeps cars glued to loops and banks. */
export const TRACK_MAGNET = 70;
export const FLOOR_Y = 0;
export const CAR_LENGTH = 4.3;
export const CAR_WIDTH = 2.05;
export const CAR_HALF_WIDTH = CAR_WIDTH / 2;
export const CAR_HEIGHT = 1.3;
export const RAIL_HEIGHT = 1.4;
export const TRACK_THICKNESS = 0.9;
export const DEFAULT_TRACK_WIDTH = 16;

export const BRAKE_DECEL = 60;
export const REVERSE_MAX = 16;
export const COAST_DRAG = 0.06;
export const NITRO_ACCEL = 34;
export const NITRO_SPEED_MULT = 1.22;
export const NITRO_DRAIN = 30; // units per second
export const BOOST_PAD_ACCEL = 60;
export const DRIFT_MIN_SPEED = 22;

export const RESPAWN_DELAY = 1.4;
export const RESPAWN_INVULN = 1.6;
export const MANUAL_RESPAWN_DELAY = 0.6;

export const PICKUP_RESPAWN = 6;
export const BOLT_RESPAWN = 8;
export const OBSTACLE_RESPAWN = 10;

export const SHIELD_TIME = 6;
export const TURBO_TIME = 2.2;
export const MAGNET_TIME = 8;
export const SHOCKWAVE_RADIUS = 34;
export const POWERUP_COOLDOWN = 1.0;
