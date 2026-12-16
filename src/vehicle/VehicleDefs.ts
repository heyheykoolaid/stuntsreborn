/** Data-driven vehicle definitions. Adding a car = adding an entry here. */
export type DriveType = 'RWD' | 'FWD' | 'AWD';
export type BodyStyle = 'coupe' | 'muscle' | 'super' | 'hatch' | 'proto' | 'sedan' | 'future';

export interface VehicleDef {
  id: string;
  name: string;
  category: string;
  blurb: string;
  style: BodyStyle;
  mass: number;          // kg
  power: number;         // W
  accel: number;         // m/s² launch-traction cap
  topSpeed: number;      // m/s
  grip: number;          // tyre friction coefficient
  rearGrip: number;      // multiplier on rear lateral grip (<1 = loose)
  brake: number;         // total brake force N
  maxSteer: number;      // rad
  steerFalloff: number;  // steering reduction per m/s
  drive: DriveType;
  wheelbase: number;
  track: number;
  wheelRadius: number;
  length: number;
  width: number;
  height: number;
  suspRest: number;
  suspFreq: number;      // Hz
  suspDamp: number;      // damping ratio
  airControl: number;    // rad/s²
  airStability: number;  // passive self-levelling when airborne
  gears: number;
  redline: number;
  engineTone: number;    // base pitch multiplier for audio
  defaultPaint: string;
  unlock?: { text: string; needs: { track: string; medal: 'bronze' | 'silver' | 'gold' } };
}

