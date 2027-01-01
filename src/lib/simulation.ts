import type { Ga1aProject, SceneObject, Vec3 } from './domain';
import { approxVolume, dimensions, hashRevision } from './domain';
import { profileForObject, type MaterialProfileId } from './materials';
import { inferRole } from './realism';

/**
 * Simulation & Analysis framework (spec §4.9, Realism Guide §11/§16).
 * GA1A ships a *solver framework* with preliminary, fully-labelled estimators
 * — NOT validated FEA/CFD. Every run records: solver name+version, inputs,
 * assumptions, model revision, confidence and warnings, exactly as §4.9/§11.2
 * require. Unconfigured heavy solvers are listed honestly as such.
 */

export interface SolverInfo { id: string; name: string; version: string; status: 'estimator-live' | 'not-configured'; note: string }
export const SOLVERS: SolverInfo[] = [
  { id: 'ga1a-mass', name: 'GA1A Mass & Balance Estimator', version: '0.1.0', status: 'estimator-live', note: 'Volume × typical-range density assumptions. Estimated, not weighed data.' },
  { id: 'ga1a-beam', name: 'GA1A Beam Estimator (Euler–Bernoulli)', version: '0.1.0', status: 'estimator-live', note: 'Simply-supported prismatic beam, uniform load. Preliminary sizing only.' },
  { id: 'ga1a-daylight', name: 'GA1A Daylight Ratio Estimator', version: '0.1.0', status: 'estimator-live', note: 'Glazing:first-floor area ratio. Not a lighting simulation.' },
  { id: 'ga1a-electrical', name: 'GA1A Electrical Load Estimator', version: '0.1.0', status: 'estimator-live', note: 'Assumed nameplate watts per symbol/part. No circuit simulation.' },
  { id: 'fea', name: 'Finite Element Analysis (external solver)', version: '—', status: 'not-configured', note: 'Requires a validated solver service + mesh convergence study (Phase 5). No FEA claim is made.' },
  { id: 'cfd', name: 'Computational Fluid Dynamics (external solver)', version: '—', status: 'not-configured', note: 'Requires CFD service + turbulence-model documentation (Phase 5).' },
  { id: 'thermal', name: 'Transient Thermal (external solver)', version: '—', status: 'not-configured', note: 'Requires thermal solver service; GA1A shows heat-capacity estimates only.' },
];

export interface SimRunBase {
  solver: string; solverVersion: string; confidence: 'estimated' | 'calculated';
  assumptions: string[]; warnings: string[]; revision: string; inputs: Record<string, number | string>;
}

export interface MassPart { id: string; name: string; massKg: number; profile: string }
export interface MassResult extends SimRunBase {
  totalKg: number; centreOfGravity: Vec3; parts: MassPart[];
}

export function estimateMass(project: Ga1aProject, objects: SceneObject[] = project.objects): MassResult {
  const vis = objects.filter((o) => o.visible);
  const parts: MassPart[] = [];
  let totalKg = 0;
  const cg: Vec3 = [0, 0, 0];
  const unassigned: string[] = [];
  for (const o of vis) {
    const prof = profileForObject(o);
    const density = prof.densityKgM3;
    if (!density) { unassigned.push(o.name); continue; }
    const mass = approxVolume(o) * density;
    parts.push({ id: o.id, name: o.name, massKg: mass, profile: prof.id });
    totalKg += mass;
    cg[0] += o.position[0] * mass; cg[1] += o.position[1] * mass; cg[2] += o.position[2] * mass;
  }
  if (totalKg > 0) { cg[0] /= totalKg; cg[1] /= totalKg; cg[2] /= totalKg; }
  return {
    solver: 'GA1A Mass & Balance Estimator', solverVersion: '0.1.0', confidence: 'estimated',
    totalKg, centreOfGravity: cg,
    parts: parts.sort((a, b) => b.massKg - a.massKg),
    assumptions: [
      'Density = typical textbook-range assumption per material profile (grade unspecified).',
      'Volume = analytic primitive volume (display tessellation), rotation-independent.',
      'Centre of gravity assumes uniform density inside each part.',
    ],
    warnings: [
      ...(unassigned.length ? [`No density assumption for ${unassigned.length} part(s) (e.g. ${unassigned.slice(0, 3).join(', ')}); excluded from total.`] : []),
      'Estimated only — weigh or obtain datasheet values before any balance claim. Never use for airworthiness/roadworthiness.',
    ],
    revision: hashRevision(project),
    inputs: { visibleObjects: vis.length, countedObjects: parts.length },
  };
}

export interface BeamInput { spanM: number; loadNPerM: number; profile: MaterialProfileId; widthM: number; depthM: number }
export interface BeamResult extends SimRunBase {
  deflectionM: number; maxMomentNm: number; maxStressPa: number; secondMomentM4: number; elasticModulusPa: number;
}

