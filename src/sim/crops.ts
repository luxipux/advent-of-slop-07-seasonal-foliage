// Crop physiology parameters. Values are rough textbook figures, tuned for a toy that stays plausible.
import type { RGB } from './math.ts';

export type CropKind = 'pepper' | 'tomato' | 'basil' | 'lettuce';

export interface CropSpec {
  kind: CropKind;
  /** Cardinal temperatures, °C: no growth below tMin / above tMax, best at tOpt. */
  tMin: number;
  tOpt: number;
  tMax: number;
  /** Electrical conductivity of the solution the crop likes, and where salt stress starts (mS/cm). */
  ecOpt: number;
  ecMax: number;
  /** Carbon cost of one new node (phytomer). */
  nodeCost: number;
  internode: number;
  leafSize: number;
  maxSegs: number;
  maxLeaves: number;
  /** How strongly short, cool days trigger autumn colours and leaf drop. */
  autumnSens: number;
  /** Below this the leaves get chilling injury. */
  chillTemp: number;
  /** Natural leaf life span in days. */
  leafLife: number;
  perennial: boolean;
}

export const CROPS: Record<CropKind, CropSpec> = {
  pepper: {
    kind: 'pepper', tMin: 12, tOpt: 27, tMax: 36, ecOpt: 2.0, ecMax: 3.3, nodeCost: 0.3,
    internode: 3.6, leafSize: 8.5, maxSegs: 52, maxLeaves: 60, autumnSens: 1, chillTemp: 6, leafLife: 80, perennial: true,
  },
  tomato: {
    kind: 'tomato', tMin: 10, tOpt: 24, tMax: 34, ecOpt: 2.4, ecMax: 3.8, nodeCost: 0.42,
    internode: 3, leafSize: 9.5, maxSegs: 20, maxLeaves: 22, autumnSens: 0.8, chillTemp: 8, leafLife: 55, perennial: false,
  },
  basil: {
    kind: 'basil', tMin: 12, tOpt: 26, tMax: 35, ecOpt: 1.4, ecMax: 2.7, nodeCost: 0.3,
    internode: 3.2, leafSize: 5.2, maxSegs: 24, maxLeaves: 44, autumnSens: 0.5, chillTemp: 10, leafLife: 50, perennial: false,
  },
  lettuce: {
    kind: 'lettuce', tMin: 4, tOpt: 18, tMax: 28, ecOpt: 1.1, ecMax: 2.5, nodeCost: 0.26,
    internode: 2, leafSize: 11, maxSegs: 9, maxLeaves: 20, autumnSens: 0.15, chillTemp: -5, leafLife: 45, perennial: false,
  },
};

export type FruitShape = 'bullet' | 'long' | 'lantern' | 'cherry' | 'none';

export interface Cultivar {
  id: string;
  crop: CropKind;
  name: string;
  /** Colour of the ripe fruit and the colour it passes through on the way. */
  fruitColor: RGB;
  midColor: RGB;
  shape: FruitShape;
  /** Fruit length in cm when grown. */
  fruitLen: number;
  /** Typical heat in Scoville heat units. */
  shu: number;
  /** Anthocyanin the leaves carry anyway (red lettuce). */
  leafAnth: number;
}

export const CULTIVARS: Record<string, Cultivar> = {
  jalapeno: { id: 'jalapeno', crop: 'pepper', name: 'Jalapeño', fruitColor: [196, 30, 32], midColor: [70, 60, 30], shape: 'bullet', fruitLen: 6, shu: 5000, leafAnth: 0 },
  cayenne: { id: 'cayenne', crop: 'pepper', name: 'Cayenne', fruitColor: [214, 28, 24], midColor: [150, 90, 20], shape: 'long', fruitLen: 9, shu: 40000, leafAnth: 0 },
  lemondrop: { id: 'lemondrop', crop: 'pepper', name: 'Aji Lemon Drop', fruitColor: [246, 214, 40], midColor: [180, 190, 60], shape: 'long', fruitLen: 6, shu: 30000, leafAnth: 0 },
  bonnet: { id: 'bonnet', crop: 'pepper', name: 'Scotch Bonnet Yellow', fruitColor: [250, 196, 28], midColor: [190, 170, 50], shape: 'lantern', fruitLen: 4, shu: 200000, leafAnth: 0 },
  microtom: { id: 'microtom', crop: 'tomato', name: 'Micro-Tom cherry tomato', fruitColor: [222, 40, 30], midColor: [240, 140, 50], shape: 'cherry', fruitLen: 2.4, shu: 0, leafAnth: 0 },
  genovese: { id: 'genovese', crop: 'basil', name: 'Genovese basil', fruitColor: [250, 250, 250], midColor: [250, 250, 250], shape: 'none', fruitLen: 0, shu: 0, leafAnth: 0 },
  butterhead: { id: 'butterhead', crop: 'lettuce', name: 'Butterhead lettuce', fruitColor: [240, 220, 60], midColor: [240, 220, 60], shape: 'none', fruitLen: 0, shu: 0, leafAnth: 0 },
  lollo: { id: 'lollo', crop: 'lettuce', name: 'Lollo Rosso lettuce', fruitColor: [240, 220, 60], midColor: [240, 220, 60], shape: 'none', fruitLen: 0, shu: 0, leafAnth: 0.55 },
};

/** Which cultivar goes in each of the 12 net pots: top, middle and bottom channel, left to right. */
export const SLOT_CULTIVARS: readonly string[] = [
  'jalapeno', 'bonnet', 'cayenne', 'lemondrop',
  'microtom', 'genovese', 'genovese', 'microtom',
  'butterhead', 'lollo', 'butterhead', 'lollo',
];
