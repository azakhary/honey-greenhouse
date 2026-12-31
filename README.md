# Honey · Greenhouse

An isometric browser game built with Three.js and NixieFX. Guide Honey through six hunts, unlock eight skills and defeat the greenhouse guardians. The game runs entirely in the browser and saves progress locally.

## How we built Honey

[Read the 19 prompts on GitHub](docs/README.md) or [get the interactive guide](docs/Honey.html). The guide shows how we measured the character from drawings, refined the model, checked motion and turned a film effect into four playable skills.

For the interactive version, choose **Download raw file** on GitHub and open `Honey.html` in your browser. The images, comparison sliders and frame data all work offline.

## Run locally

Use Node.js 24, npm and a WebGL 2 browser with hardware acceleration enabled.

```sh
git clone https://github.com/azakhary/honey-greenhouse.git
cd honey-greenhouse
npm ci
npm run dev
```

Open the local URL printed by Vite. The first load downloads the animation and effect data and warms up the renderer. Audio starts on interaction.

Run `npm run build` to create a static site in `dist/` and `npm run preview` to try it locally. Serve the complete directory over HTTP or HTTPS. Relative asset paths also work under a subdirectory.

## Controls

| Input | Action |
| --- | --- |
| Click or tap the ground | Move to the gold marker |
| Hold and drag | Steer around attack warnings |
| Click or tap an enemy | Hit it and cast a random ready skill |
| 1–8 or a skill icon | Cast Sweep, Strike, Burst, Claw, Bell, Bloom, Sunwheel or Storm |
| G | Show or hide the grass |
| C | Advance the meadow color after level one or in practice |
| M / F | Toggle sound / full screen |

The first hunt stays silver. From level two, color waves travel across the meadow every five seconds. Defeating enemies restores some health and grants XP. Each new level fully heals Honey and unlocks another skill.

Add `?practice=1` to the URL to try every skill. Jump straight to a guardian with `?boss=carillon`, `?boss=camellia` or `?boss=vesper`. These modes leave your main save untouched.

## Source map

- [Game loop](src/game.js) connects the camera, input, rendering, sound and encounters.
- [Combat](src/combat/) owns progression, enemy attacks, damage, recovery and saves. [Creatures](src/creatures/) and [beetle](src/beetle/) build and animate enemies.
- [Hero](src/hero.js) loads the packed meshes and clips in [motion](motion/). [Character shaders](src/character/) draw Honey, and [hero motion](src/hero-motion.js) blends movement, attacks and recovery.
- [Skills](src/skills.js) and [Rivet skills](src/rivet/) drive the effects in [public/vfx](public/vfx/) and [public/rivet](public/rivet/). [Grass](src/grass/) handles wind, color waves and contact with the ground.

The runtime assets are included. You can build and play without a separate editor, asset export or backend.

## License

The original game source code and documentation are available under the [MIT License](LICENSE). Bundled models, animations, artwork, effect assets and audio retain their original terms and are outside this MIT grant. See [third-party notices](public/licenses/) for Three.js, NixieFX, One Square Metre, Acorn and QuickJS.
