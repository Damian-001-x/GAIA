import type { Ga1aProject, PrimitiveKind, SceneObject, StudioId } from './domain';
import { makeObject, templateObjects } from './domain';
import { annotateObjects, findFloating, findIntersections } from './realism';
import { estimateMass } from './simulation';
import { measurePair } from './analysis';

/**
 * GA1A Assistant — deterministic, local, preview-before-apply (spec §4.12).
 *
 * This is deliberately NOT a black-box generator: every reply is a concrete,
 * inspectable list of object operations the user confirms before anything
 * changes, and applying it is a normal undoable store operation. No
 * engineering validation is ever claimed.
 */
export interface Proposal {
  summary: string;
  lines: string[];
  addObjects: SceneObject[];
  /** Patch applied to the currently selected object, if any. */
  patchSelected?: Partial<SceneObject>;
  deleteSelected?: boolean;
  /** Set when the request could not be turned into operations. */
  unsupported?: boolean;
}

const KIND_SYNONYMS: [RegExp, PrimitiveKind][] = [
  [/\b(boxes|box|cubes?|blocks?|bricks?)\b/, 'box'],
  [/\b(spheres?|balls?|globes?)\b/, 'sphere'],
  [/\b(cylinders?|tubes?|cans?|rods?|pillars?)\b/, 'cylinder'],
  [/\b(cones?|pyramids?|funnels?)\b/, 'cone'],
  [/\b(planes?|slabs?|plates?|platforms?|floors?)\b/, 'plane'],
  [/\b(torus|rings?|donuts?|doughnuts?)\b/, 'torus'],
];

const COLOURS: [RegExp, string][] = [
  [/\bred\b/, '#ef4444'], [/\borange\b/, '#f97316'], [/\bamber|yellow|gold\b/, '#f59e0b'],
  [/\bgreen\b/, '#22c55e'], [/\bteal\b/, '#14b8a6'], [/\bcyan|sky\b/, '#38bdf8'],
  [/\bblue\b/, '#3b82f6'], [/\bviolet|purple\b/, '#8b5cf6'], [/\bpink\b/, '#ec4899'],
  [/\bwhite\b/, '#f1f5f9'], [/\bgrey|gray\b/, '#94a3b8'], [/\bblack\b/, '#1f2937'],
  [/\bbrown\b/, '#92400e'],
];

const numberNear = (text: string, patterns: RegExp[]): number | undefined => {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return Number.parseFloat(m[1]);
  }
  return undefined;
};

