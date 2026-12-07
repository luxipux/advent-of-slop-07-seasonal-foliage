// Static layout of the greenhouse, in centimetres. x to the right, y downwards (like the canvas).
// Three vertical hydroponic towers stand on a long reservoir; a horizontal NFT channel runs in front of
// them for the lettuce and basil. The glazed back wall looks out on the season.

export const WORLD = { w: 300, h: 216, floor: 206 } as const;

/** Top of the brick knee wall under the glazing. */
export const KNEE_WALL_Y = 136;

export interface Tower {
  x: number;
  top: number;
  bottom: number;
  r: number;
}

export const RESERVOIR = { x0: 40, x1: 296, y0: 176, y1: WORLD.floor } as const;

export const TOWERS: readonly Tower[] = [80, 140, 200].map((x) => ({ x, top: 22, bottom: RESERVOIR.y0, r: 6.5 }));

export const CHANNEL = { x0: 42, x1: 246, y: 166, h: 7 } as const;

/** Potting bench on the left, and a little shelf of pots fixed to the glazing bars. */
export const BENCH = { x0: 2, x1: 36, y: 146 } as const;
export const SHELF = { x0: 100, x1: 186, y: 92 } as const;

export interface Slot {
  index: number;
  /** Tower index, or -1 for the NFT channel. */
  tower: number;
  /** Which side of the tower the port faces: -1 left, 1 right, 0 for the channel. */
  side: number;
  x: number;
  y: number;
  /** Plants leave a tower port leaning outwards, then turn up to the light. */
  lean: number;
  /** How tall a plant may get before the grower pinches it. */
  maxHeight: number;
}

const tower = (i: number, side: number, y: number, maxHeight: number): Omit<Slot, 'index'> => {
  const t = TOWERS[i];
  if (t === undefined) throw new Error(`No tower ${i}`);
  return { tower: i, side, x: t.x + side * (t.r + 0.5), y, lean: side * 0.42, maxHeight };
};
const channel = (x: number, maxHeight: number): Omit<Slot, 'index'> => ({ tower: -1, side: 0, x, y: CHANNEL.y, lean: 0, maxHeight });

/** Net pots in slot order (see SLOT_CULTIVARS): chillies and tomatoes on the towers, lettuce and basil in the channel. */
export const SLOTS: readonly Slot[] = [
  tower(0, -1, 70, 60), // Jalapeño
  tower(1, 1, 58, 52), // Scotch bonnet
  tower(1, -1, 104, 58), // Cayenne
  tower(2, -1, 70, 60), // Aji lemon drop
  tower(0, 1, 128, 34), // Micro-Tom
  channel(110, 44), // basil
  channel(170, 44), // basil
  tower(2, 1, 128, 34), // Micro-Tom
  channel(52, 30), // lettuce
  channel(80, 30),
  channel(200, 30),
  channel(230, 30),
].map((s, index) => ({ ...s, index }));

export const CONTRAPTION = { x0: 232, x1: 298, y0: 98, y1: RESERVOIR.y0 } as const;

/** Horizontal surfaces a falling leaf can come to rest on. */
export interface Surface {
  x0: number;
  x1: number;
  y: number;
  floor: boolean;
}

export const SURFACES: readonly Surface[] = [
  { x0: SHELF.x0, x1: SHELF.x1, y: SHELF.y, floor: false },
  { x0: BENCH.x0, x1: BENCH.x1, y: BENCH.y, floor: false },
  { x0: CHANNEL.x0, x1: CHANNEL.x1, y: CHANNEL.y, floor: false },
  { x0: RESERVOIR.x0, x1: RESERVOIR.x1, y: RESERVOIR.y0, floor: false },
  { x0: -40, x1: WORLD.w + 40, y: WORLD.floor, floor: true },
];
