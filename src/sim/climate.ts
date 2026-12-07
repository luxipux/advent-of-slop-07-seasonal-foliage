// Climate controls, season presets and the LED spectrum.
import { clamp, mixRgb, type RGB } from './math.ts';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface Controls {
  /** Hours of LED light per day, 0 to 24. */
  photoperiod: number;
  /** Air temperature set point, °C. */
  temp: number;
  /** LED power, 0 to 1 (1 ≈ 700 µmol/m²/s at the canopy). */
  intensity: number;
  /** Share of red among the coloured diodes, 0 = all blue, 1 = all red. */
  redBlue: number;
  /** Share of white (full spectrum) diodes, 0 to 1. */
  white: number;
  /** Nutrient solution set points held by the dosing pumps. */
  ecTarget: number;
  phTarget: number;
  pump: boolean;
  /** Let the climate drift through a compressed year by itself. */
  autoYear: boolean;
  /** Let the greenhouse gremlin cause trouble now and then. */
  incidents: boolean;
}

export type ClimateSettings = Pick<Controls, 'photoperiod' | 'temp' | 'intensity' | 'redBlue' | 'white'>;

export const PRESETS: Record<Season, ClimateSettings & { phase: number }> = {
  spring: { photoperiod: 13, temp: 19, intensity: 0.65, redBlue: 0.45, white: 0.75, phase: 0.05 },
  summer: { photoperiod: 16, temp: 27, intensity: 1, redBlue: 0.6, white: 0.6, phase: 0.27 },
  autumn: { photoperiod: 10.5, temp: 13, intensity: 0.5, redBlue: 0.8, white: 0.45, phase: 0.56 },
  winter: { photoperiod: 8, temp: 8, intensity: 0.25, redBlue: 0.5, white: 0.85, phase: 0.8 },
};

/** Length of the compressed year in days when the year runs by itself. */
export const YEAR_DAYS = 48;
export const LIGHTS_ON_HOUR = 6;

/** Climate for a point of the compressed year: phase 0 is the spring equinox. */
export function autoYearClimate(phase: number): ClimateSettings {
  const s = Math.sin(Math.PI * 2 * phase);
  // Temperature lags the day length by about a month, as outdoors.
  const st = Math.sin(Math.PI * 2 * (phase - 0.09));
  return {
    photoperiod: Math.round((12 + 4.2 * s) * 4) / 4,
    temp: Math.round((17.5 + 9.5 * st) * 2) / 2,
    intensity: clamp(0.6 + 0.4 * s, 0.2, 1),
    redBlue: clamp(0.55 - 0.25 * Math.sin(Math.PI * 2 * (phase - 0.3))),
    white: 0.65,
  };
}

export function isLightOn(hour: number, photoperiod: number): boolean {
  if (photoperiod >= 24) return true;
  if (photoperiod <= 0) return false;
  const since = (hour - LIGHTS_ON_HOUR + 24) % 24;
  return since < photoperiod;
}

/** How "red" and "blue" the light is for the plant, 0 to 1 each. */
export function spectrum(redBlue: number, white: number): { redness: number; blueness: number } {
  return {
    redness: (1 - white) * redBlue + white * 0.45,
    blueness: (1 - white) * (1 - redBlue) + white * 0.25,
  };
}

const BLUE: RGB = [70, 90, 255];
const RED: RGB = [255, 36, 70];
const WHITE: RGB = [255, 246, 228];

/** The colour of the LED glow as seen by a person. */
export function ledColor(redBlue: number, white: number): [number, number, number] {
  return mixRgb(mixRgb(BLUE, RED, redBlue), WHITE, white);
}

/** What season the climate feels like. trend is the recent change in temperature, °C per day. */
export function classifySeason(photoperiod: number, temp: number, trend: number): Season {
  const warmth = (temp - 17) / 8 + (photoperiod - 12) / 4;
  if (warmth > 1.1 && temp >= 22) return 'summer';
  if (warmth < -1.1 || temp < 11) return 'winter';
  if (trend < -0.15) return 'autumn';
  if (trend > 0.15) return 'spring';
  return warmth >= 0 ? 'spring' : 'autumn';
}

export interface Env {
  dtDays: number;
  hour: number;
  lightOn: boolean;
  /** Light at the canopy, 0 to 1. */
  ppfd: number;
  temp: number;
  photoperiod: number;
  redness: number;
  blueness: number;
  /** Fraction of the day the lights are on. */
  dayFraction: number;
  /** Daily light integral relative to a long summer day at full power (≈ 40 mol/m²/day), about 0 to 1.5. */
  dli: number;
}