export function parseAssistantCommand(
  raw: string,
  ctx: { selected: SceneObject | null; objectCount: number; objects?: SceneObject[]; project?: Ga1aProject },
): Proposal {
  const text = raw.trim().toLowerCase();
  if (!text) return { summary: 'Tell me what to build.', lines: [], addObjects: [], unsupported: true };

  const selected = ctx.selected;
  // --- realism review reports (guide §21 QA, report-only proposals) -------
  if (/(check|find|review).*(clash|intersect|collision|overlap)/.test(text) || /\bclashes\b/.test(text)) {
    const objs = ctx.objects ?? (selected ? [selected] : []);
    const hits = findIntersections(objs);
    const floats = findFloating(objs);
    return {
      summary: `Clash review — ${hits.length} intersection(s), ${floats.length} floating (unrotated bounding boxes)`,
      lines: [
        ...hits.slice(0, 6).map((h) => `∩ ${h.aName} × ${h.bName} (${h.volumeM3.toFixed(3)} m³ overlap)`),
        ...floats.slice(0, 4).map((f) => `↑ ${f.name} floats ${f.clearanceM.toFixed(2)} m`),
        ...(hits.length || floats.length ? [] : ['No clashes or floating parts detected. Open Review for the full evidence report.']),
      ],
      addObjects: [], unsupported: true,
    };
  }
  if (/(estimate\s+)?(mass|weight|heavy|centre of gravity|center of gravity)/.test(text)) {
    if (!ctx.project) return { summary: 'Mass estimate needs the open project context.', lines: ['Open a project, then ask again.'], addObjects: [], unsupported: true };
    const r = estimateMass(ctx.project, ctx.objects ?? ctx.project.objects);
    return {
      summary: `Mass estimate: ${(r.totalKg >= 1000 ? `${(r.totalKg / 1000).toFixed(2)} t` : `${r.totalKg.toFixed(1)} kg`)} (Estimated) · CG [${r.centreOfGravity.map((v) => v.toFixed(2)).join(', ')}]`,
      lines: [...r.parts.slice(0, 5).map((pt) => `${pt.name}: ${pt.massKg.toFixed(1)} kg`), 'Assumptions: typical-range densities per material profile — see Analyse drawer.'],
      addObjects: [], unsupported: true,
    };
  }
  if (/\bmeasure\b|distance to/.test(text) && selected && ctx.objects) {
    const others = ctx.objects.filter((o) => o.id !== selected.id && o.visible);
    if (!others.length) return { summary: 'No other visible object to measure to.', lines: [], addObjects: [], unsupported: true };
    const nearest = others.map((o) => ({ o, d: measurePair(selected, o) })).sort((a, b) => a.d.centreDistanceM - b.d.centreDistanceM)[0];
    return {
      summary: `Nearest to “${selected.name}”: ${nearest.o.name}`,
      lines: [`Centre distance ${nearest.d.centreDistanceM.toFixed(2)} m · surface gap ${nearest.d.gapM.toFixed(2)} m${nearest.d.overlaps ? ' · OVERLAPPING' : ''}`],
      addObjects: [], unsupported: true,
    };
  }
  if (/\b(add|place|build)\b.*\bwall\b/.test(text)) {
    const n = ctx.objectCount;
    const wall = makeObject('box', { name: `Wall ${n + 1}`, color: colourWall(text), material: 'Masonry (visual)', layer: 'Architecture', role: 'wall', confidence: 'conceptual', position: [(n % 5 - 2) * 1.4, 1.5, -2.6], size: [6, 3, 0.25], notes: 'Assistant-placed wall (preview applied).' });
    return { summary: 'Add a 6 m concept wall segment', lines: [`+ ${wall.name} at [${wall.position.join(', ')}]`], addObjects: annotateObjects([wall]) };
  }

  const colour = COLOURS.find(([r]) => r.test(text))?.[1];
  const kind = KIND_SYNONYMS.find(([r]) => r.test(text))?.[1];

  // --- whole-concept templates -------------------------------------------
  const concept: [RegExp, StudioId, string][] = [
    [/\b(house|home|building|cottage)\b/, 'architecture', 'house concept (walls, glazed opening, pyramid roof)'],
    [/\b(car|vehicle|truck)\b/, 'automotive', 'vehicle concept (body, cabin, wheels)'],
    [/\b(aircraft|aeroplane|airplane|plane|jet|rocket|spacecraft)\b/, 'aerospace', 'aircraft concept (fuselage, wing, tail)'],
    [/\b(machine part|bracket|gearbox|mechanical part|engine part)\b/, 'mechanical', 'mechanical part concept (plate, boss, bolts)'],
    [/\b(product|enclosure|device|gadget)\b/, 'product', 'product concept (enclosure, lid, dial)'],
    [/\b(factory|warehouse|facility|plant)\b/, 'industrial', 'facility concept (machines, conveyor, tank)'],
    [/\b(panel|breaker|electrical|switchboard)\b/, 'electrical', 'electrical panel concept'],
  ];
  const conceptHit = concept.find(([r]) => r.test(text));
  if (conceptHit && !/\b(selected|it|this)\b/.test(text)) {
    const objs = templateObjects(conceptHit[1]);
    return {
      summary: `Add a ${conceptHit[2]} — ${objs.length} objects`,
      lines: objs.map((o) => `+ ${o.name} (${o.kind})`),
      addObjects: objs,
    };
  }

  // --- edits to the selection --------------------------------------------
  if (/\b(delete|remove|get rid of)\b/.test(text)) {
    if (!selected) return needSelection('delete');
    return { summary: `Delete “${selected.name}”`, lines: [`− ${selected.name}`], addObjects: [], deleteSelected: true };
  }
  if (colour && selected && /\b(make|paint|colour|color|turn)\b/.test(text) && !kind) {
    return {
      summary: `Recolour “${selected.name}”`,
      lines: [`Colour → ${colour}`],
      addObjects: [], patchSelected: { color: colour },
    };
  }
  if (selected && /\b(bigger|larger|grow)\b/.test(text)) {
    const f = 1.25;
    return { summary: `Make “${selected.name}” 25% bigger`, lines: [`Scale ×${f}`], addObjects: [], patchSelected: { scale: selected.scale.map((v) => v * f) as SceneObject['scale'] } };
  }
  if (selected && /\b(smaller|shrink)\b/.test(text)) {
    const f = 0.8;
    return { summary: `Make “${selected.name}” smaller`, lines: [`Scale ×${f}`], addObjects: [], patchSelected: { scale: selected.scale.map((v) => Math.max(0.05, v * f)) as SceneObject['scale'] } };
  }
  if (selected && /\brotate\b/.test(text)) {
    const deg = numberNear(text, [/rotate(?:d)?\s*(?:by\s*)?(-?\d+(?:\.\d+)?)/]) ?? 45;
    return { summary: `Rotate “${selected.name}” ${deg}° around Y`, lines: [`Rotation Y → ${selected.rotationDeg[1] + deg}°`], addObjects: [], patchSelected: { rotationDeg: [selected.rotationDeg[0], selected.rotationDeg[1] + deg, selected.rotationDeg[2]] } };
  }
  if (selected && /\b(move|nudge|shift)\b/.test(text)) {
    const dist = numberNear(text, [/(\d+(?:\.\d+)?)\s*(?:m|metre|metres|meter|meters)\b/, /(\d+(?:\.\d+)?)\s+to\b/]) ?? 1;
    const dir: [number, number, number] = /\bleft\b/.test(text) ? [-1, 0, 0]
      : /\bright\b/.test(text) ? [1, 0, 0]
      : /\bup\b/.test(text) ? [0, 1, 0]
      : /\bdown\b/.test(text) ? [0, -1, 0]
      : /\bback(?:wards)?\b/.test(text) ? [0, 0, -1]
      : [0, 0, 1]; // forward = +Z toward viewer-bottom of plan
    const axisLabel = dir[0] !== 0 ? 'X' : dir[1] !== 0 ? 'Y' : 'Z';
    const pos = [...selected.position] as SceneObject['position'];
    if (dir[0] !== 0) pos[0] += dir[0] * dist;
    if (dir[1] !== 0) pos[1] = Math.max(0, pos[1] + dir[1] * dist);
    if (dir[2] !== 0) pos[2] += dir[2] * dist;
    return { summary: `Move “${selected.name}” ${dist} m (${axisLabel}${dir[0] || dir[1] || dir[2] > 0 ? '+' : '−'})`, lines: [`Position → [${pos.map((n) => n.toFixed(2)).join(', ')}]`], addObjects: [], patchSelected: { position: pos } };
  }

  // --- add primitives ------------------------------------------------------
  if (kind && /\b(add|create|make|place|build|insert|new)\b/.test(text)) {
    const countMatch = text.match(/\b(\d+)\s+(?:\w+\s+)?(boxes|spheres|cylinders|cones|planes|torus|cubes|balls)\b/);
    const count = countMatch ? Math.min(24, Math.max(1, Number.parseInt(countMatch[1], 10))) : 1;
    const sizeVal = numberNear(text, [/(\d+(?:\.\d+)?)\s*(?:m|metre|metres|meter|meters)\s*(?:wide|tall|across|diameter)?\b/, /size\s*(\d+(?:\.\d+)?)/, /(\d+(?:\.\d+)?)\s*(?:wide|tall)\b/]);
    const x = numberNear(text, [/\bx\s*=\s*(-?\d+(?:\.\d+)?)/]);
    const z = numberNear(text, [/\bz\s*=\s*(-?\d+(?:\.\d+)?)/]);
    const objs: SceneObject[] = [];
    for (let i = 0; i < count; i += 1) {
      const o = makeObject(kind, {
        ...(colour ? { color: colour } : {}),
        ...(sizeVal ? { size: [sizeVal, sizeVal, sizeVal] as SceneObject['size'] } : {}),
      });
      const baseX = x ?? 0;
      const baseZ = z ?? 0;
      const spacing = (o.size[0] + 0.6);
      o.position = [baseX + (count > 1 ? i * spacing - ((count - 1) * spacing) / 2 : 0), o.position[1], baseZ];
      if (count > 1) o.name = `${o.name} ${i + 1}/${count}`;
      objs.push(o);
    }
    return {
      summary: `Add ${count} ${kind}${count > 1 ? 's' : ''}${colour ? ' (coloured)' : ''}`,
      lines: objs.map((o) => `+ ${o.name} at [${o.position.map((n) => n.toFixed(1)).join(', ')}]`),
      addObjects: objs,
    };
  }

  return {
    summary: 'I can turn that into editable modelling operations:',
    lines: [
      '“add a red box”, “add 3 spheres in a row”, “add a cylinder at x=2 z=-1”, “add a wall”',
      'Review: “check clashes”, “estimate mass”, “measure” (reports with evidence labels)',
      '“add a house / car / aircraft” for a concept template',
      'With an object selected: “make it blue”, “move it 2m left”, “rotate 45”, “bigger”, “delete it”',
    ],
    addObjects: [],
    unsupported: true,
  };
}

function colourWall(text: string): string {
  return /red/.test(text) ? '#​B91C1C'.replace('\u200b', '') : '#e7e5e4';
}

function needSelection(verb: string): Proposal {
  return {
    summary: `Select an object first, then ask me to ${verb} it.`,
    lines: ['Click an object in the viewport or the tree on the left.'],
    addObjects: [],
    unsupported: true,
  };
}
