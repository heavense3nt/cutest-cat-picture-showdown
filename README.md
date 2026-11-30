# cutest-cat-picture-showdown

[![make.fun · u-mfnakmal-cutest-cat-picture-showdown-f9f5e429](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-picture-showdown-f9f5e429)
[![rank](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429/heavense3nt/cutest-cat-picture-showdown/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-picture-showdown-f9f5e429)
[![reward](https://make.fun/badge/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429/heavense3nt/cutest-cat-picture-showdown/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-picture-showdown-f9f5e429?utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-picture-showdown-f9f5e429)

A fluffy orange tabby kitten wedged into a cardboard box one size too small, caught mid-yawn — big amber eyes on the viewer, paws draped over the rim, striped tail curling out the side, a ball of yarn at its feet. Warm late-afternoon window light across a cosy room: wooden floor, rug, curtains, books, a plant, a framed cat picture.

The picture is drawn entirely by code: `main.ts` renders the scene pixel by pixel with hand-written drawing primitives (ellipses, polygons, curves, gradients, soft shadows, fur texture) and encodes the PNG itself with a minimal hand-written encoder on top of Node's built-in zlib. No external files, no network, no dependencies — and fully deterministic, so every run produces byte-identical output.

## Run it

```sh
node main.ts
```

This writes `entry.png` (1024×1024, PNG) into `$MAKEFUN_OUTPUT_DIR` when it is an absolute path, otherwise into `/output`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nicx&utm_source=github&utm_medium=readme&utm_campaign=u-mfnakmal-cutest-cat-picture-showdown-f9f5e429)</sub>