export const VEHICLES: VehicleDef[] = [
  {
    id: 'vela', name: 'Vela GT', category: 'Sports Coupe', style: 'coupe',
    blurb: 'Light, balanced and eager to turn. The perfect first stunt car.',
    mass: 1250, power: 250e3, accel: 9.5, topSpeed: 69, grip: 1.3, rearGrip: 1.0, brake: 15000,
    maxSteer: 0.6, steerFalloff: 0.045, drive: 'RWD', wheelbase: 2.55, track: 1.6, wheelRadius: 0.34,
    length: 4.3, width: 1.85, height: 1.25, suspRest: 0.42, suspFreq: 1.9, suspDamp: 0.38,
    airControl: 3.2, airStability: 0.6, gears: 6, redline: 7800, engineTone: 1.0, defaultPaint: '#e8452c',
  },
  {
    id: 'bruiser', name: 'Bruiser 68', category: 'American Muscle', style: 'muscle',
    blurb: 'Huge torque, lazy steering, and a tail that loves to slide.',
    mass: 1600, power: 310e3, accel: 9.0, topSpeed: 70, grip: 1.15, rearGrip: 0.88, brake: 16000,
    maxSteer: 0.52, steerFalloff: 0.05, drive: 'RWD', wheelbase: 2.85, track: 1.62, wheelRadius: 0.36,
    length: 4.9, width: 1.95, height: 1.3, suspRest: 0.46, suspFreq: 1.6, suspDamp: 0.32,
    airControl: 2.4, airStability: 0.5, gears: 4, redline: 6200, engineTone: 0.72, defaultPaint: '#1f4fb4',
  },
  {
    id: 'kestrel', name: 'Kestrel R', category: 'Rally Hatchback', style: 'hatch',
    blurb: 'All-wheel drive and soft springs. Lands anything, grips anywhere.',
    mass: 1150, power: 210e3, accel: 10.5, topSpeed: 61, grip: 1.38, rearGrip: 0.97, brake: 14000,
    maxSteer: 0.64, steerFalloff: 0.045, drive: 'AWD', wheelbase: 2.45, track: 1.55, wheelRadius: 0.34,
    length: 4.0, width: 1.8, height: 1.4, suspRest: 0.5, suspFreq: 1.6, suspDamp: 0.42,
    airControl: 3.6, airStability: 1.0, gears: 6, redline: 7500, engineTone: 1.15, defaultPaint: '#f2f2f2',
    unlock: { text: 'Earn bronze on "Stunt Park"', needs: { track: 'c2', medal: 'bronze' } },
  },
  {
    id: 'regent', name: 'Regent V8', category: 'Performance Sedan', style: 'sedan',
    blurb: 'Heavy and planted. Unbothered by bumps, reluctant to fly.',
    mass: 1850, power: 330e3, accel: 9.0, topSpeed: 71, grip: 1.25, rearGrip: 1.0, brake: 19000,
    maxSteer: 0.55, steerFalloff: 0.05, drive: 'AWD', wheelbase: 2.95, track: 1.65, wheelRadius: 0.36,
    length: 5.0, width: 1.95, height: 1.42, suspRest: 0.44, suspFreq: 1.8, suspDamp: 0.45,
    airControl: 2.2, airStability: 0.8, gears: 8, redline: 6800, engineTone: 0.85, defaultPaint: '#2b2f36',
    unlock: { text: 'Earn bronze on "Canyon Leap"', needs: { track: 'c3', medal: 'bronze' } },
  },
  {
    id: 'strada', name: 'Strada V12', category: 'Supercar', style: 'super',
    blurb: 'Brutal top speed. Needs a delicate right foot.',
    mass: 1450, power: 440e3, accel: 10.5, topSpeed: 86, grip: 1.42, rearGrip: 0.95, brake: 20000,
    maxSteer: 0.56, steerFalloff: 0.05, drive: 'RWD', wheelbase: 2.7, track: 1.68, wheelRadius: 0.35,
    length: 4.6, width: 2.0, height: 1.15, suspRest: 0.36, suspFreq: 2.2, suspDamp: 0.42,
    airControl: 2.8, airStability: 0.7, gears: 7, redline: 8800, engineTone: 1.25, defaultPaint: '#ffc21a',
    unlock: { text: 'Earn silver on "Alpine Spiral"', needs: { track: 'c4', medal: 'silver' } },
  },
  {
    id: 'apex', name: 'Apex P1', category: 'Prototype Racer', style: 'proto',
    blurb: 'Featherweight open-cockpit prototype. Twitchy and ferociously quick.',
    mass: 980, power: 360e3, accel: 12, topSpeed: 82, grip: 1.55, rearGrip: 0.98, brake: 16000,
    maxSteer: 0.55, steerFalloff: 0.04, drive: 'RWD', wheelbase: 2.65, track: 1.7, wheelRadius: 0.33,
    length: 4.5, width: 1.95, height: 1.0, suspRest: 0.32, suspFreq: 2.5, suspDamp: 0.45,
    airControl: 3.0, airStability: 0.5, gears: 6, redline: 9500, engineTone: 1.4, defaultPaint: '#18b37a',
    unlock: { text: 'Earn gold on "Stunt Park"', needs: { track: 'c2', medal: 'gold' } },
  },
  {
    id: 'wraith', name: 'Wraith X', category: 'Experimental Stunt Vehicle', style: 'future',
    blurb: 'Gyro-stabilised test rig. Best air control in the garage.',
    mass: 1050, power: 320e3, accel: 11, topSpeed: 78, grip: 1.45, rearGrip: 1.0, brake: 17000,
    maxSteer: 0.6, steerFalloff: 0.042, drive: 'AWD', wheelbase: 2.6, track: 1.75, wheelRadius: 0.36,
    length: 4.4, width: 2.0, height: 1.1, suspRest: 0.46, suspFreq: 1.9, suspDamp: 0.45,
    airControl: 5.0, airStability: 1.6, gears: 1, redline: 12000, engineTone: 1.6, defaultPaint: '#9b5cff',
    unlock: { text: 'Finish "Neon Gauntlet"', needs: { track: 'c5', medal: 'bronze' } },
  },
];

export const VEHICLE_MAP = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));

/** 0..10 display stats */
export function vehicleStats(v: VehicleDef) {
  const n = (x: number, a: number, b: number) => Math.max(1, Math.min(10, 1 + ((x - a) / (b - a)) * 9));
  return {
    Acceleration: n(v.power / v.mass, 140, 370),
    'Top Speed': n(v.topSpeed, 58, 88),
    Handling: n(v.grip * v.rearGrip * (v.maxSteer / 0.6) - v.mass / 8000, 0.8, 1.45),
    Braking: n(v.brake / v.mass, 9, 17),
    Weight: n(v.mass, 900, 1900),
    'Air Control': n(v.airControl + v.airStability, 2.6, 6.6),
  };
}

export const PAINTS = ['#e8452c', '#ffc21a', '#18b37a', '#1f4fb4', '#9b5cff', '#f2f2f2', '#2b2f36', '#ff6fb5', '#21c4e8', '#ff8c1a'];
export const WHEEL_STYLES = [
  { id: 'spoke', name: 'Five Spoke', color: '#c9ccd2' },
  { id: 'dish', name: 'Racing Dish', color: '#e8e8e8' },
  { id: 'black', name: 'Blackline', color: '#26282c' },
  { id: 'gold', name: 'Gold Mesh', color: '#c9a03a' },
];
