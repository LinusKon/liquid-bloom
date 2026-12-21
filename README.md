# Liquid Bloom

[![A black and white drop of paint meets a giant pink hare in Rainbell Wood](public/cover.jpg)](https://linuskon.github.io/liquid-bloom/)

**[Play in your browser](https://linuskon.github.io/liquid-bloom/)** · Free · Desktop and touch · WebGL 2

I kept getting distracted by the paint under the wheels in [Pip & Pigment](https://linuskon.github.io/pip-and-pigment/). I wanted to get off the track and see what would happen if the whole world were made of it.

In Liquid Bloom you can pull the ground up to reach a flower, pour a bridge across a valley, or sit still and listen to the rain. There's no timer and no finish line.

## Pick a place to start

- [Rainbell Wood](https://linuskon.github.io/liquid-bloom/?seed=76319) — Stand under the giant flowers with the pink hares. Try the leaf button.
- [Crystal Cove](https://linuskon.github.io/liquid-bloom/?seed=94133) — Climb the glass spires and look down through the blue.
- [Honeywood](https://linuskon.github.io/liquid-bloom/?seed=48216) — Start a garden in the clearing. Look up for the star orchid.
- [Tidal Harps](https://linuskon.github.io/liquid-bloom/?seed=73091) — Walk across the strings of the bridge to play it.

Open **Worlds** to visit another place or enter a number. The landscape keeps growing as you walk. Share the URL to start someone in the same world. Your gardens, companions and changes to the terrain stay in this browser, separately for each world. Clearing site data removes them. No account required.

For smooth play, turn on graphics acceleration in your browser. If WebGL runs on the CPU, the game uses smaller textures and renders at a lower resolution. It can still be slow.

## How to play

| | Keyboard and mouse | Touch |
| --- | --- | --- |
| Walk and look | WASD, drag to look, scroll to zoom | Drag left to walk, right to look, pinch to zoom |
| Sprint, slide, jump | Hold Shift, press Z while running, Space to jump | Push further, then tap Slide or Jump |
| Stir the paint | Hold E or hold the pointer still | Hold a finger still |
| Shape the world | B, then 1 to pour, 2 to pull or 3 to melt. Drag to sculpt | Tap Shape, choose a tool, drag with one finger |
| Undo or redo a stroke | Z or Shift + Z while shaping | Curved arrows in Shape |
| Choose a garden site | G, walk to position it, G to confirm | Start a garden, then Grow here |
| Pick, switch, plant | F, Q, R | Pick, bouquet, Plant |
| Pet an animal or share nectar | T or Y | Pet or Give nectar |
| Return to a garden | G | Garden |
| Listen, mute, pause | L, M, Esc | Leaf, speaker, pause |

Bring eight flowers home to earn a drop of nectar. Give it to a wild animal and it will follow you. Petting is always free. You can now start another garden with **N** or **New garden**. To change a flower's colour, stir until a pearl rises, carry it over the roots and let go.

**Settings** has a quieter camera, a lighter graphics mode, separate sound levels and a switch for the little conversations.

## Inside the paint

- [The fluid field](src/field.ts) moves with the player. [The ground shader](src/glsl/ground.frag.glsl) turns the trails and ripples into moving highlights.
- [The brush](src/studio.ts) records each gesture. [The journal](src/journal.ts) saves the edits rather than a copy of the landscape.
- [The world](src/world.ts) streams patches of terrain around the player. [The inhabitants](src/wildlife.ts) leave their own marks in the paint.
- [The score](src/score.ts) plays in Web Audio. [The soundscape](src/soundscape.ts) listens for where you are and whether you've stopped to rest.

The landscapes, textures, flowers and animals are drawn in real time with Three.js and GLSL. The game loads no models, images for textures or videos. The short audio recordings ship with the game.

## Run locally

Use Node.js 24 and npm.

```sh
git clone https://github.com/LinusKon/liquid-bloom.git
cd liquid-bloom
npm ci
npm run dev
```

Open the URL printed by Vite. `npm run build` type-checks the game and creates `dist/`. Use `npm run preview` to serve it.

`npm test` builds the site and plays it in an installed Google Chrome under the same subpath as GitHub Pages. For Microsoft Edge use `npm test -- --browser=msedge`. Add `--software` after `--` for either browser on a machine without a GPU. This checks compatibility, not frame rate.

On Windows runners without an audio device, `--silentOutput` routes Chromium’s output away from the OS. The check still requires the game’s live Web Audio clock to advance and fails on browser errors. Check audible playback separately on a Windows PC with speakers or headphones.

For Firefox and WebKit, run `npx playwright-core install --no-remove firefox webkit` once, then `npm test -- --browser=firefox` or `npm test -- --browser=webkit`. The checks use keyboard, mouse and simulated touch input. Before Pages can publish, Chrome on Linux and both Chrome and Edge on Windows must pass against the same build.

## Credits and license

Thanks to [Gökay Aydoğan](https://github.com/gokayfem) for [GLSL Studies](https://github.com/gokayfem/glsl-studies) and [Shader Skills](https://github.com/gokayfem/shader-skills), and to [Apekshik Panigrahi](https://github.com/apekshik) for [AnyWater](https://github.com/apekshik/anywater). Their work on marbling, optics and waves informed the way the paint moves and catches light.

The [MIT License](LICENSE) covers the original game code and shaders. It does not cover the recordings, artwork, logo or cover. See [credits and media terms](public/credits.txt) for details. The production build includes the [Three.js](https://threejs.org/) license in `licenses.md`.
