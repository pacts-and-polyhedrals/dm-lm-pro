// ═══════════════════════════════════════════════════════════════════════════════
// DM LM PRO — LIGHT MANAGER
// GM-only lighting control centre for Foundry VTT.
// Ported to Foundry v14 (compatible v13+). Full of token lights, scene moods,
// click-to-place ambient lights, scene memory and custom presets.
// ═══════════════════════════════════════════════════════════════════════════════

const LM_APP_ID       = "dm-lm-pro-app";
const LM_FLAG_SCOPE   = "dm-lm-pro";
const LM_FLAG_KEY     = "savedLight";
const LM_PRESETS_KEY  = "dm-lm-pro-custom-presets";
const LM_MEMORY_KEY   = "dm-lm-pro-light-memory";
const LM_BLACKOUT_KEY = "dm-lm-pro-blackout-backup";
const LM_VERSION      = "2.0.0";

// ─── Draggable helper (standalone) ──────────────────────────────────────────────
function lmMakeDraggable(el, handle) {
  let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
  handle.style.cursor = "move";
  handle.addEventListener("mousedown", e => {
    if (e.target.closest("button, input, select, .lm-collapse")) return;
    dragging = true;
    const r = el.getBoundingClientRect();
    sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
    el.style.right = "auto";
    e.preventDefault();
  });
  document.addEventListener("mousemove", e => {
    if (!dragging) return;
    el.style.left = `${sl + e.clientX - sx}px`;
    el.style.top  = `${st + e.clientY - sy}px`;
  });
  document.addEventListener("mouseup", () => { dragging = false; });
}

// ─── Animation config (resolved defensively at import) ──────────────────────────
const LM_ANIMS = (globalThis.CONFIG?.Canvas?.lightAnimations) ?? {};

function lmAnimKey(...keys) {
  for (const k of keys) if (k && LM_ANIMS[k]) return k;
  return "";
}
function lmAnimOptions(def = "") {
  const opts = Object.entries(LM_ANIMS).map(([k, d]) => {
    const label = game.i18n.localize(d.label ?? k);
    return `<option value="${k}"${k === def ? " selected" : ""}>${label}</option>`;
  }).join("");
  return `<option value=""${def === "" ? " selected" : ""}>None</option>${opts}`;
}

const LM_TORCH  = lmAnimKey("torch",  "flame", "pulse");
const LM_PULSE  = lmAnimKey("pulse");
const LM_FOG    = lmAnimKey("fog",    LM_PULSE);
const LM_CHROMA = lmAnimKey("chroma", LM_PULSE);
const LM_SWIRL  = lmAnimKey("swirl",  "vortex", "rainbowswirl", LM_PULSE);

// ─── Foundry helpers ─────────────────────────────────────────────────────────────
function lmActiveScene()  { return canvas.scene || game.scenes.active; }
function lmSceneObj(sc)    { try { sc = sc || lmActiveScene(); return sc?.toObject ? sc.toObject() : {}; } catch { return {}; } }
function lmClone(o)        { return foundry.utils.deepClone(o?.toObject ? o.toObject() : o); }
function lmClamp(v,lo,hi)  { return Math.min(Math.max(Number(v), lo), hi); }
function lmHasLight(l)     { return Number(l?.bright ?? 0) > 0 || Number(l?.dim ?? 0) > 0; }
function lmSelectedTokens(){ return canvas.tokens?.controlled ?? []; }

function lmRefresh() {
  try {
    canvas.perception.update({
      initializeLighting: true, initializeVision: true,
      refreshLighting: true,    refreshVision: true,
      refreshOcclusion: true,   refreshSounds: true
    });
  } catch (e) { console.warn("DM LM Pro | perception refresh failed", e); }
}

function lmNoLight() {
  return { bright:0, dim:0, color:null, alpha:0.5, angle:360, luminosity:0, negative:false,
           darkness:{min:0,max:1}, animation:{type:"",speed:0,intensity:1,reverse:false} };
}

// ─── Scene darkness (v14: environment.darknessLevel) ─────────────────────────────
function lmGetDarkness(sc) {
  sc = sc || lmActiveScene();
  const o = lmSceneObj(sc);
  const v = foundry.utils.getProperty(o, "environment.darknessLevel");
  if (typeof v === "number") return v;
  return Number(sc?.environment?.darknessLevel ?? sc?.darkness ?? 0) || 0;
}
function lmAddDarkness(upd, v) {
  upd["environment.darknessLevel"] = lmClamp(v, 0, 1);
  return upd;
}

// ─── Global light ────────────────────────────────────────────────────────────────
function lmGetGlobalLight(sc) {
  const o = lmSceneObj(sc);
  return Boolean(
    foundry.utils.getProperty(o, "environment.globalLight.enabled") ??
    o.globalLight ?? o.globalIllumination ?? false
  );
}
function lmAddGlobalLight(upd, val) {
  const o = lmSceneObj();
  let set = false;
  if (foundry.utils.hasProperty(o, "environment.globalLight.enabled")) {
    upd["environment.globalLight.enabled"] = val; set = true;
  }
  if ("globalLight" in o)        { upd.globalLight = val; set = true; }
  if ("globalIllumination" in o) { upd.globalIllumination = val; set = true; }
  if (!set) upd["environment.globalLight.enabled"] = val;  // v14 fallback
  return upd;
}
function lmAddGlobalColor(upd, color) {
  const o = lmSceneObj();
  if (foundry.utils.hasProperty(o, "environment.globalLight.color"))
    upd["environment.globalLight.color"] = color;
  if (foundry.utils.hasProperty(o, "environment.darknessLock"))
    upd["environment.darknessLock"] = false;
  return upd;
}

// ─── Position helpers ────────────────────────────────────────────────────────────
function lmSceneCenter() {
  const sc = lmActiveScene();
  return { x: Number(sc?.width  ?? canvas.dimensions?.width  ?? 0) / 2,
           y: Number(sc?.height ?? canvas.dimensions?.height ?? 0) / 2 };
}

