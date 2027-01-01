# GA1A — Design Generator · Real-World Environments · Full Customisation

Added 2027-01-01 on branch `arena/842671f6-gaia`. All three systems ship in the
Studio UI (top bar: **Generate** · **Customise**; toolbar: **Environment**).

## 1. Auto-complete design & generate completed models

**Generate (top bar → Generate):** 10 procedural concept models — House,
Office tower, Car, Aircraft, Drone, Rocket, Wind turbine, Suspension bridge,
Boat, Robot arm. Each is built from ordinary editable primitives with:

- a type-specific parameter (storeys, floors, length, wingspan, height, links…)
- a **seed** (dice button): same seed + params → identical model, every time
- 6 colour palettes (Ocean, Solar, Forest, Crimson, Mono, Candy)
- scale ×0.5–×2.5 and placement X/Z (or “beside scene”)
- a live part-list preview → **Place in scene** or **Replace scene** (one undo step)

**Auto-complete:** 
- *Selected object → as Vehicle / Building / Aircraft / Tower / Device:* builds
  context around the object's real bounding box (cabin + wheels to the ground;
  foundation + roof + windows; wing + tail + engines; set-back stages; lid,
  panel, dial, feet…). The proposal states exactly what it adds before you apply.
- *Whole scene:* explainable rules — adds a ground slab if missing, a plinth if
  everything floats, a roof if walls are detected without one, wheels + cabin if
  a low wide body has none, wing + tailplane if a bare fuselage is found.
  If nothing is missing it says so instead of inventing parts.

Deterministic and local — no black-box generation, nothing uneditable, no
engineering-validity claims. An LLM generator later would reuse this exact
preview/apply contract. Verified by 20 generator tests (determinism, grounding,
completion rules).

## 2. Real-world environments

Toolbar **Environment** select (also chosen at project creation and in
Customise): **Studio · Outdoor day · City · Desert · Snowfield · Night**.

Each changes sky gradient, fog, sun/hemisphere lighting, ground colour, and
seeded surrounding context: trees/rocks/clouds; city blocks with roads, dashes
and lamps; dunes, rocks and cacti; snow pines and mounds; stars, moon and dark
silhouettes. Context density follows the **Environment presence** slider in
Customise (0–100%). Generation is seeded from the environment + scene size, so
it is stable while you edit.

Honest boundary: environments are **visualisation context only** — they never
appear in `.ga1a`, STL, plan or drawing exports, and the UI says so.

## 3. Full system customisation

**Customise** drawer — everything saved **inside the project file**, so it
travels with any shared `.ga1a`:

- **Appearance:** dark/light theme, accent colour (picker + swatches), compact/comfortable density
- **Environment:** preset + presence slider
- **Workspace:** drag-snap increment (0.1 / 0.25 / 0.5 / 1 m), shadows on/off,
  grid/axes defaults, left/right panel visibility (also toolbar buttons)
- **New-object defaults:** default colour + layer for palette-added objects
- **Reset** to GA1A defaults (two-step confirm)

Old project files without these fields load with defaults (additive schema v1 —
see `docs/ARCHITECTURE.md`). Corrupt values are sanitised on load.
