# AETHER — Hear the unseen

**A living sculpture made of light and sound.** AETHER is an audio-reactive 3D instrument that runs entirely in your browser. Bend a liquid-metal orb with your cursor, choose a mood, and wake a generative score synthesized live with the Web Audio API — no samples, no loops, no downloads.

### [→ Experience AETHER live](https://etherealanime.github.io/aether-3d/)

![AETHER — Hear the unseen](public/og-image.jpg)

## What's inside

- **Real-time 3D sculpture** — a displaced, iridescent liquid-metal orb with chrome orbital rings, orbiting satellites, wireframe fragments, drifting particles and HDR bloom, built with Three.js and custom GLSL shaders.
- **Live generative soundtrack** — every mode has its own scale, tempo, pad, bass and arpeggio. Each note feeds the sculpture's displacement, glow and palette in real time.
- **Three moods**
  | Mood | Key | Tempo | Weather |
  | --- | --- | --- | --- |
  | **Lucid drift** | C Lydian | 72 BPM | Cyan & lime — weightless, crystalline |
  | **Velvet hours** | F♯ Minor | 84 BPM | Magenta & coral — warm, after-dark |
  | **Solar bloom** | D Major | 96 BPM | Gold & orange — bright, expansive |
- **Playable instrument console** — transport, volume, mood switcher, live waveform and analyser readout. Full keyboard and touch support.
- **Editorial, responsive landing page** — hero, scroll-lit manifesto, instrument studio, closing invitation and footer. Typography by Syne, Instrument Serif, Manrope and Geist Mono.
- **Considerate by default** — audio only starts after a gesture, `prefers-reduced-motion` is respected, WebGL failures fall back to a CSS orb, DPR adapts to keep frame rate smooth, and all copy stays readable without JavaScript.

## Controls

| Action | Input |
| --- | --- |
| Play / pause the score | Play button, top-right **Sound** pill, or `Space` |
| Bend the sculpture | Move pointer / drag on the scene |
| Tilt & reset | Drag to spin · double-click (or double-tap) to reset |
| Switch moods | Device buttons, mode cards, or `↑` / `↓` / `←` / `→` while focused |
| Change volume | Console slider (remembered between visits) |
| Move around | Nav links, hero CTAs, or natural scroll |

## Tech

- [Vite 8](https://vite.dev/) · vanilla ES modules
- [Three.js](https://threejs.org/) · custom GLSL · `EffectComposer` + `UnrealBloomPass`
- Web Audio API · oscillators, generated noise, filters, delays and a convolution reverb built from a synthesized impulse
- Plain CSS with custom properties, `@property` palette transitions, container-free fluid layout and reduced-motion support
- Self-hosted variable fonts via Fontsource — zero third-party runtime requests

## Run locally

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # production bundle in dist/
npm run preview  # serve the production build
```

Requires Node 20.19+ (or 22.12+) and a WebGL 2 capable browser. For the full effect, use headphones and turn the volume up.

## Deployment

Pushes to `main` trigger the GitHub Actions workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which builds the site and publishes `dist/` to GitHub Pages. The Vite `base` is relative (`./`), so the build also works from any sub-path or static host.

## Project map

```
index.html                  semantic page + preloader + console markup
src/main.js                 UI wiring, scroll/orb choreography, waveform
src/scene.js                Three.js scene, post-processing, adaptive DPR
src/shaders.js              orb, background, aura and particle GLSL
src/audio.js                Web Audio synth engine
src/modes.js                mood palettes, copy, keyboard + shader config
src/styles/                 base tokens, sections, responsive rules
public/                     favicon, OG image, robots, sitemap
.github/workflows/deploy.yml  GitHub Pages CI
```

---

Made for headphones and a little curiosity. No sign-up. No downloads. Just light and sound.