// Convert a native pointer event into scene/world coordinates. This reads the
// event's own client coordinates (NOT the stale cached canvas pointer), so the
// light lands exactly where the GM clicks regardless of zoom or pan.
function lmWorldFromEvent(ev) {
  try {
    const view = canvas.app?.view ?? canvas.app?.renderer?.view;
    const rect = view.getBoundingClientRect();
    const sw = canvas.app.renderer.screen.width  / rect.width;
    const sh = canvas.app.renderer.screen.height / rect.height;
    const sx = (ev.clientX - rect.left) * sw;
    const sy = (ev.clientY - rect.top)  * sh;
    const p  = canvas.stage.worldTransform.applyInverse(new PIXI.Point(sx, sy));
    return { x: p.x, y: p.y };
  } catch { return lmSceneCenter(); }
}

// ─── Token fixed presets ──────────────────────────────────────────────────────────
const LM_TOKEN_PRESETS = {
  torch:       { name:"Torch",   bright:15, dim:30, color:"#9a4a00", alpha:0.24, angle:360, luminosity:0.22, negative:false, darkness:{min:0,max:1}, animation:{type:LM_TORCH, speed:3,intensity:3,reverse:false} },
  lightSpell:  { name:"Light",   bright:15, dim:30, color:"#5f6f9f", alpha:0.20, angle:360, luminosity:0.18, negative:false, darkness:{min:0,max:1}, animation:{type:LM_PULSE, speed:2,intensity:2,reverse:false} },
  lantern:     { name:"Lantern", bright:20, dim:40, color:"#b8872f", alpha:0.26, angle:360, luminosity:0.24, negative:false, darkness:{min:0,max:1}, animation:{type:LM_TORCH, speed:1,intensity:2,reverse:false} },
  candle:      { name:"Candle",  bright:8,  dim:16, color:"#9c6b24", alpha:0.22, angle:360, luminosity:0.16, negative:false, darkness:{min:0,max:1}, animation:{type:LM_TORCH, speed:4,intensity:2,reverse:false} },
  safeDarkness:{ name:"Dark",    bright:0,  dim:20, color:"#000000", alpha:0.45, angle:360, luminosity:0,    negative:false, darkness:{min:0,max:1}, animation:{type:LM_FOG,   speed:1,intensity:1,reverse:false} }
};

// ─── Scene presets ────────────────────────────────────────────────────────────────
const LM_SCENE_PRESETS = {
  daylight:  { name:"Daylight",  darkness:0,    globalLight:true,  color:"#fff2c2" },
  dawn:      { name:"Dawn",      darkness:0.2,  globalLight:true,  color:"#ffbf7a" },
  dusk:      { name:"Dusk",      darkness:0.45, globalLight:true,  color:"#d08cff" },
  moonlight: { name:"Moonlight", darkness:0.72, globalLight:false, color:"#7f9cff" },
  night:     { name:"Night",     darkness:0.85, globalLight:false, color:"#304060" },
  dungeon:   { name:"Dungeon",   darkness:0.82, globalLight:false, color:"#a06a2a" },
  storm:     { name:"Storm",     darkness:0.68, globalLight:false, color:"#6f82a8" },
  hellfire:  { name:"Hellfire",  darkness:0.65, globalLight:false, color:"#ff3a12" },
  feyglow:   { name:"Fey Glow",  darkness:0.35, globalLight:true,  color:"#aaffdd" },
  arcane:    { name:"Arcane",    darkness:0.55, globalLight:false, color:"#9a55ff" },
  horror:    { name:"Horror",    darkness:0.92, globalLight:false, color:"#301010" }
};

// ─── Ambient light presets ────────────────────────────────────────────────────────
const LM_AMBIENT_PRESETS = {
  candle:       { name:"Candle",    bright:5,  dim:12,  color:"#ffcc7a", alpha:0.55, luminosity:0.25, animation:{type:LM_TORCH, speed:1,intensity:1,reverse:false}, walls:true,  negative:false },
  torch:        { name:"Torch",     bright:20, dim:40,  color:"#ff9a2e", alpha:0.65, luminosity:0.35, animation:{type:LM_TORCH, speed:3,intensity:4,reverse:false}, walls:true,  negative:false },
  lantern:      { name:"Lantern",   bright:25, dim:50,  color:"#ffc76a", alpha:0.55, luminosity:0.30, animation:{type:LM_TORCH, speed:1,intensity:2,reverse:false}, walls:true,  negative:false },
  campfire:     { name:"Campfire",  bright:35, dim:70,  color:"#ff7a1a", alpha:0.75, luminosity:0.45, animation:{type:LM_TORCH, speed:4,intensity:5,reverse:false}, walls:true,  negative:false },
  bonfire:      { name:"Bonfire",   bright:55, dim:110, color:"#ff5e1a", alpha:0.85, luminosity:0.55, animation:{type:LM_TORCH, speed:5,intensity:6,reverse:false}, walls:true,  negative:false },
  moonbeam:     { name:"Moonbeam",  bright:30, dim:80,  color:"#9db8ff", alpha:0.55, luminosity:0.25, animation:{type:LM_PULSE, speed:1,intensity:2,reverse:false}, walls:false, negative:false },
  holy:         { name:"Holy",      bright:45, dim:90,  color:"#fff2a8", alpha:0.72, luminosity:0.55, animation:{type:LM_PULSE, speed:2,intensity:3,reverse:false}, walls:false, negative:false },
  infernal:     { name:"Infernal",  bright:35, dim:80,  color:"#ff2a00", alpha:0.78, luminosity:0.45, animation:{type:LM_TORCH, speed:4,intensity:6,reverse:false}, walls:false, negative:false },
  fey:          { name:"Fey",       bright:35, dim:85,  color:"#7effd6", alpha:0.62, luminosity:0.40, animation:{type:LM_CHROMA,speed:2,intensity:3,reverse:false}, walls:false, negative:false },
  arcane:       { name:"Arcane",    bright:40, dim:85,  color:"#9a55ff", alpha:0.72, luminosity:0.40, animation:{type:LM_CHROMA,speed:3,intensity:4,reverse:false}, walls:false, negative:false },
  portal:       { name:"Portal",    bright:45, dim:100, color:"#8f4cff", alpha:0.75, luminosity:0.50, animation:{type:LM_SWIRL, speed:4,intensity:5,reverse:false}, walls:false, negative:false },
  safeDarkness: { name:"Darkness",  bright:0,  dim:40,  color:"#000000", alpha:0.75, luminosity:-0.35,animation:{type:LM_FOG,   speed:1,intensity:2,reverse:false}, walls:false, negative:true  },
  void:         { name:"Void",      bright:0,  dim:80,  color:"#000000", alpha:0.90, luminosity:-0.55,animation:{type:LM_FOG,   speed:2,intensity:5,reverse:false}, walls:false, negative:true  },
  lightning:    { name:"Lightning", bright:80, dim:160, color:"#dbe8ff", alpha:0.95, luminosity:0.80, animation:{type:LM_PULSE, speed:8,intensity:8,reverse:false}, walls:false, negative:false, temporary:true, duration:650 }
};

