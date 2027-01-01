import type { SceneObject } from './domain';

/**
 * Material profiles (Realism Guide §9). A profile drives *visual* PBR response
 * (roughness / metalness / transparency / procedural micro-texture) in the
 * viewport and exports, and supplies clearly-labelled ESTIMATED engineering
 * assumptions (density, modulus) for the estimator — never sourced property
 * data. Guide §9.2: do not invent values — so every number here is presented
 * in the UI as an assumption to verify, and profiles are identified by name.
 */
export type MaterialProfileId =
  | 'painted' | 'steel' | 'aluminium' | 'chrome-metal' | 'glass' | 'timber'
  | 'concrete' | 'masonry' | 'composite' | 'plastic' | 'tyre' | 'water'
  | 'fabric' | 'lamp' | 'generic';

export interface MaterialProfile {
  id: MaterialProfileId;
  label: string;
  roughness: number; // 0..1 visual PBR estimate
  metalness: number; // 0..1 visual PBR estimate
  transparent: boolean;
  opacity: number;
  envMapIntensity: number;
  texture: 'none' | 'grain' | 'speckle' | 'brushed' | 'smooth';
  /** ESTIMATED density (kg/m³) — typical textbook-range assumption, unverified. */
  densityKgM3?: number;
  /** ESTIMATED Young's modulus (Pa) for preliminary beam estimates only. */
  elasticModulusPa?: number;
  note: string;
}

const GPa = 1e9;
export const MATERIAL_PROFILES: Record<MaterialProfileId, MaterialProfile> = {
  painted: { id: 'painted', label: 'Painted surface (visual)', roughness: 0.42, metalness: 0.08, transparent: false, opacity: 1, envMapIntensity: 0.7, texture: 'smooth', densityKgM3: 1250, note: 'Painted concept surface; substrate unknown.' },
  steel: { id: 'steel', label: 'Steel (concept)', roughness: 0.38, metalness: 0.9, transparent: false, opacity: 1, envMapIntensity: 1.0, texture: 'brushed', densityKgM3: 7850, elasticModulusPa: 200 * GPa, note: 'Generic steel assumption — grade/coating unspecified.' },
  aluminium: { id: 'aluminium', label: 'Aluminium (concept)', roughness: 0.42, metalness: 0.85, transparent: false, opacity: 1, envMapIntensity: 0.95, texture: 'brushed', densityKgM3: 2700, elasticModulusPa: 69 * GPa, note: 'Generic aluminium assumption — alloy unspecified.' },
  'chrome-metal': { id: 'chrome-metal', label: 'Bright metal (visual)', roughness: 0.18, metalness: 1.0, transparent: false, opacity: 1, envMapIntensity: 1.25, texture: 'smooth', densityKgM3: 8000, elasticModulusPa: 200 * GPa, note: 'Polished-metal look only; no grade claimed.' },
  glass: { id: 'glass', label: 'Glass (visual)', roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.42, envMapIntensity: 1.4, texture: 'smooth', densityKgM3: 2500, note: 'Translucent visual glazing — thickness/safety spec unknown.' },
  timber: { id: 'timber', label: 'Timber (visual)', roughness: 0.78, metalness: 0.0, transparent: false, opacity: 1, envMapIntensity: 0.35, texture: 'grain', densityKgM3: 550, elasticModulusPa: 11 * GPa, note: 'Species/grade/moisture unknown — estimate only.' },
  concrete: { id: 'concrete', label: 'Concrete (visual)', roughness: 0.95, metalness: 0.02, transparent: false, opacity: 1, envMapIntensity: 0.3, texture: 'speckle', densityKgM3: 2400, elasticModulusPa: 30 * GPa, note: 'Strength class/reinforcement unknown.' },
  masonry: { id: 'masonry', label: 'Masonry (visual)', roughness: 0.92, metalness: 0.02, transparent: false, opacity: 1, envMapIntensity: 0.3, texture: 'speckle', densityKgM3: 1800, note: 'Brick/block unit and mortar unknown.' },
  composite: { id: 'composite', label: 'Composite (concept)', roughness: 0.5, metalness: 0.12, transparent: false, opacity: 1, envMapIntensity: 0.6, texture: 'smooth', densityKgM3: 1550, elasticModulusPa: 70 * GPa, note: 'Fibre/stack unspecified — estimate only.' },
  plastic: { id: 'plastic', label: 'Plastic (visual)', roughness: 0.55, metalness: 0.0, transparent: false, opacity: 1, envMapIntensity: 0.5, texture: 'smooth', densityKgM3: 1050, note: 'Polymer unspecified.' },
  tyre: { id: 'tyre', label: 'Tyre/rubber (visual)', roughness: 0.94, metalness: 0.0, transparent: false, opacity: 1, envMapIntensity: 0.25, texture: 'speckle', densityKgM3: 1150, note: 'Compound unknown.' },
  water: { id: 'water', label: 'Water (visual)', roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.72, envMapIntensity: 1.1, texture: 'smooth', densityKgM3: 1000, note: 'Visual water plane only.' },
  fabric: { id: 'fabric', label: 'Fabric/canvas (visual)', roughness: 0.9, metalness: 0.0, transparent: false, opacity: 1, envMapIntensity: 0.3, texture: 'grain', densityKgM3: 400, note: 'Textile unspecified.' },
  lamp: { id: 'lamp', label: 'Lamp (visual)', roughness: 0.3, metalness: 0.1, transparent: false, opacity: 1, envMapIntensity: 0.8, texture: 'smooth', note: 'Emissive-look lamp surface; output unknown.' },
  generic: { id: 'generic', label: 'Unassigned (concept)', roughness: 0.62, metalness: 0.15, transparent: false, opacity: 1, envMapIntensity: 0.5, texture: 'none', note: 'No material assumption — assign a material label.' },
};

