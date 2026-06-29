# DM LM Pro — Light Manager

A professional-grade, **GM-only** lighting control centre for Foundry VTT. Set scene
mood, light tokens, and place ambient lights anywhere on the map — all from one
floating, draggable panel. Ported to **Foundry v14** (compatible with v13+).

---

## Installation

**Manifest URL (recommended)**
In Foundry → *Add-on Modules → Install Module*, paste:

```
https://github.com/pacts-and-polyhedrals/dm-lm-pro/releases/latest/download/module.json
```

**Manual**
Unzip `dm-lm-pro.zip` so that a `dm-lm-pro/` folder lands inside your Foundry
`Data/modules/` directory, then enable it in your world.

---

## Opening the panel

A **lightbulb** button appears at the bottom of the **Lighting** scene-control
group (only for GMs). Click it to open or close the panel. It can also be toggled
from a macro or the console with `DMLM.toggle()`.

---

## Feature overview

- **Token Power** — `SEL ON/OFF` and `ALL ON/OFF` save and restore each token's
  previous light via a Foundry flag.
- **Token Presets** — Torch, Light, Lantern, Candle, Safe Darkness, plus Remove.
- **Scene Lighting** — 11 mood presets (Daylight → Horror). **Shift-click** a
  preset to fade over the *Fade MS* duration; plain click snaps. A darkness
  **slider** and **knob** + Apply let you dial any exact value. Global light,
  Blackout/Restore, and Reset-to-Day are one click each.
- **Ambient Lights** — 14 presets with **click-to-place** targeting: click a
  preset, then click the map exactly where the light goes. **Shift** snaps to the
  grid; **Esc** or **right-click** cancels. Lightning Flash drops instantly and
  auto-removes. Delete All clears every ambient light.
- **Scene Memory** — 3 slots (A/B/C) capture darkness, global light, and all
  ambient lights with positions. Export downloads a JSON backup.
- **Custom Token Light** — build a light from scratch with rotary knobs, colour,
  and animation; save to 4 custom slots.

---

## What changed in v2.0.0 (v12 → v14 port)

- **Scene-control button** rewritten for the v13/v14 record-based
  `getSceneControlButtons` API (keyed `controls`/`tools`, `onChange` handler).
- **Scene darkness** now writes `environment.darknessLevel` — `Scene#darkness`
  lost its backward-compat shim in v14.
- **Perception refresh** uses the v14 flag set
  (`initializeLighting`/`refreshVision`/`refreshOcclusion`/`refreshSounds`).
- **Ambient placement fixed**: lights now land exactly where you click instead of
  at the last canvas-hover position. Coordinates are derived from the click event
  itself, so zoom and pan are respected.
- **UI**: collapsible sections, a darkness slider, a placement banner, a
  collapse-all header button, button tooltips, and a Moonlight scene preset
  (previously defined but missing its button).

> Note: custom presets and scene memory are stored in the browser's
> `localStorage`, so they are local to that GM's browser (matching the original
> prototype behaviour).

## License

MIT