// ─── Custom preset storage ──────────────────────────────────────────────────────
function lmLoadCustomPresets() {
  try { const r = localStorage.getItem(LM_PRESETS_KEY); return r ? JSON.parse(r) : [null,null,null,null]; }
  catch { return [null,null,null,null]; }
}
function lmSaveCustomPresets(p) { localStorage.setItem(LM_PRESETS_KEY, JSON.stringify(p)); }
let lmCustomPresets = lmLoadCustomPresets();

// ─── Panel read / write helpers ───────────────────────────────────────────────────
function lmPanelLight() {
  const g = id => document.getElementById(id);
  return {
    name:"Custom", bright:Number(g("lm-bright").value)||0, dim:Number(g("lm-dim").value)||0,
    color:g("lm-color").value||"#000000", alpha:Number(g("lm-alpha").value)||0.1,
    angle:360, luminosity:Number(g("lm-luminosity").value)||0, negative:false,
    darkness:{min:0,max:1},
    animation:{ type:g("lm-animation").value||"", speed:Number(g("lm-speed").value)||0,
                intensity:Number(g("lm-intensity").value)||1, reverse:g("lm-reverse").checked }
  };
}
function lmLoadPanel(light) {
  const s = (id,v) => { const el=document.getElementById(id); if(el) el.value=v; };
  const c = (id,v) => { const el=document.getElementById(id); if(el) el.checked=!!v; };
  s("lm-bright",     light.bright     ?? 0);
  s("lm-dim",        light.dim        ?? 0);
  s("lm-color",      light.color      ?? "#000000");
  s("lm-alpha",      light.alpha      ?? 0.1);
  s("lm-luminosity", light.luminosity ?? 0);
  s("lm-animation",  light.animation?.type ?? "");
  s("lm-speed",      light.animation?.speed ?? 0);
  s("lm-intensity",  light.animation?.intensity ?? 1);
  c("lm-reverse",    light.animation?.reverse ?? false);
  lmUpdateKnobs();
}
function lmUpdateKnobs() {
  document.querySelectorAll(`#${LM_APP_ID} .lm-knob-wrap`).forEach(wrap => {
    const inp = wrap.querySelector(".lm-knob-input");
    if (!inp) return;
    const min=Number(inp.min||0), max=Number(inp.max||100), val=Number(inp.value||0);
    const deg = -135 + (max===min ? 0 : (val-min)/(max-min)) * 270;
    wrap.style.setProperty("--lm-rot", `${deg}deg`);
  });
}
function lmRefreshCustomLabels() {
  for (let i=0;i<4;i++) {
    const b=document.getElementById(`lm-custom-load-${i}`);
    if (b) b.innerHTML = lmCustomPresets[i] ? `C${i+1}<span>LOAD</span>` : `C${i+1}<span>EMPTY</span>`;
  }
}
function lmRefreshMemoryLabels() {
  const mem = lmLoadMemory();
  for (const s of ["A","B","C"]) {
    const b=document.getElementById(`lm-mem-load-${s.toLowerCase()}`);
    if (b) b.innerHTML = mem[s] ? `LOAD<span>${s} SAVED</span>` : `LOAD<span>${s} EMPTY</span>`;
  }
}

// ─── Token light apply helpers ──────────────────────────────────────────────────
function lmBuildTokenUpdate(id, light, save=true) {
  const u = {
    _id: id,
    "light.negative":     Boolean(light.negative??false),
    "light.darkness.min": Number(light.darkness?.min??0),
    "light.darkness.max": Number(light.darkness?.max??1),
    "light.bright":       Number(light.bright??0),
    "light.dim":          Number(light.dim??0),
    "light.color":        light.color??null,
    "light.alpha":        lmClamp(light.alpha??0.5,0,1),
    "light.angle":        lmClamp(light.angle??360,0,360),
    "light.luminosity":   lmClamp(light.luminosity??0,-1,1),
    "light.animation.type":      light.animation?.type||"",
    "light.animation.speed":     lmClamp(light.animation?.speed??0,0,10),
    "light.animation.intensity": lmClamp(light.animation?.intensity??1,1,10),
    "light.animation.reverse":   Boolean(light.animation?.reverse??false)
  };
  if (save) u[`flags.${LM_FLAG_SCOPE}.${LM_FLAG_KEY}`] = lmClone(light);
  return u;
}
async function lmApply(tokens, light, label) {
  if (!tokens.length) { ui.notifications.warn("Select one or more tokens first."); return; }
  await canvas.scene.updateEmbeddedDocuments("Token", tokens.map(t => lmBuildTokenUpdate(t.document.id, light, true)));
  lmRefresh();
  ui.notifications.info(`${label} applied to ${tokens.length} token(s).`);
}
async function lmOff(tokens, label) {
  if (!tokens.length) { ui.notifications.warn("No tokens found."); return; }
  const updates = [];
  for (const t of tokens) {
    const cur = lmClone(t.document.light);
    const u = lmBuildTokenUpdate(t.document.id, lmNoLight(), false);
    if (lmHasLight(cur)) u[`flags.${LM_FLAG_SCOPE}.${LM_FLAG_KEY}`] = cur;
    updates.push(u);
  }
  await canvas.scene.updateEmbeddedDocuments("Token", updates);
  lmRefresh();
  ui.notifications.info(`${label}: lights off.`);
}
async function lmOn(tokens, label) {
  if (!tokens.length) { ui.notifications.warn("No tokens found."); return; }
  const updates = [];
  for (const t of tokens) {
    const saved = t.document.getFlag(LM_FLAG_SCOPE, LM_FLAG_KEY);
    if (saved && lmHasLight(saved)) updates.push(lmBuildTokenUpdate(t.document.id, saved, true));
  }
  if (!updates.length) { ui.notifications.warn("No saved lights found."); return; }
  await canvas.scene.updateEmbeddedDocuments("Token", updates);
  lmRefresh();
  ui.notifications.info(`${label}: restored ${updates.length} light(s).`);
}