/** Simply-supported prismatic beam, uniform load: δ = 5wL⁴/384EI, M = wL²/8. */
export function estimateBeam(project: Ga1aProject, input: BeamInput): BeamResult {
  const prof = profileForObject({ material: '', materialProfile: input.profile } as unknown as SceneObject);
  const E = prof.elasticModulusPa ?? 0;
  const I = (input.widthM * input.depthM ** 3) / 12;
  const L = Math.max(0.05, input.spanM);
  const w = Math.max(0, input.loadNPerM);
  const deflectionM = E > 0 && I > 0 ? (5 * w * L ** 4) / (384 * E * I) : Number.POSITIVE_INFINITY;
  const maxMomentNm = (w * L * L) / 8;
  const Z = I / (input.depthM / 2);
  const maxStressPa = Z > 0 ? maxMomentNm / Z : Number.POSITIVE_INFINITY;
  return {
    solver: 'GA1A Beam Estimator (Euler–Bernoulli)', solverVersion: '0.1.0', confidence: 'calculated',
    deflectionM, maxMomentNm, maxStressPa, secondMomentM4: I, elasticModulusPa: E,
    assumptions: [
      `Elastic modulus assumed ${E ? `${(E / 1e9).toFixed(0)} GPa` : 'unavailable for this profile'} for "${prof.label}".`,
      'Prismatic rectangular section, small deflections, uniform load, ideal pinned supports.',
      'Self-weight excluded unless added to the load input.',
    ],
    warnings: [
      'Preliminary sizing only — not a structural check. Applicable codes, load combinations and safety factors require a qualified engineer.',
      ...(E === 0 ? ['Selected profile has no modulus assumption; deflection cannot be estimated.'] : []),
      ...(deflectionM > L / 250 ? ['Deflection exceeds a common L/250 serviceability rule of thumb — review section/loads.'] : []),
    ],
    revision: hashRevision(project),
    inputs: { ...input },
  };
}

export interface DaylightResult extends SimRunBase { glazingM2: number; floorM2: number; ratioPct: number }

export function estimateDaylight(project: Ga1aProject, objects: SceneObject[] = project.objects): DaylightResult {
  let glazingM2 = 0, floorM2 = 0;
  for (const o of objects.filter((x) => x.visible)) {
    const d = dimensions(o);
    if (inferRole(o) === 'opening-window' || profileForObject(o).id === 'glass') glazingM2 += Math.max(d[0] * d[1], d[1] * d[2]);
    if (inferRole(o) === 'slab' || o.kind === 'plane') floorM2 += d[0] * d[2];
  }
  const ratioPct = floorM2 > 0 ? (glazingM2 / floorM2) * 100 : 0;
  return {
    solver: 'GA1A Daylight Ratio Estimator', solverVersion: '0.1.0', confidence: 'estimated',
    glazingM2, floorM2, ratioPct,
    assumptions: ['Glazing area = largest vertical face of each glazed part.', 'Floor area = summed slab/plane footprints (overlaps double-count).'],
    warnings: ['Area ratio is not daylight availability — orientation, obstruction, glazing transmittance and room depth are not modelled.', 'No energy/code compliance is implied.'],
    revision: hashRevision(project),
    inputs: { glazingParts: objects.filter((o) => profileForObject(o).id === 'glass').length },
  };
}

/** Assumed nameplate watts by symbol/part keyword — assumptions, not datasheets. */
const WATT_ASSUMPTIONS: [RegExp, number, string][] = [
  [/\bmotor\b/i, 750, 'motor (assumed)'],
  [/\bheater\b/i, 1500, 'heater (assumed)'],
  [/\blamp|light|led\b/i, 12, 'lamp (assumed)'],
  [/\bbattery\b/i, 0, 'battery (storage, 0 W draw)'],
  [/\b(controller|module|inverter|drive)\b/i, 45, 'controller (assumed)'],
  [/\b(sensor|detector)\b/i, 3, 'sensor (assumed)'],
  [/\b(breaker|switch|panel|junction)\b/i, 0, 'protection/distribution (0 W draw)'],
];

export interface ElectricalResult extends SimRunBase { totalW: number; loads: { name: string; watts: number; kind: string }[] }

export function estimateElectricalLoad(project: Ga1aProject): ElectricalResult {
  const loads: ElectricalResult['loads'] = [];
  for (const o of project.objects.filter((x) => x.visible)) {
    const hit = WATT_ASSUMPTIONS.find(([re]) => re.test(o.name) || re.test(o.material));
    if (hit) loads.push({ name: o.name, watts: hit[1], kind: hit[2] });
  }
  for (const sk of project.sketches ?? []) {
    if (sk.kind !== 'symbol' || !sk.visible) continue;
    const hit = WATT_ASSUMPTIONS.find(([re]) => re.test(sk.symbol ?? '') || re.test(sk.name));
    loads.push({ name: sk.name, watts: hit?.[1] ?? 10, kind: hit?.[2] ?? 'symbol (default 10 W assumed)' });
  }
  return {
    solver: 'GA1A Electrical Load Estimator', solverVersion: '0.1.0', confidence: 'estimated',
    totalW: loads.reduce((n, l) => n + l.watts, 0), loads,
    assumptions: ['Wattage = assumed nameplate per part/symbol keyword; actual rating unknown.', 'Simultaneity/diversity factor = 1.0 (everything on at once).'],
    warnings: ['Load estimate only — no conductor sizing, protection coordination or circuit simulation is performed.', 'Verify ratings from datasheets before any installation decision.'],
    revision: hashRevision(project),
    inputs: { loads: loads.length },
  };
}
