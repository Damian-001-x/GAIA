import type { SceneObject, StudioId, Vec3 } from './domain';
import { makeObject } from './domain';
import { annotateObjects } from './realism';

/**
 * Specialist Studio tool palettes (spec §4.2–4.8). Each tool places real,
 * editable scene objects at the active level elevation with functional
 * roles + material labels, so schedules, realism checks, simulation and
 * drawings all read the SAME objects. Tools are construction-aware concept
 * assemblies — never code-compliance claims.
 */
export interface StudioTool {
  id: string;
  studio: StudioId;
  label: string;
  hint: string;
  build: (levelY: number) => SceneObject[];
}

const B = (name: string, color: string, x: number, z: number, w: number, h: number, d: number, baseY: number, opts: Partial<SceneObject> = {}): SceneObject =>
  makeObject('box', { name, color, position: [x, baseY + h / 2, z], size: [w, h, d], ...opts });
const C = (name: string, color: string, x: number, z: number, dia: number, h: number, baseY: number, opts: Partial<SceneObject> = {}): SceneObject =>
  makeObject('cylinder', { name, color, position: [x, baseY + h / 2, z], size: [dia, h, dia], ...opts });
const GL = 'Glass (visual)';

export const STUDIO_TOOLS: StudioTool[] = [
  // ---------------------------------------------------------- Architecture
  { id: 'arch-wall', studio: 'architecture', label: 'Wall segment', hint: '3.0 m masonry wall, 250 mm thick', build: (y) => annotateObjects([B('Wall segment', '#e7e5e4', 0, 0, 6, 3, 0.25, y, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall', notes: 'Concept wall; structure/openings to be reviewed.' })]) },
  { id: 'arch-window-wall', studio: 'architecture', label: 'Wall with window', hint: 'Wall + glazing + sill/header', build: (y) => annotateObjects([
    B('Wall — south L', '#e7e5e4', -2.3, 0, 1.4, 3, 0.25, y, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Wall — south R', '#e7e5e4', 2.3, 0, 1.4, 3, 0.25, y, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Wall — sill', '#e7e5e4', 0, 0, 3.2, 0.8, 0.25, y, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Wall — header', '#e7e5e4', 0, 0, 3.2, 0.8, 0.25, y + 2.2, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Window glazing', '#7dd3fc', 0, 0, 3.2, 1.4, 0.08, y + 0.8, { layer: 'Openings', material: GL, role: 'opening-window', notes: 'Glazing spec unknown — daylight only.' }),
  ]) },
  { id: 'arch-door', studio: 'architecture', label: 'Door opening', hint: 'Door leaf + header in wall opening', build: (y) => annotateObjects([
    B('Door leaf', '#92400e', 0, 0, 1.1, 2.1, 0.07, y, { layer: 'Openings', material: 'Timber (visual)', role: 'opening-door' }),
    B('Door header wall', '#e7e5e4', 0, 0, 1.6, 0.8, 0.25, y + 2.1, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
  ]) },
  { id: 'arch-slab', studio: 'architecture', label: 'Floor slab', hint: '150 mm slab at active level', build: (y) => annotateObjects([B('Floor slab', '#a8a29e', 0, 0, 7, 0.15, 5, y, { layer: 'Architecture', material: 'Concrete (visual)', role: 'slab' })]) },
  { id: 'arch-roof', studio: 'architecture', label: 'Roof slab', hint: 'Pitched concept roof plane', build: (y) => annotateObjects([
    makeObject('box', { name: 'Roof plane N', color: '#b45309', position: [-1.7, y + 1.35, 0], size: [3.9, 0.12, 5.6], rotationDeg: [0, 0, 32], layer: 'Architecture', material: 'Roofing (visual)', role: 'roof' }),
    makeObject('box', { name: 'Roof plane S', color: '#b45309', position: [1.7, y + 1.35, 0], size: [3.9, 0.12, 5.6], rotationDeg: [0, 0, -32], layer: 'Architecture', material: 'Roofing (visual)', role: 'roof' }),
  ]) },
  { id: 'arch-column-beam', studio: 'architecture', label: 'Column + beam', hint: 'Concrete column with beam', build: (y) => annotateObjects([
    B('Column', '#d6d3d1', 0, 0, 0.35, 3, 0.35, y, { layer: 'Structure', material: 'Concrete (visual)', role: 'column', notes: 'Load path concept — structural design required.' }),
    B('Beam', '#d6d3d1', 1.8, 0, 4, 0.45, 0.3, y + 2.55, { layer: 'Structure', material: 'Concrete (visual)', role: 'beam' }),
  ]) },
  { id: 'arch-stair', studio: 'architecture', label: 'Stair flight', hint: '10 risers, ~1.75 m rise (concept)', build: (y) => {
    const steps: SceneObject[] = [];
    for (let i = 0; i < 10; i += 1) steps.push(B(`Stair tread ${i + 1}`, '#a8a29e', 0, -i * 0.28, 1.2, 0.175 * (i + 1), 0.3, y, { layer: 'Architecture', material: 'Concrete (visual)', role: 'stair' }));
    steps.push(B('Stair well slab (concept)', '#78716c', 0, -1.4, 1.6, 0.12, 3.4, y, { layer: 'Architecture', material: 'Concrete (visual)', role: 'slab' }));
    return annotateObjects(steps);
  } },
  { id: 'arch-room', studio: 'architecture', label: 'Room pod', hint: 'Floor + partition walls + window', build: (y) => annotateObjects([
    B('Room floor', '#d6d3d1', 0, 0, 4.4, 0.08, 3.6, y, { layer: 'Architecture', material: 'Timber (visual)', role: 'slab', notes: 'Space: define use in Notes; area from schedule.' }),
    B('Room partition N', '#f5f5f4', 0, -1.8, 4.4, 2.6, 0.15, y + 0.08, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Room partition S', '#f5f5f4', 0, 1.8, 4.4, 2.6, 0.15, y + 0.08, { layer: 'Architecture', material: 'Masonry (visual)', role: 'wall' }),
    B('Room window band', '#7dd3fc', -1, 1.86, 1.8, 1.1, 0.06, y + 1.1, { layer: 'Openings', material: GL, role: 'opening-window' }),
  ]) },
  // ---------------------------------------------------------- Mechanical
  { id: 'mech-shaft', studio: 'mechanical', label: 'Shaft + bearings', hint: 'Shaft on two bearing blocks', build: (y) => annotateObjects([
    B('Bearing block L', '#475569', -1.1, 0, 0.5, 0.7, 0.8, y, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part', notes: 'Support concept; bearing selection unverified.' }),
    B('Bearing block R', '#475569', 1.1, 0, 0.5, 0.7, 0.8, y, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
    makeObject('cylinder', { name: 'Shaft (concept)', color: '#94a3b8', position: [0, y + 0.85, 0], size: [0.22, 3, 0.22], rotationDeg: [0, 0, 90], layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part', notes: 'Axis along X; fits/clearances unverified.' }),
  ]) },
  { id: 'mech-gear', studio: 'mechanical', label: 'Gear blank', hint: 'Disc + teeth + hub bore (visual)', build: (y) => {
    const out: SceneObject[] = [
      C('Gear blank', '#818cf8', 0, 0, 1.6, 0.4, y, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part', notes: 'Teeth are visual placeholders — no involute profile.' }),
      C('Hub bore (visual)', '#1e293b', 0, 0, 0.5, 0.44, y, { layer: 'Part 1', material: 'Dark bore (visual)', role: 'mechanical-part' }),
    ];
    for (let i = 0; i < 12; i += 1) {
      const a = (i * Math.PI) / 6;
      out.push(B(`Gear tooth ${i + 1}`, '#818cf8', Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0.2, 0.4, 0.18, y, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part', rotationDeg: [0, (-a * 180) / Math.PI, 0] }));
    }
    return annotateObjects(out);
  } },
  { id: 'mech-bracket', studio: 'mechanical', label: 'Bracket assembly', hint: 'Base plate, upright, gussets, bolts', build: (y) => annotateObjects([
    B('Bracket base plate', '#94a3b8', 0, 0, 2.2, 0.18, 1.6, y, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
    B('Bracket upright', '#818cf8', -0.7, 0, 0.18, 1.6, 1.6, y + 0.18, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
    B('Gusset L', '#818cf8', -0.25, -0.5, 0.7, 0.9, 0.12, y + 0.18, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part', rotationDeg: [0, 0, 0] }),
    B('Gusset R', '#818cf8', -0.25, 0.5, 0.7, 0.9, 0.12, y + 0.18, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
    ...([-0.5, 0.5].flatMap((z) => [-0.85, 0.85].map((x) => C('Bolt (concept)', '#cbd5e1', x, z, 0.16, 0.22, y + 0.18, { layer: 'Fasteners', material: 'Concept steel', role: 'mechanical-part' })))),
  ]) },
  { id: 'mech-motor', studio: 'mechanical', label: 'Motor + mount', hint: 'Motor body, feet, fan cover', build: (y) => annotateObjects([
    B('Motor mount plate', '#475569', 0, 0, 1.8, 0.14, 1.2, y, { layer: 'Assembly', material: 'Concept steel', role: 'mechanical-part' }),
    makeObject('cylinder', { name: 'Motor body (concept)', color: '#38bdf8', position: [-0.2, y + 0.62, 0], size: [0.8, 1.5, 0.8], rotationDeg: [0, 0, 90], layer: 'Assembly', material: 'Painted surface (visual)', role: 'propulsion', notes: 'Rating unknown — electrical estimate assumes nameplate.' }),
    B('Fan cover', '#1f2937', -1.05, 0, 0.25, 0.85, 0.85, y + 0.2, { layer: 'Assembly', material: 'Plastic (visual)', role: 'mechanical-part' }),
  ]) },
  // ---------------------------------------------------------- Product
  { id: 'prod-enclosure', studio: 'product', label: 'Enclosure assembly', hint: 'Body, lid, feet, fasteners', build: (y) => annotateObjects([
    B('Enclosure body', '#34d399', 0, 0, 2.4, 1.1, 1.7, y + 0.08, { layer: 'Product', material: 'Plastic (visual)', role: 'primary-structure', notes: 'Wall thickness/process (moulding?) to confirm.' }),
    B('Enclosure lid', '#065f46', 0, 0, 2.5, 0.12, 1.8, y + 1.18, { layer: 'Product', material: 'Plastic (visual)', role: 'primary-structure' }),
    ...([-1, 1].flatMap((sx) => [-1, 1].map((sz) => C('Foot (concept)', '#334155', sx * 1.0, sz * 0.65, 0.22, 0.08, y, { layer: 'Product', material: 'Rubber (visual)', role: 'component' })))),
  ]) },
  { id: 'prod-controls', studio: 'product', label: 'Control cluster', hint: 'Panel, dial, buttons, display', build: (y) => annotateObjects([
    B('Control panel', '#0f172a', 0, 0, 1.8, 0.08, 1.0, y, { layer: 'Product', material: 'Plastic (visual)', role: 'electrical', rotationDeg: [-25, 0, 0] }),
    C('Control dial', '#fbbf24', -0.5, 0.18, 0.42, 0.12, y + 0.1, { layer: 'Product', material: 'Plastic (visual)', role: 'component', rotationDeg: [65, 0, 0] }),
    B('Display (visual)', '#38bdf8', 0.45, 0.05, 0.7, 0.05, 0.5, y + 0.12, { layer: 'Product', material: GL, role: 'electrical', rotationDeg: [-25, 0, 0] }),
  ]) },
  { id: 'prod-handle', studio: 'product', label: 'Handle + grip', hint: 'Carry handle with grip zones', build: (y) => annotateObjects([
    B('Handle bridge', '#334155', 0, 0, 1.4, 0.12, 0.22, y + 0.45, { layer: 'Product', material: 'Plastic (visual)', role: 'component', notes: 'Grip diameter/ergonomics unverified.' }),
    B('Handle post L', '#334155', -0.64, 0, 0.12, 0.45, 0.22, y, { layer: 'Product', material: 'Plastic (visual)', role: 'component' }),
    B('Handle post R', '#334155', 0.64, 0, 0.12, 0.45, 0.22, y, { layer: 'Product', material: 'Plastic (visual)', role: 'component' }),
  ]) },
  // ---------------------------------------------------------- Automotive
  { id: 'auto-wheelunit', studio: 'automotive', label: 'Wheel + suspension', hint: 'Wheel, hub, damper, arm (packaging)', build: (y) => annotateObjects([
    makeObject('cylinder', { name: 'Wheel (concept)', color: '#111827', position: [0, y + 0.42, 0.95], size: [0.84, 0.28, 0.84], rotationDeg: [90, 0, 0], layer: 'Wheels', material: 'Tyre (visual)', role: 'wheel', notes: 'Clearance to body arch to be checked in Review.' }),
    makeObject('cylinder', { name: 'Wheel hub', color: '#cbd5e1', position: [0, y + 0.42, 0.95], size: [0.42, 0.3, 0.42], rotationDeg: [90, 0, 0], layer: 'Wheels', material: 'Bright metal (visual)', role: 'wheel' }),
    B('Damper (concept)', '#f472b6', 0, 0.45, 0.16, 0.9, 0.16, y + 0.1, { layer: 'Suspension', material: 'Painted surface (visual)', role: 'suspension', rotationDeg: [18, 0, 0] }),
    B('Suspension arm', '#64748b', 0, 0.45, 0.9, 0.1, 0.14, y + 0.35, { layer: 'Suspension', material: 'Concept steel', role: 'suspension' }),
  ]) },
  { id: 'auto-ev', studio: 'automotive', label: 'EV skateboard', hint: 'Battery pack, motors, chassis rails', build: (y) => annotateObjects([
    B('Battery pack (concept)', '#1f2937', 0, 0, 3.2, 0.22, 1.5, y + 0.18, { layer: 'Powertrain', material: 'Composite (concept)', role: 'energy-storage', notes: 'Capacity/thermal unknown.' }),
    makeObject('cylinder', { name: 'Front motor (concept)', color: '#94a3b8', position: [1.45, y + 0.42, 0], size: [0.5, 0.9, 0.5], rotationDeg: [90, 0, 0], layer: 'Powertrain', material: 'Concept steel', role: 'propulsion' }),
    makeObject('cylinder', { name: 'Rear motor (concept)', color: '#94a3b8', position: [-1.45, y + 0.42, 0], size: [0.5, 0.9, 0.5], rotationDeg: [90, 0, 0], layer: 'Powertrain', material: 'Concept steel', role: 'propulsion' }),
    B('Chassis rail L', '#475569', 0, -0.75, 3.8, 0.18, 0.12, y + 0.42, { layer: 'Chassis', material: 'Concept steel', role: 'chassis' }),
    B('Chassis rail R', '#475569', 0, 0.75, 3.8, 0.18, 0.12, y + 0.42, { layer: 'Chassis', material: 'Concept steel', role: 'chassis' }),
  ]) },
  { id: 'auto-seats', studio: 'automotive', label: 'Seat pair', hint: 'Two seats with occupant space', build: (y) => {
    const out: SceneObject[] = [];
    for (const z of [-0.45, 0.45]) {
      out.push(B('Seat base (concept)', '#334155', 0, z, 0.55, 0.14, 0.55, y + 0.35, { layer: 'Cabin', material: 'Fabric (visual)', role: 'occupant-space' }));
      out.push(B('Seat back (concept)', '#334155', -0.32, z, 0.13, 0.75, 0.55, y + 0.35, { layer: 'Cabin', material: 'Fabric (visual)', role: 'occupant-space', rotationDeg: [0, 0, 12] }));
    }
    return annotateObjects(out);
  } },
  // ---------------------------------------------------------- Aerospace
  { id: 'aero-wing', studio: 'aerospace', label: 'Wing section', hint: 'Wing box + tip (concept)', build: (y) => annotateObjects([
    B('Main wing (concept)', '#93c5fd', 0, 0, 1.6, 0.12, 6, y + 1, { layer: 'Airframe', material: 'Composite (concept)', role: 'wing', notes: 'Planform concept only — aero/structural validation required.' }),
    B('Winglet L', '#60a5fa', -0.5, -3, 1.2, 0.8, 0.08, y + 1.05, { layer: 'Airframe', material: 'Composite (concept)', role: 'wing', rotationDeg: [0, 0, 18] }),
    B('Winglet R', '#60a5fa', -0.5, 3, 1.2, 0.8, 0.08, y + 1.05, { layer: 'Airframe', material: 'Composite (concept)', role: 'wing', rotationDeg: [0, 0, 18] }),
  ]) },
  { id: 'aero-engine', studio: 'aerospace', label: 'Engine pod', hint: 'Nacelle, intake, exhaust (concept)', build: (y) => annotateObjects([
    makeObject('cylinder', { name: 'Engine nacelle (concept)', color: '#e2e8f0', position: [0, y + 0.8, 0], size: [0.9, 2, 0.9], rotationDeg: [0, 0, 90], layer: 'Propulsion', material: 'Aluminium (concept)', role: 'propulsion' }),
    makeObject('cylinder', { name: 'Intake (visual)', color: '#0f172a', position: [1.02, y + 0.8, 0], size: [0.72, 0.08, 0.72], rotationDeg: [0, 0, 90], layer: 'Propulsion', material: 'Dark intake (visual)', role: 'propulsion' }),
    B('Pylon (concept)', '#64748b', -0.2, 0, 1.1, 0.7, 0.12, y + 1.55, { layer: 'Propulsion', material: 'Composite (concept)', role: 'primary-structure' }),
  ]) },
  { id: 'aero-gear', studio: 'aerospace', label: 'Landing gear set', hint: 'Nose + two main gears (concept)', build: (y) => annotateObjects([
    C('Gear leg — nose', '#94a3b8', 1.6, 0, 0.1, 1.1, y, { layer: 'Gear', material: 'Concept steel', role: 'mechanical-part' }),
    C('Wheel — nose', '#111827', 1.6, 0, 0.45, 0.18, y, { layer: 'Gear', material: 'Tyre (visual)', role: 'wheel', rotationDeg: [90, 0, 0] }),
    C('Gear leg — main L', '#94a3b8', -0.4, -0.7, 0.12, 1.2, y, { layer: 'Gear', material: 'Concept steel', role: 'mechanical-part' }),
    C('Gear leg — main R', '#94a3b8', -0.4, 0.7, 0.12, 1.2, y, { layer: 'Gear', material: 'Concept steel', role: 'mechanical-part' }),
    C('Wheel — main L', '#111827', -0.4, -0.7, 0.6, 0.24, y, { layer: 'Gear', material: 'Tyre (visual)', role: 'wheel', rotationDeg: [90, 0, 0] }),
    C('Wheel — main R', '#111827', -0.4, 0.7, 0.6, 0.24, y, { layer: 'Gear', material: 'Tyre (visual)', role: 'wheel', rotationDeg: [90, 0, 0] }),
  ]) },
  { id: 'aero-avionics', studio: 'aerospace', label: 'Avionics bay', hint: 'LRU rack + cooling duct', build: (y) => annotateObjects([
    B('Avionics rack', '#475569', 0, 0, 1.6, 1.1, 0.7, y, { layer: 'Systems', material: 'Painted surface (visual)', role: 'electrical' }),
    B('LRU 1 (concept)', '#1f2937', -0.4, 0.38, 0.7, 0.3, 0.08, y + 0.25, { layer: 'Systems', material: 'Plastic (visual)', role: 'electrical' }),
    B('LRU 2 (concept)', '#1f2937', 0.4, 0.38, 0.7, 0.3, 0.08, y + 0.25, { layer: 'Systems', material: 'Plastic (visual)', role: 'electrical' }),
    B('Cooling duct (concept)', '#94a3b8', 0, 0, 1.6, 0.18, 0.3, y + 1.1, { layer: 'Systems', material: 'Aluminium (concept)', role: 'routing' }),
  ]) },
  // ---------------------------------------------------------- Electrical (3D placement; schematic in Sketch tab)
  { id: 'elec-panel', studio: 'electrical', label: 'Panel board', hint: 'Board + breaker strip + trunking', build: (y) => annotateObjects([
    B('Panel board (concept)', '#facc15', 0, 0, 3.2, 2.2, 0.14, y + 0.4, { layer: 'Panel', material: 'Painted surface (visual)', role: 'electrical', notes: 'Concept placement — protection design by qualified electrician.' }),
    B('Breaker strip (concept)', '#1f2937', -0.7, 0.12, 1.3, 0.6, 0.12, y + 1.5, { layer: 'Panel', material: 'Plastic (visual)', role: 'electrical' }),
    B('Cable trunking', '#94a3b8', 1.1, 0.12, 0.5, 1.8, 0.1, y + 0.6, { layer: 'Panel', material: 'Plastic (visual)', role: 'routing' }),
  ]) },
  { id: 'elec-conduit', studio: 'electrical', label: 'Conduit run', hint: 'Raised conduit with junction boxes', build: (y) => annotateObjects([
    makeObject('cylinder', { name: 'Conduit (concept)', color: '#94a3b8', position: [0, y + 0.55, 0], size: [0.09, 4, 0.09], rotationDeg: [0, 0, 90], layer: 'Routing', material: 'Concept steel', role: 'routing' }),
    B('Junction box L', '#e2e8f0', -1.6, 0, 0.4, 0.4, 0.3, y + 0.35, { layer: 'Routing', material: 'Plastic (visual)', role: 'electrical' }),
    B('Junction box R', '#e2e8f0', 1.6, 0, 0.4, 0.4, 0.3, y + 0.35, { layer: 'Routing', material: 'Plastic (visual)', role: 'electrical' }),
  ]) },
  { id: 'elec-cabinet', studio: 'electrical', label: 'Controller cabinet', hint: 'Cabinet + vents + gland plate', build: (y) => annotateObjects([
    B('Controller cabinet', '#64748b', 0, 0, 1.4, 1.8, 0.5, y, { layer: 'Panel', material: 'Painted surface (visual)', role: 'electrical' }),
    B('Vent grille (visual)', '#1f2937', -0.3, 0.27, 0.7, 0.5, 0.05, y + 1.0, { layer: 'Panel', material: 'Plastic (visual)', role: 'component' }),
    B('Gland plate', '#94a3b8', 0, 0, 1.2, 0.18, 0.55, y + 0.09, { layer: 'Panel', material: 'Concept steel', role: 'routing' }),
  ]) },
  // ---------------------------------------------------------- Industrial
  { id: 'ind-machine', studio: 'industrial', label: 'Machine cell', hint: 'Machine + guarding + control post', build: (y) => annotateObjects([
    B('Machine (concept)', '#fb923c', 0, 0, 2.4, 1.7, 1.6, y, { layer: 'Equipment', material: 'Painted surface (visual)', role: 'primary-structure' }),
    B('Guard panel (visual)', '#facc15', 0, 1.05, 2.6, 1.1, 0.06, y + 0.15, { layer: 'Equipment', material: PLASTIC, role: 'component', notes: 'Guarding concept — risk assessment required.' }),
    B('Control post', '#334155', 1.6, 0.9, 0.35, 1.1, 0.35, y, { layer: 'Equipment', material: 'Concept steel', role: 'electrical' }),
  ]) },
  { id: 'ind-conveyor', studio: 'industrial', label: 'Conveyor run', hint: 'Frame, belt, legs, motor', build: (y) => annotateObjects([
    B('Conveyor frame', '#94a3b8', 0, 0, 5, 0.25, 0.9, y + 0.75, { layer: 'Equipment', material: 'Concept steel', role: 'primary-structure' }),
    B('Belt (visual)', '#1f2937', 0, 0, 5, 0.06, 0.7, y + 1.0, { layer: 'Equipment', material: 'Rubber (visual)', role: 'component' }),
    ...([-2.1, 2.1].flatMap((x) => [-0.35, 0.35].map((z) => B('Conveyor leg', '#64748b', x, z, 0.12, 0.75, 0.12, y, { layer: 'Equipment', material: 'Concept steel', role: 'primary-structure' })))),
    B('Drive motor (concept)', '#38bdf8', 2.7, 0, 0.5, 0.55, 0.55, y + 0.45, { layer: 'Equipment', material: 'Painted surface (visual)', role: 'propulsion' }),
  ]) },
  { id: 'ind-tank', studio: 'industrial', label: 'Tank skid', hint: 'Vessel on skid with pipe stub', build: (y) => annotateObjects([
    B('Skid base', '#475569', 0, 0, 2.6, 0.18, 1.6, y, { layer: 'Equipment', material: 'Concept steel', role: 'primary-structure' }),
    C('Tank (concept)', '#e7e5e4', -0.4, 0, 1.3, 1.9, y + 0.18, { layer: 'Equipment', material: 'Aluminium (concept)', role: 'tank', notes: 'Pressure/contents unspecified — concept only.' }),
    C('Pipe stub (concept)', '#94a3b8', 0.9, 0, 0.18, 0.8, y + 0.18, { layer: 'Routing', material: 'Concept steel', role: 'routing' }),
  ]) },
  { id: 'ind-rack', studio: 'industrial', label: 'Storage rack bay', hint: 'Uprights, beams, shelf levels', build: (y) => {
    const out: SceneObject[] = [];
    for (const x of [-1.8, 1.8]) for (const z of [-0.5, 0.5]) out.push(B('Rack upright', '#3b82f6', x, z, 0.12, 3.2, 0.12, y, { layer: 'Storage', material: 'Painted surface (visual)', role: 'primary-structure' }));
    for (const lvl of [0.6, 1.6, 2.6]) {
      out.push(B('Rack beam F', '#f97316', 0, -0.5, 3.7, 0.14, 0.08, y + lvl, { layer: 'Storage', material: 'Painted surface (visual)', role: 'primary-structure' }));
      out.push(B('Rack beam B', '#f97316', 0, 0.5, 3.7, 0.14, 0.08, y + lvl, { layer: 'Storage', material: 'Painted surface (visual)', role: 'primary-structure' }));
      out.push(B('Shelf load (visual)', '#a8a29e', 0, 0, 3.5, 0.5, 0.9, y + lvl + 0.14, { layer: 'Storage', material: 'Cardboard (visual)', role: 'component' }));
    }
    return annotateObjects(out);
  } },
];

const PLASTIC = 'Plastic (visual)';

export function toolsForStudio(studio: StudioId): StudioTool[] {
  return STUDIO_TOOLS.filter((t) => t.studio === studio);
}

export function toolById(id: string): StudioTool | undefined {
  return STUDIO_TOOLS.find((t) => t.id === id);
}

/** Offset a placed tool batch so repeated placements don't stack exactly. */
export function offsetBatch(objects: SceneObject[], dx: number, dz: number): SceneObject[] {
  return objects.map((o) => ({ ...o, position: [o.position[0] + dx, o.position[1], o.position[2] + dz] as Vec3 }));
}