// ─── Scene light helpers ──────────────────────────────────────────────────────────
function lmSceneUpdate(preset) {
  const u = {};
  if (typeof preset.darkness === "number") lmAddDarkness(u, preset.darkness);
  if (typeof preset.globalLight === "boolean") lmAddGlobalLight(u, preset.globalLight);
  if (preset.color) lmAddGlobalColor(u, preset.color);
  return u;
}
async function lmApplyScene(key) {
  const sc = lmActiveScene(), p = LM_SCENE_PRESETS[key];
  if (!sc||!p) return;
  await sc.update(lmSceneUpdate(p));
  lmRefresh();
  lmSyncDarknessInputs(p.darkness);
  ui.notifications.info(`Scene → ${p.name}.`);
}
async function lmFadeScene(key) {
  const sc = lmActiveScene(), p = LM_SCENE_PRESETS[key];
  if (!sc||!p) return;
  const start = lmGetDarkness(sc), target = lmClamp(p.darkness??start,0,1);
  const ms = Number(document.getElementById("lm-fade-ms")?.value??1200), steps=20;
  for (let i=1;i<=steps;i++) {
    await sc.update(lmAddDarkness({}, start + (target-start)*(i/steps)));
    await new Promise(r=>setTimeout(r, ms/steps));
  }
  const u = lmSceneUpdate(p); delete u["environment.darknessLevel"];
  if (Object.keys(u).length) await sc.update(u);
  lmRefresh();
  lmSyncDarknessInputs(target);
  ui.notifications.info(`Faded scene → ${p.name}.`);
}
async function lmSetDarkness() {
  const sc=lmActiveScene(); if(!sc) return;
  const v=lmClamp(Number(document.getElementById("lm-scene-darkness")?.value??0),0,1);
  await sc.update(lmAddDarkness({}, v)); lmRefresh();
  lmSyncDarknessInputs(v);
}
async function lmToggleGlobal() {
  const sc=lmActiveScene(); if(!sc) return;
  const next=!lmGetGlobalLight(sc);
  await sc.update(lmAddGlobalLight({}, next)); lmRefresh();
  ui.notifications.info(`Global light ${next?"enabled":"disabled"}.`);
}
function lmSyncDarknessInputs(v) {
  const n=document.getElementById("lm-scene-darkness"); if(n) n.value=Number(v).toFixed(2);
  const r=document.getElementById("lm-scene-darkness-range"); if(r) r.value=v;
  lmUpdateKnobs();
}

// ─── Ambient lights ─────────────────────────────────────────────────────────────
function lmBuildAmbient(preset, pos) {
  return { x:pos.x, y:pos.y, rotation:0, walls:preset.walls??true, vision:false,
    config:{ bright:Number(preset.bright??0), dim:Number(preset.dim??0), angle:360,
      color:preset.color??"#ffffff", alpha:lmClamp(preset.alpha??0.5,0,1),
      luminosity:lmClamp(preset.luminosity??0.3,-1,1), negative:Boolean(preset.negative??false),
      coloration:1, attenuation:0.5, saturation:0, contrast:0, shadows:0,
      animation:{ type:preset.animation?.type||"", speed:lmClamp(preset.animation?.speed??0,0,10),
                  intensity:lmClamp(preset.animation?.intensity??1,1,10), reverse:Boolean(preset.animation?.reverse??false) },
      darkness:{min:0,max:1}, priority:preset.negative?10:0 } };
}
async function lmSpawnAmbientAt(key, pos) {
  const sc=lmActiveScene(), p=LM_AMBIENT_PRESETS[key];
  if (!sc||!p) return;
  try {
    const created = await sc.createEmbeddedDocuments("AmbientLight",[lmBuildAmbient(p,pos)]);
    lmRefresh();
    ui.notifications.info(`Placed ${p.name}.`);
    if (p.temporary && p.duration && created?.[0]) {
      const id = created[0].id;
      setTimeout(async()=>{ try { await sc.deleteEmbeddedDocuments("AmbientLight",[id]); lmRefresh(); } catch{} }, p.duration);
    }
  } catch(e) { console.error(e); ui.notifications.error("Could not create ambient light."); }
}
async function lmDeleteAllAmbient() {
  const sc=lmActiveScene(); if(!sc) return;
  const ids=Array.from(sc.lights??[]).map(l=>l.id);
  if (!ids.length) { ui.notifications.info("No ambient lights."); return; }
  await sc.deleteEmbeddedDocuments("AmbientLight",ids); lmRefresh();
  ui.notifications.warn(`Deleted ${ids.length} ambient light(s).`);
}

// ─── Click-to-place workflow ──────────────────────────────────────────────────────
let lmPlaceCleanup = null;

function lmCleanupPlacement() { if (lmPlaceCleanup) lmPlaceCleanup(); }

