/**
 * Minimal localisation (spec §13). English is the source language; Spanish
 * and Swahili cover the Studio/Dashboard chrome so the language switcher is
 * real, with honest fallback to English for any missing key. Full-string
 * coverage of every marketing sentence is incremental — keys are added as
 * surfaces are touched.
 */
export type Locale = 'en' | 'es' | 'sw';

export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
  { id: 'sw', label: 'Kiswahili' },
];

export function isLocale(v: unknown): v is Locale {
  return v === 'en' || v === 'es' || v === 'sw';
}

const STRINGS: Record<string, Record<Locale, string>> = {
  dashboard: { en: 'Dashboard', es: 'Panel', sw: 'Dashibodi' },
  model3d: { en: '3D model', es: 'Modelo 3D', sw: 'Mfumo wa 3D' },
  plan2d: { en: '2D plan', es: 'Plano 2D', sw: 'Mpango wa 2D' },
  drawing: { en: 'Drawing', es: 'Dibujo', sw: 'Mchoro' },
  sketch: { en: 'Sketch', es: 'Boceto', sw: 'Rasimu' },
  save: { en: 'Save', es: 'Guardar', sw: 'Hifadhi' },
  export: { en: 'Export', es: 'Exportar', sw: 'Hamisha nje' },
  assistant: { en: 'Assistant', es: 'Asistente', sw: 'Msaidizi' },
  generate: { en: 'Generate', es: 'Generar', sw: 'Tengeneza' },
  customise: { en: 'Customise', es: 'Personalizar', sw: 'Badilisha' },
  addObjects: { en: 'Add objects', es: 'Añadir objetos', sw: 'Ongeza vitu' },
  modelTree: { en: 'Model tree', es: 'Árbol del modelo', sw: 'Mti wa mfumo' },
  properties: { en: 'Properties', es: 'Propiedades', sw: 'Sifa' },
  project: { en: 'Project', es: 'Proyecto', sw: 'Mradi' },
  checkpoints: { en: 'Checkpoints', es: 'Puntos de control', sw: 'Alama za ukaguzi' },
  camera: { en: 'Camera', es: 'Cámara', sw: 'Kamera' },
  environment: { en: 'Environment', es: 'Entorno', sw: 'Mazingira' },
  comments: { en: 'Comments', es: 'Comentarios', sw: 'Maoni' },
  review: { en: 'Realism review', es: 'Revisión de realismo', sw: 'Ukaguzi wa uhalisia' },
  simulate: { en: 'Analyse', es: 'Analizar', sw: 'Chambua' },
  language: { en: 'Language', es: 'Idioma', sw: 'Lugha' },
  newProject: { en: 'New project', es: 'Nuevo proyecto', sw: 'Mradi mpya' },
  searchProjects: { en: 'Search projects…', es: 'Buscar proyectos…', sw: 'Tafuta miradi…' },
  signIn: { en: 'Sign in', es: 'Iniciar sesión', sw: 'Ingia' },
};

export type TranslationKey = keyof typeof STRINGS;

export function t(key: TranslationKey, locale: Locale = 'en'): string {
  return STRINGS[key]?.[locale] ?? STRINGS[key]?.en ?? key;
}

export function translationCoverage(locale: Locale): number {
  const keys = Object.keys(STRINGS) as TranslationKey[];
  if (!keys.length) return 1;
  return keys.filter((k) => Boolean(STRINGS[k][locale])).length / keys.length;
}
