# Seasonal foliage

Day 7 of [Advent of AI Slop](https://advent-of-slop.quesma.com): a small glasshouse where you are the weather. Three
vertical hydroponic towers of chillies and Micro-Tom cherry tomatoes stand on a long reservoir, with an NFT channel of
lettuce and basil in front, LED bars between the towers, and the season you dial in showing through the glass:
blossom, summer sun, falling leaves or snow. You set the day length, the temperature and the colour of the light.
Spring brings pale new leaves, summer dense dark green and ripening pods, autumn yellow, orange and red, and winter
leaf drop and dormant chillies that wake up again in spring. Leaves flutter down, slide off the channel and the
shelves, and a robot vacuum composts them.

**Play it:** https://luxipux.github.io/advent-of-slop-07-seasonal-foliage/

![The greenhouse in autumn](public/preview.png)

## What you can do

- **Climate:** pick a season, let a compressed 48-day year run by itself, or set day length, temperature and the LED
  bars (power, blue to red, white) by hand. Red light stretches stems, blue keeps them compact, cold plus light
  brings out anthocyanin reds. Switch the pump off and the roots in the NFT film dry out within hours.
- **Nutrients:** EC and pH dials. A weak solution starves the old leaves of nitrogen, high pH locks out iron, acid
  solutions block magnesium and potassium, too much EC burns leaf tips, too much potassium blocks magnesium. You
  cannot see the nutrients directly: send a sample to the lab and wait two greenhouse days, or read the leaves.
- **Leaf doctor:** tap a leaf, look at it under white light (the grow lights lie about colours), and say what is
  wrong: nitrogen (old leaves, evenly yellow), magnesium (old leaves, yellow between green veins), iron (newest
  leaves, pale with green veins), potassium (old leaves, brown edges), salt burn, chilling injury, or plain autumn.
  Then fix it, and watch the new leaves come out green. Scorched tissue stays scorched, as it does in real life.
- **Dosing station:** six peristaltic pumps (N, K, Mg, Fe, pH down, pH up) beside the reservoir, fed from stock
  bottles, with tubes into the tank, EC and pH probes in the water and a controller display. Hand doses spin the
  rollers and drip into the tank; the pH pumps pulse by themselves to hold the set point. The rubber duck approves.
- **Harvest:** chillies ripen green to red or yellow, and a Scoville meter shows how hot they came out: warm,
  bright days and a little stress make hotter pods. Lettuce bolts in long hot days. Basil flowers if you never pick it.
- **The greenhouse gremlin** sabotages the nutrient shelf now and then. Fourteen trophies.

Time-lapse runs from one greenhouse hour to three days per second. Keys: space pauses, 1 to 4 set the speed.

## How it is built

- `src/sim/`: the simulation, with no DOM. Seeded random numbers, a fixed step of 5 greenhouse minutes for the
  plants, and a separate fixed real-time step for falling leaves, so frame rate never changes how plants grow.
  Plants are small procedural structures (stem segments, leaves, flowers, fruit): chillies fork in twos with a
  flower in each fork, Micro-Tom ends in a truss, basil has opposite leaves, lettuce is a rosette that can bolt.
- `src/render/`: Canvas 2D drawing of the glasshouse, the towers, the plants and their symptoms, the outdoor view
  and the dosing station.
- `src/ui/`, `src/main.ts`, `src/audio.ts`: the controls, the main loop and synthesised sound.
- `test/sim.test.ts`: headless tests of the simulation (`pnpm test`), for example that high pH shows up as iron
  chlorosis on young leaves and that same seed and inputs give the same greenhouse.

The botany is simplified but follows the usual horticulture rules: mobile versus immobile nutrients, the pH
availability chart for hydroponics, cardinal temperatures per crop, fruit set failing in heat and cold, chillies as
perennials that can be overwintered dormant.

```sh
pnpm install
pnpm dev
pnpm test
pnpm build
```

## Sources

No external data, pictures, fonts or sounds: every drawing is generated in code and every sound is synthesised with
the Web Audio API. Plant numbers are rough textbook values from general hydroponics and horticulture knowledge.

## How it was made

Built by Claude Opus 5.5 (`claude-opus-5-5`) working as an agent in the Claude app, with its file, shell and
headless-browser tools, from one prompt describing the idea. Usage for the build was 93 model requests:
190 uncached input tokens, about 288 thousand cache-write tokens, about 27.5 million cache-read tokens and about
218 thousand output tokens.