function lmBeginPlacement(key) {
  const p = LM_AMBIENT_PRESETS[key];
  if (!p) return;
  if (!canvas?.ready) { lmSpawnAmbientAt(key, lmSceneCenter()); return; }

  lmCleanupPlacement();  // cancel any prior placement

  const view = canvas.app?.view ?? canvas.app?.renderer?.view;
  if (view) view.style.cursor = "crosshair";

  const banner = document.createElement("div");
  banner.id = "lm-place-banner";
  banner.innerHTML =
    `<span class="lm-place-dot"></span> Click the map to place <b>${p.name}</b>` +
    `<span class="lm-place-hint"><kbd>Shift</kbd> snap to grid &nbsp;·&nbsp; <kbd>Esc</kbd> / right-click cancel</span>`;
  document.body.appendChild(banner);

  const overCanvas = ev => {
    const v = canvas.app?.view ?? canvas.app?.renderer?.view;
    return v && (ev.target === v || (ev.target?.closest && ev.target.closest("#board")));
  };

  const onDown = ev => {
    if (!overCanvas(ev)) return;                 // ignore clicks on the panel/UI
    if (ev.button === 2) {                       // right-click cancels
      ev.preventDefault(); ev.stopImmediatePropagation();
      lmCleanupPlacement();
      ui.notifications.info("Placement cancelled.");
      return;
    }
    if (ev.button !== 0) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    let pos = lmWorldFromEvent(ev);
    if (ev.shiftKey && canvas.grid?.getSnappedPoint) {
      try {
        const M = CONST?.GRID_SNAPPING_MODES ?? {};
        pos = canvas.grid.getSnappedPoint(pos, { mode: M.CENTER ?? 0 });
      } catch {}
    }
    lmSpawnAmbientAt(key, pos);
    lmCleanupPlacement();                        // one light per click
  };
  const onContext = ev => { if (overCanvas(ev)) ev.preventDefault(); };
  const onKey = ev => { if (ev.key === "Escape") { ev.preventDefault(); lmCleanupPlacement(); ui.notifications.info("Placement cancelled."); } };

  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("contextmenu", onContext, true);
  window.addEventListener("keydown", onKey, true);

  lmPlaceCleanup = () => {
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("contextmenu", onContext, true);
    window.removeEventListener("keydown", onKey, true);
    const v = canvas.app?.view ?? canvas.app?.renderer?.view;
    if (v) v.style.cursor = "";
    document.getElementById("lm-place-banner")?.remove();
    lmPlaceCleanup = null;
  };
}

// ─── Scene memory / blackout ──────────────────────────────────────────────────────
function lmCapture() {
  const sc=lmActiveScene();
  return { scene:{ darkness:lmGetDarkness(sc), globalLight:lmGetGlobalLight(sc),
                   environment:lmClone(sc.environment??{}) },
           ambientLights:Array.from(sc.lights??[]).map(l=>l.toObject?l.toObject():lmClone(l)) };
}
async function lmRestore(snap) {
  const sc=lmActiveScene(); if(!sc||!snap) { ui.notifications.warn("No snapshot."); return; }
  const u=lmAddDarkness({}, snap.scene.darkness??0);
  lmAddGlobalLight(u, snap.scene.globalLight??false);
  if (snap.scene.environment) u.environment = snap.scene.environment;
  await sc.update(u);
  const ids=Array.from(sc.lights??[]).map(l=>l.id);
  if (ids.length) await sc.deleteEmbeddedDocuments("AmbientLight",ids);
  const ld=(snap.ambientLights??[]).map(l=>{ const c=lmClone(l); delete c._id; delete c.id; return c; });
  if (ld.length) await sc.createEmbeddedDocuments("AmbientLight",ld);
  lmRefresh(); ui.notifications.info("Scene lighting restored.");
}
async function lmBlackout() {
  localStorage.setItem(LM_BLACKOUT_KEY, JSON.stringify(lmCapture()));
  const u=lmAddDarkness({}, 1); lmAddGlobalLight(u,false);
  await lmActiveScene().update(u); lmRefresh();
  lmSyncDarknessInputs(1);
  ui.notifications.warn("Blackout active. Use Restore Scene.");
}
async function lmRestoreBlackout() {
  const raw=localStorage.getItem(LM_BLACKOUT_KEY);
  if (!raw) { ui.notifications.warn("No blackout backup."); return; }
  await lmRestore(JSON.parse(raw)); localStorage.removeItem(LM_BLACKOUT_KEY);
  lmSyncDarknessInputs(lmGetDarkness());
}
function lmLoadMemory() { try { return JSON.parse(localStorage.getItem(LM_MEMORY_KEY)||"{}"); } catch { return {}; } }
function lmSaveMemory(m) { localStorage.setItem(LM_MEMORY_KEY,JSON.stringify(m)); }
function lmSaveMemSlot(slot) {
  const m=lmLoadMemory(); m[slot]=lmCapture(); lmSaveMemory(m);
  lmRefreshMemoryLabels(); ui.notifications.info(`Saved lighting memory ${slot}.`);
}
async function lmLoadMemSlot(slot) {
  const m=lmLoadMemory(); if(!m[slot]) { ui.notifications.warn(`Memory ${slot} is empty.`); return; }
  await lmRestore(m[slot]);
  lmSyncDarknessInputs(lmGetDarkness());
}
function lmExport() {
  const payload={ exportedAt:new Date().toISOString(), type:"dm-lm-pro-settings", version:LM_VERSION,
    foundry:{ version:game.version, system:game.system?.id, world:game.world?.id },
    customPresets:lmCustomPresets, lightMemory:lmLoadMemory() };
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=Object.assign(document.createElement("a"),{href:url,download:`dm-lm-pro-${new Date().toISOString().slice(0,10)}.json`});
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  ui.notifications.info("DM LM Pro settings exported.");
}

// ─── Rotary knob controls ─────────────────────────────────────────────────────────
function lmSetupKnobs() {
  document.querySelectorAll(`#${LM_APP_ID} .lm-knob-wrap`).forEach(wrap => {
    const knob=wrap.querySelector(".lm-knob"), inp=wrap.querySelector(".lm-knob-input");
    if (!knob||!inp) return;
    let dragging=false, startY=0, startV=0;
    knob.addEventListener("mousedown", e => {
      dragging=true; startY=e.clientY; startV=Number(inp.value||0);
      document.body.style.cursor="ns-resize"; e.preventDefault(); e.stopPropagation();
    });
    document.addEventListener("mousemove", e => {
      if (!dragging) return;
      const min=Number(inp.min||0), max=Number(inp.max||100), step=Number(inp.step||1);
      const delta=startY-e.clientY, steps=Math.round(delta/6);
      let next=Math.min(max,Math.max(min,startV+steps*step));
      inp.value=Number(next.toFixed(String(step).includes(".")?String(step).split(".")[1].length:0));
      inp.dispatchEvent(new Event("input",{bubbles:true})); e.preventDefault();
    });
    document.addEventListener("mouseup",()=>{ if(dragging){dragging=false;document.body.style.cursor="";} });
    knob.addEventListener("wheel",e=>{ e.preventDefault(); e.stopPropagation();
      const min=Number(inp.min||0),max=Number(inp.max||100),step=Number(inp.step||1);
      const dir=e.deltaY<0?1:-1, mult=e.shiftKey?5:1;
      inp.value=Math.min(max,Math.max(min,Number(inp.value||0)+dir*mult*step));
      inp.dispatchEvent(new Event("input",{bubbles:true}));
    },{passive:false});
  });
  document.querySelectorAll(`#${LM_APP_ID} .lm-knob-input`).forEach(inp=>{
    inp.addEventListener("input", lmUpdateKnobs);
  });
}

