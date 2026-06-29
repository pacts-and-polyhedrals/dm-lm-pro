# 💡 DM LM Pro — Light Manager
### A Foundry VTT Module for Dynamic Lighting
**Created by DM Asmo — Pacts & Polyhedrals**

> Free to use. Made with love for the TTRPG community.

[![Patreon](https://img.shields.io/badge/Patreon-Support%20Us-F96854?style=for-the-badge&logo=patreon)](https://www.patreon.com/cw/pactsandpolyhedrals)
[![Book a Game](https://img.shields.io/badge/StartPlaying-Book%20a%20Game-4ADE80?style=for-the-badge)](https://startplaying.games/gm/dmasmo)

---

## What is DM LM Pro?

DM LM Pro (Light Manager) is a **GM-only** lighting control centre for Foundry VTT. It puts scene mood, token lights, and ambient light placement into one floating, draggable panel — so you can change the entire feel of a map mid-session without ever opening the lighting layer or a config sheet.

### ✨ Features

**Scene Mood**
- 🌅 **11 Scene Presets** — Daylight, Dawn, Dusk, Moonlight, Night, Dungeon, Storm, Hellfire, Fey Glow, Arcane, Horror
- 🌗 **Smooth Fades** — Shift-click any preset to fade over a configurable duration instead of snapping
- 🎚 **Darkness Control** — set any exact darkness with a synced slider + rotary knob and Apply
- 🌍 **Global Light Toggle** — flip scene-wide illumination independently
- ⚫ **Blackout / Restore** — drop to total darkness and bring it all back in one click
- ☀ **Reset to Day** — instant return to bright, globally-lit

**Token Lights**
- 🔦 **5 Token Presets** — Torch, Light, Lantern, Candle, Safe Darkness
- 💾 **Save & Restore** — SEL ON/OFF and ALL ON/OFF remember each token's previous light via Foundry flags
- 🎨 **Custom Token Light** — build any light from scratch with rotary knobs (Bright, Dim, Alpha, Luminosity), colour, animation, speed, intensity, and reverse
- 🗂 **4 Custom Slots** — save and recall your own token-light builds

**Ambient Lights**
- 🕯 **14 Ambient Presets** — Candle, Torch, Lantern, Campfire, Bonfire, Moonbeam, Holy, Infernal, Fey, Arcane, Portal, Darkness Zone, Void, and Lightning Flash
- 🎯 **Click-to-Place** — pick a preset, then click the map exactly where the light goes (Shift = snap to grid, Esc / right-click = cancel)
- ⚡ **Auto-Flash** — Lightning drops instantly and removes itself after a beat
- 🧹 **Delete All** — clear every ambient light at once

**Memory & Export**
- 🧠 **3 Scene Memory Slots (A/B/C)** — capture darkness, global light, and all ambient lights with positions
- 📤 **JSON Export** — download a full backup of your presets and memory

---

## Installation

**Method 1 — Manifest URL** (recommended)
```
https://github.com/pacts-and-polyhedrals/dm-lm-pro/releases/latest/download/module.json
```
Paste this into Foundry's "Install Module" dialog.

**Method 2 — Manual**
Download `dm-lm-pro.zip` from the [latest release](https://github.com/pacts-and-polyhedrals/dm-lm-pro/releases/latest) and unzip the `dm-lm-pro/` folder into your Foundry `Data/modules/` directory.

Once enabled, GMs get a **lightbulb** button in the Lighting scene-control group. It can also be toggled from a macro or the console with `DMLM.toggle()`.

---

## Requirements

- Foundry VTT v13–v14 (verified on 14.359)
- Any game system — lighting is system-agnostic

---

## Support & Community

This module is **free** and always will be.
If you enjoy it and want to support continued development:

- ❤ **[Patreon](https://www.patreon.com/cw/pactsandpolyhedrals)** — Support Pacts & Polyhedrals
- 🎮 **[Book a Game](https://startplaying.games/gm/dmasmo)** — Play in one of DM Asmo's campaigns on StartPlaying.games

For bugs and feature requests, open an [issue](https://github.com/pacts-and-polyhedrals/dm-lm-pro/issues).

---

## Credits

Built by **DM Asmo** for the Pacts & Polyhedrals community.
Companion module: **DM DJ Pro** — both panels can be open at once, each with its own toolbar button.

---

*Pacts & Polyhedrals is not affiliated with Wizards of the Coast.*