export const MATERIAL_PROFILE_LIST: MaterialProfile[] = Object.values(MATERIAL_PROFILES);

/** Keyword taxonomy over the free-form material label (Realism Guide §9.1). */
const RULES: [RegExp, MaterialProfileId][] = [
  [/\b(glass|glazing|glazed|transparent|acrylic|perspex)\b/i, 'glass'],
  [/\b(water|river|lake|sea)\b/i, 'water'],
  [/\b(tyre|tire|rubber)\b/i, 'tyre'],
  [/\b(lamp|light|led|beacon|emissive)\b/i, 'lamp'],
  [/\b(aluminium|aluminum|alloy)\b/i, 'aluminium'],
  [/\b(chrome|polished metal|mirror)\b/i, 'chrome-metal'],
  [/\b(steel|iron|galvanised|galvanized|stainless)\b/i, 'steel'],
  [/\b(timber|wood|plywood|oak|pine|bamboo)\b/i, 'timber'],
  [/\b(concrete|cement|foundations?)\b/i, 'concrete'],
  [/\b(brick|masonry|blockwork|stone)\b/i, 'masonry'],
  [/\b(composite|carbon|grp|fibreglass|fiberglass)\b/i, 'composite'],
  [/\b(plastic|polymer|abs|nylon|enclosure)\b/i, 'plastic'],
  [/\b(fabric|canvas|textile|upholstery)\b/i, 'fabric'],
  [/\b(paint|painted|coating|powdercoat|powder-coat)\b/i, 'painted'],
  [/\b(metal)\b/i, 'steel'],
];

export function profileForMaterial(materialLabel: string, explicitId?: string): MaterialProfile {
  if (explicitId && MATERIAL_PROFILES[explicitId as MaterialProfileId]) return MATERIAL_PROFILES[explicitId as MaterialProfileId];
  const label = materialLabel ?? '';
  if (/unassigned/i.test(label)) return MATERIAL_PROFILES.generic;
  for (const [re, id] of RULES) if (re.test(label)) return MATERIAL_PROFILES[id];
  return MATERIAL_PROFILES.generic;
}

/** Part-name → profile fallbacks for parts whose material label is the
 *  generic placeholder (most generated/template parts). Name inference only —
 *  kept local to avoid a materials↔realism import cycle. Visual starting
 *  points, always labelled Estimated in the UI. */
const PART_NAME_RULES: [RegExp, MaterialProfileId][] = [
  [/windshield|windscreen|window|glazing|canopy glass/i, 'glass'],
  [/wheel|tyre|tire/i, 'tyre'],
  [/slab|plinth|footing|foundation|floor deck|ground pad|apron/i, 'concrete'],
  [/ground|terrain|plaza|paving|pathway/i, 'concrete'],
  [/brick|blockwork|masonry|chimney/i, 'masonry'],
  [/timber|decking|plywood|wood/i, 'timber'],
  [/fuselage|hull/i, 'aluminium'],
  [/engine|motor|nacelle|gearbox|drivetrain/i, 'steel'],
  [/tank|reservoir|vessel|silo/i, 'steel'],
  [/column|pillar|pier|beam|joist|rafter|truss|chassis|frame|mast/i, 'steel'],
  [/blade|sail|wing|rotor|fan/i, 'composite'],
  [/solar panel|pv panel/i, 'glass'],
  [/seat|cushion|upholstery|mattress/i, 'fabric'],
  [/lamp|beacon|light fitting|lantern/i, 'lamp'],
  [/wall|partition|roof|door|gate|panel|body|shell|enclosure|housing/i, 'painted'],
  [/steps?|stair|ladder/i, 'steel'],
];

export function profileForObject(o: Pick<SceneObject, 'material' | 'materialProfile' | 'name'>): MaterialProfile {
  if (o.materialProfile && MATERIAL_PROFILES[o.materialProfile as MaterialProfileId]) {
    return MATERIAL_PROFILES[o.materialProfile as MaterialProfileId];
  }
  const fromMaterial = profileForMaterial(o.material);
  if (fromMaterial.id !== 'generic') return fromMaterial;
  // Unassigned/generic material label: fall back to the object's name so a
  // part called "Steel frame" or "Oak table" gets a sensible starting profile.
  for (const [re, id] of RULES) if (re.test(o.name ?? '')) return MATERIAL_PROFILES[id];
  for (const [re, id] of PART_NAME_RULES) if (re.test(o.name ?? '')) return MATERIAL_PROFILES[id];
  return fromMaterial;
}

/** True when the label is the default "unassigned" placeholder. */
export function isUnassignedMaterial(o: Pick<SceneObject, 'material'>): boolean {
  return /unassigned/i.test(o.material ?? '') || !(o.material ?? '').trim();
}
