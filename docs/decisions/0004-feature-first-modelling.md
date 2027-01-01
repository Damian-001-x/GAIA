# ADR-0004 — Feature-first modelling (no primitive-dependent construction)

**Status:** Accepted · **Date:** 2027-01-01 · **Supersedes:** part of ADR-0001's generator approach

## Context

The original generator built every complex part by combining/stacking basic
primitives (box/cylinder/sphere/cone stacks), so architecture and appearance
were dictated by primitive shapes. The requirement: design-intent-driven
modelling — B-rep-style topology (vertices/edges/faces, continuity, solid
validation), parametric features (sketches → extrusions, revolutions, sweeps,
lofts, fillets/chamfers, shells), surface modelling, and procedural profiles —
with primitives demoted to a kernel exception only.

## Decisions

- Added `src/lib/features.ts`: a parametric feature engine —
  - `extrude`: sketch profile along an axis, with chamfer bevel rings and an
    annular `inner` profile (hollow wall shells);
  - `revolution`: profile curve revolved about an axis (wheels, nacelles,
    ogives, turbine towers/tanks, joint housings);
  - `sweep`: profile carried along a path with per-station rotation/scale/taper
    (diagonal arms, cables, rails, robot links, masts);
  - `loft`: smooth surface through section stations (car bodies/cabins,
    fuselages, cockpits, hulls, nacelles, turbine nacelles).
  - Analytic profile generators: superellipse, rounded-rectangle, airfoil
    (NACA-style), circle, triangle; Chaikin corner-rounding and arc-length
    resampling for clean rule surfaces.
  - Topology validation: directed-edge pairing (watertight check),
    degenerate-triangle detection, signed-volume test, plus a bbox sanity
    aspect check against degenerate specs.
- `SceneObject.feature` carries the spec; `geometry3d.objectGeometry()`
  tessellates it identically for the viewport and STL/OBJ/GLB export
  (display == export). Feature size = bounding-box dims acting as stretch
  over spec bounds (`effectiveScale`); volume is the true tessellated volume.
- All ten generators and all auto-completion paths rewritten on features:
  annular house walls + gable profile-extrusion roof; lofted car body/cabin
  with revolved wheels; lofted fuselage + airfoil-swept wings/fins + revolved
  nacelles; single ogive-revolved rocket body; tapered-revolution turbine
  tower + lofted nacelle + twisted airfoil blades; plan-profile bridge
  deck/piers/towers + swept cables; flattened-top lofted boat hull + sail
  profile extrusion; revolved robot joints + profile-swept links.
- Generation validates every feature solid and reports failures honestly in
  the generation summary; the admin integrity scan/repair applies the same
  checks to stored projects (broken features fall back to a bounding box).

## Consequences

- Feature objects remain fully editable (position/rotation/scale/stretch),
  removable, groupable and undoable through the existing store.
- Honest scope: this is a tessellated feature modeller with B-rep-style
  checks, NOT an OCCT-class kernel. STEP export remains labelled faceted
  mesh; no true solid-kernel claim is made.

## Primitive exception (kernel only)

Primitives remain only where the primitive IS the correct manufactured shape
or for construction/internal computation: door knob (sphere — a knob),
drone rotor rings and life ring / robot safety ring (torus — annular parts),
rocket spherical tank and nav/beacon lamps (sphere — spherical parts).
Never as the design-generation strategy for complex objects.
