// The nutrient solution: EC, pH and the balance of the four nutrients the game tracks.
import { clamp, smoothstep } from './math.ts';

export type Nutrient = 'n' | 'k' | 'mg' | 'fe';
export const NUTRIENTS: readonly Nutrient[] = ['n', 'k', 'mg', 'fe'];
export type Nut4 = Record<Nutrient, number>;

export const nut4 = (v: number): Nut4 => ({ n: v, k: v, mg: v, fe: v });

export interface Solution {
  /** Measured electrical conductivity, mS/cm. */
  ec: number;
  ph: number;
  /** Amount of each nutrient relative to a balanced recipe at the same EC (1 = balanced). */
  ratio: Nut4;
}

/**
 * How available each nutrient is at a given pH, 0 to 1. Iron locks out above ~6.5, magnesium and
 * potassium suffer in acid solutions, nitrogen only at the extremes. Shapes follow the usual
 * hydroponic availability chart.
 */
export function phAvailability(n: Nutrient, ph: number): number {
  switch (n) {
    case 'n':
      return 1 - 0.55 * smoothstep(7.0, 8.2, ph) - 0.5 * (1 - smoothstep(4.0, 5.1, ph));
    case 'k':
      return 1 - 0.7 * (1 - smoothstep(4.3, 5.5, ph)) - 0.2 * smoothstep(7.6, 8.4, ph);
    case 'mg':
      return 1 - 0.85 * (1 - smoothstep(4.7, 5.9, ph)) - 0.2 * smoothstep(7.6, 8.4, ph);
    case 'fe':
      return 1 - 0.92 * smoothstep(6.4, 7.3, ph) - 0.15 * (1 - smoothstep(4.0, 4.8, ph));
  }
}

/** How strongly each nutrient suffers from a weak (low EC) solution. Nitrogen is the most demanded. */
const EC_WEIGHT: Nut4 = { n: 1.6, k: 0.8, mg: 0.7, fe: 0.6 };

/** Availability of each nutrient for a crop that likes `ecOpt`, about 0 to 1.2. */
export function availability(sol: Solution, ecOpt: number): Nut4 {
  const ecFactor = clamp(sol.ec / (ecOpt * 0.8), 0, 1.25);
  // Too much potassium competes with magnesium uptake (a well-known antagonism).
  const kAntagonism = 1 - clamp((sol.ratio.k - 1.35) * 0.9, 0, 0.7);
  const out = { n: 0, k: 0, mg: 0, fe: 0 };
  for (const n of NUTRIENTS) {
    out[n] = clamp(sol.ratio[n], 0, 2) * Math.pow(ecFactor, EC_WEIGHT[n]) * phAvailability(n, sol.ph);
  }
  out.mg *= kAntagonism;
  return out;
}

/** Severity of a deficiency from the plant's tissue status, 0 (fine) to 1 (severe). */
export const deficiency = (status: number): number => clamp((0.78 - status) / 0.48);

export const NUTRIENT_INFO: Record<Nutrient, { name: string; product: string; mobile: boolean }> = {
  n: { name: 'Nitrogen', product: 'calcium nitrate', mobile: true },
  k: { name: 'Potassium', product: 'potassium sulfate', mobile: true },
  mg: { name: 'Magnesium', product: 'Epsom salt (MgSO₄)', mobile: true },
  fe: { name: 'Iron', product: 'Fe-DTPA chelate', mobile: false },
};
