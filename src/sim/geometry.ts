// Static layout of the greenhouse, in centimetres. x to the right, y downwards (like the canvas).

export const WORLD = { w: 340, h: 232, floor: 222 } as const;

export interface Tier {
  /** Top of the NFT channel, where the net pots sit. */
  y: number;
  /** y of the LED bar that lights this tier. */
  ledY: number;
}

export const CHANNEL = { x0: 80, x1: 244, h: 9 } as const;

export const TIERS: readonly Tier[] = [
  { y: 98, ledY: 13 },
  { y: 152, ledY: 98 + CHANNEL.h + 3 },
  { y: 204, ledY: 152 + CHANNEL.h + 3 },
];

export const SLOT_X: readonly number[] = [100, 141, 182, 223];

export interface Slot {
  index: number;
  tier: number;
  x: number;
  y: number;
  /** How tall a plant may get before the grower pinches it (stays under the LED). */
  maxHeight: number;
}

export const SLOTS: readonly Slot[] = TIERS.flatMap((tier, t) =>
  SLOT_X.map((x, i) => ({ index: t * 4 + i, tier: t, x, y: tier.y, maxHeight: tier.y - tier.ledY - 6 })),
);

export const RESERVOIR = { x0: 262, x1: 326, y0: 180, y1: WORLD.floor } as const;
export const WINDOW = { x0: 8, x1: 64, y0: 26, y1: 140 } as const;
export const CONTRAPTION = { x0: 252, x1: 338, y0: 84, y1: 178 } as const;

/** Horizontal surfaces a falling leaf can come to rest on. */
export interface Surface {
  x0: number;
  x1: number;
  y: number;
  floor: boolean;
}

export const SURFACES: readonly Surface[] = [
  ...TIERS.map((t) => ({ x0: CHANNEL.x0, x1: CHANNEL.x1, y: t.y, floor: false })),
  { x0: RESERVOIR.x0, x1: RESERVOIR.x1, y: RESERVOIR.y0, floor: false },
  { x0: 0, x1: WORLD.w, y: WORLD.floor, floor: true },
];