// ─── Render ─────────────────────────────────────────────────────────────────────
function renderLightManager() {
  document.getElementById(LM_APP_ID)?.remove();
  const darkness = lmGetDarkness();

  const el = document.createElement("div");
  el.id = LM_APP_ID;
  el.innerHTML = `
    <div class="lm-header">
      <div>
        <div class="lm-title">DM LM PRO</div>
        <div class="lm-subtitle">Token Lights • Scene Lighting • Ambient Desk</div>
      </div>
      <div class="lm-header-btns">
        <button class="lm-collapse" title="Collapse / expand all sections">⤡</button>
        <button class="lm-close" title="Close">×</button>
      </div>
    </div>
    <div class="lm-body">

      <!-- Token Power -->
      <div class="lm-section">
        <h3>Token Power</h3>
        <div class="lm-grid-2">
          <button class="lm-pad gold" id="lm-sel-on">SEL ON<span>RESTORE</span></button>
          <button class="lm-pad black" id="lm-sel-off">SEL OFF<span>SAVE</span></button>
          <button class="lm-pad gold" id="lm-all-on">ALL ON<span>RESTORE</span></button>
          <button class="lm-pad black" id="lm-all-off">ALL OFF<span>SAVE</span></button>
        </div>
      </div>

      <!-- Token Presets -->
      <div class="lm-section">
        <h3>Token Presets</h3>
        <div class="lm-grid-4">
          <button class="lm-pad" id="lm-torch">TORCH<span>WARM</span></button>
          <button class="lm-pad" id="lm-light">LIGHT<span>SPELL</span></button>
          <button class="lm-pad" id="lm-lantern">LANTERN<span>WIDE</span></button>
          <button class="lm-pad" id="lm-candle">CANDLE<span>LOW</span></button>
        </div>
        <div class="lm-grid-2" style="margin-top:8px">
          <button class="lm-pad black" id="lm-darkness">DARK<span>SAFE</span></button>
          <button class="lm-pad white" id="lm-remove">REMOVE<span>CLEAR</span></button>
        </div>
      </div>

      <!-- Scene Lighting -->
      <div class="lm-section">
        <h3>Scene Lighting</h3>
        <div class="lm-grid-4">
          <button class="lm-pad gold"  id="lm-s-daylight">DAY<span>GLOBAL</span></button>
          <button class="lm-pad gold"  id="lm-s-dawn">DAWN<span>WARM</span></button>
          <button class="lm-pad blue"  id="lm-s-dusk">DUSK<span>PURPLE</span></button>
          <button class="lm-pad blue"  id="lm-s-moonlight">MOON<span>LIGHT</span></button>
          <button class="lm-pad black" id="lm-s-night">NIGHT<span>DARK</span></button>
          <button class="lm-pad black" id="lm-s-dungeon">DUNGEON<span>LOW</span></button>
          <button class="lm-pad blue"  id="lm-s-storm">STORM<span>GREY</span></button>
          <button class="lm-pad"       id="lm-s-hellfire">HELL<span>RED</span></button>
          <button class="lm-pad gold"  id="lm-s-feyglow">FEY<span>GLOW</span></button>
          <button class="lm-pad blue"  id="lm-s-arcane">ARCANE<span>VIOLET</span></button>
          <button class="lm-pad black" id="lm-s-horror">HORROR<span>DEEP</span></button>
          <button class="lm-pad gold"  id="lm-global-toggle">GLOBAL<span>ON/OFF</span></button>
        </div>
        <div class="lm-grid-2" style="margin-top:8px">
          <button class="lm-pad black" id="lm-s-blackout">BLACK<span>OUT</span></button>
          <button class="lm-pad gold"  id="lm-s-restore">RESTORE<span>SCENE</span></button>
        </div>
        <div class="lm-darkness-bar">
          <label>Darkness</label>
          <input type="range" id="lm-scene-darkness-range" min="0" max="1" step="0.01" value="${darkness}">
        </div>
        <div class="lm-knob-row" style="margin-top:10px">
          <div class="lm-knob-wrap">
            <div class="lm-knob"></div>
            <label>Darkness</label>
            <input class="lm-knob-input" id="lm-scene-darkness" type="number" value="${Number(darkness).toFixed(2)}" min="0" max="1" step="0.05">
          </div>
          <div class="lm-knob-wrap">
            <div class="lm-knob"></div>
            <label>Fade MS</label>
            <input class="lm-knob-input" id="lm-fade-ms" type="number" value="1200" min="0" max="5000" step="100">
          </div>
          <button class="lm-pad gold" id="lm-apply-dark" style="align-self:flex-end">APPLY<span>DARK</span></button>
          <button class="lm-pad black" id="lm-reset-day" style="align-self:flex-end">RESET<span>DAY</span></button>
        </div>
        <div class="lm-tiny">Shift-click a scene button to fade over the Fade-MS duration; otherwise it snaps instantly.</div>
      </div>

      <!-- Ambient Lights -->
      <div class="lm-section">
        <h3>Ambient Lights</h3>
        <div class="lm-grid-4">
          <button class="lm-pad" id="lm-a-candle">CANDLE<span>PLACE</span></button>
          <button class="lm-pad" id="lm-a-torch">TORCH<span>PLACE</span></button>
          <button class="lm-pad" id="lm-a-lantern">LANTERN<span>PLACE</span></button>
          <button class="lm-pad" id="lm-a-campfire">CAMP<span>FIRE</span></button>
          <button class="lm-pad" id="lm-a-bonfire">BONFIRE<span>BIG</span></button>
          <button class="lm-pad blue" id="lm-a-moonbeam">MOON<span>BEAM</span></button>
          <button class="lm-pad gold" id="lm-a-holy">HOLY<span>LIGHT</span></button>
          <button class="lm-pad" id="lm-a-infernal">INFERNAL<span>RED</span></button>
          <button class="lm-pad blue" id="lm-a-fey">FEY<span>LIGHT</span></button>
          <button class="lm-pad blue" id="lm-a-arcane">ARCANE<span>LIGHT</span></button>
          <button class="lm-pad blue" id="lm-a-portal">PORTAL<span>GLOW</span></button>
          <button class="lm-pad black" id="lm-a-darkness">DARK<span>ZONE</span></button>
          <button class="lm-pad black" id="lm-a-void">VOID<span>ZONE</span></button>
          <button class="lm-pad gold" id="lm-a-lightning">FLASH<span>BOLT</span></button>
        </div>
        <div class="lm-grid-2" style="margin-top:8px">
          <button class="lm-pad white" id="lm-a-delete">DELETE<span>ALL AMBIENT</span></button>
        </div>
        <div class="lm-tiny">Click a preset, then click the map where you want the light. Shift = snap to grid, Esc / right-click cancels. (Flash places instantly.)</div>
      </div>

      <!-- Scene Memory -->
      <div class="lm-section">
        <h3>Scene Memory / Export</h3>
        <div class="lm-grid-4">
          <button class="lm-pad gold" id="lm-save-a">SAVE<span>A</span></button>
          <button class="lm-pad gold" id="lm-save-b">SAVE<span>B</span></button>
          <button class="lm-pad gold" id="lm-save-c">SAVE<span>C</span></button>
          <button class="lm-pad white" id="lm-export">EXPORT<span>JSON</span></button>
          <button class="lm-pad" id="lm-mem-load-a">LOAD<span>A EMPTY</span></button>
          <button class="lm-pad" id="lm-mem-load-b">LOAD<span>B EMPTY</span></button>
          <button class="lm-pad" id="lm-mem-load-c">LOAD<span>C EMPTY</span></button>
        </div>
      </div>

      <!-- Custom Token Presets -->
      <div class="lm-section">
        <h3>Custom Token Presets</h3>
        <div class="lm-grid-4">
          <button class="lm-pad gold" id="lm-custom-load-0">C1<span>EMPTY</span></button>
          <button class="lm-pad gold" id="lm-custom-load-1">C2<span>EMPTY</span></button>
          <button class="lm-pad gold" id="lm-custom-load-2">C3<span>EMPTY</span></button>
          <button class="lm-pad gold" id="lm-custom-load-3">C4<span>EMPTY</span></button>
        </div>
        <div class="lm-grid-4" style="margin-top:8px">
          <button class="lm-pad black" id="lm-custom-save-0">SAVE<span>C1</span></button>
          <button class="lm-pad black" id="lm-custom-save-1">SAVE<span>C2</span></button>
          <button class="lm-pad black" id="lm-custom-save-2">SAVE<span>C3</span></button>
          <button class="lm-pad black" id="lm-custom-save-3">SAVE<span>C4</span></button>
        </div>
      </div>

      <!-- Custom Light Controls -->
      <div class="lm-section">
        <h3>Custom Token Light</h3>
        <div class="lm-knob-row">
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Bright</label><input class="lm-knob-input" id="lm-bright" type="number" value="15" min="0" max="120" step="1"></div>
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Dim</label><input class="lm-knob-input" id="lm-dim" type="number" value="30" min="0" max="120" step="1"></div>
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Alpha</label><input class="lm-knob-input" id="lm-alpha" type="number" value="0.22" min="0" max="1" step="0.01"></div>
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Lum</label><input class="lm-knob-input" id="lm-luminosity" type="number" value="0.2" min="-1" max="1" step="0.01"></div>
        </div>
        <div class="lm-ctrl-row" style="margin-top:8px">
          <label>Colour<input id="lm-color" type="color" value="#000000" style="width:100%;margin-top:3px"></label>
          <label>Effect<select id="lm-animation" style="width:100%;margin-top:3px">${lmAnimOptions(LM_PULSE)}</select></label>
        </div>
        <div class="lm-knob-row" style="margin-top:8px">
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Speed</label><input class="lm-knob-input" id="lm-speed" type="number" value="2" min="0" max="10" step="1"></div>
          <div class="lm-knob-wrap"><div class="lm-knob"></div><label>Intensity</label><input class="lm-knob-input" id="lm-intensity" type="number" value="2" min="1" max="10" step="1"></div>
          <div style="display:flex;flex-direction:column;justify-content:flex-end;gap:4px">
            <label style="font-size:10px"><input id="lm-reverse" type="checkbox" style="width:auto"> Reverse</label>
          </div>
          <button class="lm-pad gold" id="lm-apply-custom">APPLY<span>CUSTOM</span></button>
        </div>
      </div>

      <div class="lm-footer">DM LM Pro v${LM_VERSION} • Foundry v${game.version ?? "14"}</div>
    </div>`;

  document.body.appendChild(el);
  lmMakeDraggable(el, el.querySelector(".lm-header"));

  el.querySelector(".lm-close").onclick = () => { lmCleanupPlacement(); el.remove(); };

  // Collapse / expand sections
  el.querySelectorAll(".lm-section h3").forEach(h => {
    h.classList.add("lm-collapsible");
    h.addEventListener("click", () => h.parentElement.classList.toggle("lm-collapsed"));
  });
  el.querySelector(".lm-collapse").onclick = () => {
    const secs = [...el.querySelectorAll(".lm-section")];
    const anyOpen = secs.some(s => !s.classList.contains("lm-collapsed"));
    secs.forEach(s => s.classList.toggle("lm-collapsed", anyOpen));
  };

  // Friendly tooltips
  el.querySelectorAll(".lm-pad").forEach(b => { if (!b.title) b.title = b.textContent.replace(/\s+/g, " ").trim(); });

  lmSetupKnobs();
  lmUpdateKnobs();
  lmRefreshCustomLabels();
  lmRefreshMemoryLabels();

  // Token power
  document.getElementById("lm-sel-on").onclick  = () => lmOn(lmSelectedTokens(),  "Selected");
  document.getElementById("lm-sel-off").onclick = () => lmOff(lmSelectedTokens(), "Selected");
  document.getElementById("lm-all-on").onclick  = () => lmOn(canvas.tokens.placeables,  "All tokens");
  document.getElementById("lm-all-off").onclick = () => lmOff(canvas.tokens.placeables, "All tokens");

  // Token presets
  document.getElementById("lm-torch").onclick    = () => lmApply(lmSelectedTokens(), LM_TOKEN_PRESETS.torch,        "Torch");
  document.getElementById("lm-light").onclick    = () => lmApply(lmSelectedTokens(), LM_TOKEN_PRESETS.lightSpell,   "Light");
  document.getElementById("lm-lantern").onclick  = () => lmApply(lmSelectedTokens(), LM_TOKEN_PRESETS.lantern,      "Lantern");
  document.getElementById("lm-candle").onclick   = () => lmApply(lmSelectedTokens(), LM_TOKEN_PRESETS.candle,       "Candle");
  document.getElementById("lm-darkness").onclick = () => lmApply(lmSelectedTokens(), LM_TOKEN_PRESETS.safeDarkness, "Dark");
  document.getElementById("lm-remove").onclick   = () => lmApply(lmSelectedTokens(), lmNoLight(),                   "Removed");

  // Scene presets (click = snap, shift-click = fade)
  [["lm-s-daylight","daylight"],["lm-s-dawn","dawn"],["lm-s-dusk","dusk"],["lm-s-moonlight","moonlight"],
   ["lm-s-night","night"],["lm-s-dungeon","dungeon"],["lm-s-storm","storm"],
   ["lm-s-hellfire","hellfire"],["lm-s-feyglow","feyglow"],["lm-s-arcane","arcane"],
   ["lm-s-horror","horror"]
  ].forEach(([id,key]) => {
    document.getElementById(id).onclick = e => e.shiftKey ? lmFadeScene(key) : lmApplyScene(key);
  });
  document.getElementById("lm-s-blackout").onclick   = lmBlackout;
  document.getElementById("lm-s-restore").onclick    = lmRestoreBlackout;
  document.getElementById("lm-apply-dark").onclick   = lmSetDarkness;
  document.getElementById("lm-global-toggle").onclick= lmToggleGlobal;
  document.getElementById("lm-scene-darkness").addEventListener("change", lmSetDarkness);

  // Darkness slider <-> knob sync (slider applies on release)
  const rng = document.getElementById("lm-scene-darkness-range");
  rng.addEventListener("input", () => {
    const n=document.getElementById("lm-scene-darkness"); if(n) n.value=Number(rng.value).toFixed(2);
    lmUpdateKnobs();
  });
  rng.addEventListener("change", lmSetDarkness);

  document.getElementById("lm-reset-day").onclick = async () => {
    const sc=lmActiveScene(); if(!sc) return;
    const u={}; lmAddDarkness(u,0); lmAddGlobalLight(u,true);
    await sc.update(u); lmRefresh();
    lmSyncDarknessInputs(0);
    ui.notifications.info("Scene reset to daylight.");
  };

  // Ambient lights — click-to-place (Flash places instantly)
  const ambMap = [["lm-a-candle","candle"],["lm-a-torch","torch"],["lm-a-lantern","lantern"],
    ["lm-a-campfire","campfire"],["lm-a-bonfire","bonfire"],["lm-a-moonbeam","moonbeam"],
    ["lm-a-holy","holy"],["lm-a-infernal","infernal"],["lm-a-fey","fey"],
    ["lm-a-arcane","arcane"],["lm-a-portal","portal"],["lm-a-darkness","safeDarkness"],
    ["lm-a-void","void"],["lm-a-lightning","lightning"]];
  ambMap.forEach(([id,key]) => {
    document.getElementById(id).onclick = () => {
      if (LM_AMBIENT_PRESETS[key]?.temporary) lmSpawnAmbientAt(key, lmSceneCenter());
      else lmBeginPlacement(key);
    };
  });
  document.getElementById("lm-a-delete").onclick = lmDeleteAllAmbient;

  // Memory / export
  document.getElementById("lm-save-a").onclick = () => lmSaveMemSlot("A");
  document.getElementById("lm-save-b").onclick = () => lmSaveMemSlot("B");
  document.getElementById("lm-save-c").onclick = () => lmSaveMemSlot("C");
  document.getElementById("lm-mem-load-a").onclick = () => lmLoadMemSlot("A");
  document.getElementById("lm-mem-load-b").onclick = () => lmLoadMemSlot("B");
  document.getElementById("lm-mem-load-c").onclick = () => lmLoadMemSlot("C");
  document.getElementById("lm-export").onclick = lmExport;

  // Custom presets
  for (let i=0;i<4;i++) {
    document.getElementById(`lm-custom-save-${i}`).onclick = () => {
      const l=lmPanelLight(); l.name=`Custom ${i+1}`;
      lmCustomPresets[i]=l; lmSaveCustomPresets(lmCustomPresets);
      lmRefreshCustomLabels(); ui.notifications.info(`Custom preset ${i+1} saved.`);
    };
    document.getElementById(`lm-custom-load-${i}`).onclick = () => {
      const l=lmCustomPresets[i];
      if (!l) { ui.notifications.warn(`Custom preset ${i+1} is empty.`); return; }
      lmLoadPanel(l); lmApply(lmSelectedTokens(), l, `Custom ${i+1}`);
    };
  }

  document.getElementById("lm-apply-custom").onclick = () =>
    lmApply(lmSelectedTokens(), lmPanelLight(), "Custom light");
}

// ─── Public toggle ────────────────────────────────────────────────────────────────
function lmToggleApp() {
  const existing = document.getElementById(LM_APP_ID);
  if (existing) { lmCleanupPlacement(); existing.remove(); return; }
  if (!game.user?.isGM) { ui.notifications.warn("DM LM Pro is GM-only."); return; }
  renderLightManager();
}
globalThis.DMLM = { toggle: lmToggleApp };

// ─── Scene control button (Foundry v13/v14 record API) ──────────────────────────
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user?.isGM) return;
  const group = controls.lighting ?? controls.tokens;
  if (!group?.tools) return;
  group.tools["dm-lm-pro"] = {
    name: "dm-lm-pro",
    title: "DM LM — Lighting",
    icon: "fas fa-lightbulb",
    button: true,
    visible: game.user.isGM,
    order: Object.keys(group.tools).length,
    onChange: () => lmToggleApp()
  };
});
