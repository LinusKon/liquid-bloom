# Liquid Bloom

[![A black and white drop of paint meets a giant pink hare in Rainbell Wood](public/cover.jpg)](https://linuskon.github.io/liquid-bloom/)

**[Play in your browser](https://linuskon.github.io/liquid-bloom/)** · Free · Desktop and touch · WebGL 2

I kept getting distracted by the paint under the wheels in [Pip & Pigment](https://linuskon.github.io/pip-and-pigment/). I wanted to get off the track and see what would happen if the whole world were made of it.

Guide a stream of paint to a sleeping flower. Jump by a Gravity Flower to float above the valley. Take a cutting back to your garden, share its nectar with an animal and see where the two of you end up. There's no finish line.

**Start** puts you beside a grey Echo Orchid in Blossom Cove. Press **F** or tap **Wake bloom**. Drag from the drop in the stream to the flower. If you walk away, the compass points to a sleeping bloom. **Continue** keeps your saved spot.

## Explore on foot

Every world has all 13 biomes. From Blossom Cove, try the woods to the east, the falls to the west or the floating petals to the south. Open **Explore** and choose a direction. The needle points to the nearest place of that kind; it doesn't move you. **Your places** points back to your gardens and the things you've built.

These links start walks with different world codes:

- [Rainbell Wood](https://linuskon.github.io/liquid-bloom/?seed=76319) — Stand under the giant flowers with the pink hares. Try the leaf button.
- [Crystal Cove](https://linuskon.github.io/liquid-bloom/?seed=94133) — Climb the glass spires and look down through the blue.
- [Honeywood](https://linuskon.github.io/liquid-bloom/?seed=48216) — Start a garden in the clearing. Look up for the star orchid.
- [Tidal Harps](https://linuskon.github.io/liquid-bloom/?seed=73091) — Walk across the strings of the bridge to play it.

The landscape keeps growing as you walk. **Explore → World code** lets you change the layout or resume an earlier walk. Share the URL for the same landscape; your gardens, companions and channels stay in this browser under that code. Earlier saves keep the ground around your landmarks, so the nearest biome may be further away. Clearing site data removes your saves. No account required.

For smooth play, turn on graphics acceleration in your browser. If WebGL runs on the CPU, the game uses smaller textures and renders at a lower resolution. It can still be slow.

## How to play

| | Keyboard and mouse | Touch |
| --- | --- | --- |
| Walk and look | WASD, move the mouse to look, scroll to zoom. Tab frees the cursor. Press Tab again or click Look around to return. | Drag left to walk, right to look, pinch to zoom |
| Sprint, slide, jump | Hold Shift, press Z while running, Space to jump | Push further, then tap Slide or Jump |
| Ride a stream | Stand in the current and press Z. Steer, brake or jump out | Stand in the current and tap Ride |
| Stir the paint | Hold E or hold the pointer still | Hold a finger still |
| Wake a sleeping bloom | Press F by its roots. Further away, F points you towards one. Drag from the drop to the flower | Tap Wake bloom or the flower mark. Drag from the drop to the flower |
| Dig a channel or pond | B to dig. Drag on the ground or click in a stream. Right-drag to look | Tap Dig, drag with one finger. Two fingers to look |
| Undo or redo a channel | Z or Shift + Z while digging | Curved arrows in Dig |
| Step free of an obstacle | U when offered, or Esc → Controls → Stuck? | Tap Step free or open Controls |
| Choose a garden site | G, walk to position it, G to confirm | Grow garden, then Grow here |
| Pick, switch, plant | F, Q, R | Pick, bouquet, Plant |
| Pet, offer nectar, visit a friend | T, Y, C | Pet, Give nectar, Friends |
| Return to a garden | G | Go to garden |
| Listen, mute, pause | L, M, Esc | Leaf, speaker, pause |

A pearl of paint opens a grey bud only briefly. Dig a channel to its roots and you can walk right up the leaves. What the flower can't hold spills on towards the next bud. Undo a channel and the hollow may go grey again. A single scoop in a stream can make a pond. Wait by the water for a tide newt.

- **Dew Tulip:** Climb the staircase of leaves.
- **Prism Bloom:** Follow the three streams. White paint splits into three colours.
- **Gravity Flower:** Jump in the glow for a long, floating leap.
- **Echo Orchid:** Jump in the glow. Press jump again in mid-air.
- **Glider Lily:** Step into the glow. Press Z or Glide to slide from a standstill.
- **Bell Choir:** Walk around the lights or touch them to play eight notes.

Float, double jump and glide last two minutes of play. You can renew them at the flowers or combine them. **Explore** gives directions to nearby flowers, including ones you've already woken.

Your first stream-fed bloom unlocks picking. Wildflowers in a grey patch still need their own stream. Each giant bloom grows one little flower in the colour of the paint you sent it. Take it with **F**, start a garden with **G** and plant it there with **R** for a drop of nectar. Give it to a wild animal and it will follow you. Petting is always free.

Fill eight spots for another drop and the option to start a new garden with **N**. Move flowers as often as you like; each find earns points only once. To change a flower's colour, stir until a pearl rises, carry it over the roots and let go.

Under **Settings**, turn off **Guidance from Bud & Willow** to explore on your own. Set **Voices** to zero to keep just the subtitles. Press K to skip a line. Turn off **Mouse look** if you prefer to drag. You can play the introduction again, reduce camera movement and adjust graphics and sound.

## Inside the paint

- [The fluid field](src/field.ts) moves with the player. [The ground shader](src/glsl/ground.frag.glsl) turns the trails and ripples into moving highlights.
- [The brush](src/studio.ts) records each gesture. [The journal](src/journal.ts) saves the edits rather than a copy of the landscape.
- [The streams](src/rill.ts) follow each channel and seek a way out of pools. Older sculptures, including their drips, remain in saved landscapes.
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

`npm test` builds the site, checks the biomes, streams and starting places without a browser, and plays the build in an installed Google Chrome under the same subpath as GitHub Pages. For Microsoft Edge use `npm test -- --browser=msedge`. Add `--software` after `--` for either browser on a machine without a GPU. This checks compatibility, not frame rate.

On Windows runners without an audio device, `--silentOutput` routes Chromium’s output away from the OS. The check still requires the game’s live Web Audio clock to advance and fails on browser errors. Check audible playback separately on a Windows PC with speakers or headphones.

For Firefox and WebKit, run `npx playwright-core install --no-remove firefox webkit` once, then `npm test -- --browser=firefox` or `npm test -- --browser=webkit`. The checks use keyboard, mouse and simulated touch input. Before Pages can publish, Chrome on Linux and both Chrome and Edge on Windows must pass against the same build.

## Credits and license

Thanks to [Gökay Aydoğan](https://github.com/gokayfem) for [GLSL Studies](https://github.com/gokayfem/glsl-studies) and [Shader Skills](https://github.com/gokayfem/shader-skills), and to [Apekshik Panigrahi](https://github.com/apekshik) for [AnyWater](https://github.com/apekshik/anywater). Their work on marbling, optics and waves informed the way the paint moves and catches light.

The [MIT License](LICENSE) covers the original game code and shaders. It does not cover the recordings, artwork, logo or cover. See [credits and media terms](public/credits.txt) for details. The production build includes the [Three.js](https://threejs.org/) license in `licenses.md`.
