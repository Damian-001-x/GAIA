/**
 * Local-first error reporting (§14.2 Quality). Errors are captured in the
 * browser (app log + a capped local store) and can be downloaded as a
 * diagnostics bundle for support. Nothing is sent to a third party — there
 * is no Sentry/external endpoint in this build, and the UI says so.
 */
export interface CapturedError { id: string; at: string; message: string; source: string; stack?: string }

const MAX_ERRORS = 20;

export function normalizeError(input: unknown, source: string): CapturedError {
  const err = input instanceof Error ? input : new Error(typeof input === 'string' ? input : 'Unknown error');
  return {
    id: `err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    message: err.message.slice(0, 500),
    source,
    stack: err.stack?.slice(0, 4000),
  };
}

export function appendError(list: CapturedError[], entry: CapturedError): CapturedError[] {
  return [entry, ...list].slice(0, MAX_ERRORS);
}

export function loadCapturedErrors(storage: Pick<Storage, 'getItem'> | null): CapturedError[] {
  try {
    const raw = storage?.getItem('ga1a.errors.v1');
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed.filter((e) => e && typeof (e as CapturedError).message === 'string') as CapturedError[]).slice(0, MAX_ERRORS) : [];
  } catch { return []; }
}

export function saveCapturedErrors(storage: Pick<Storage, 'setItem'> | null, errors: CapturedError[]): void {
  try { storage?.setItem('ga1a.errors.v1', JSON.stringify(errors.slice(0, MAX_ERRORS))); } catch { /* storage full/blocked — diagnostics are best-effort */ }
}

export interface DiagnosticsInput {
  userAgent: string;
  locale: string;
  cloudStatus: string;
  projectCount: number;
  activeProject?: string;
  log: { at: string; tone: string; text: string }[];
  errors: CapturedError[];
}

/** Support bundle (JSON): environment, recent log and captured errors. */
export function formatDiagnostics(input: DiagnosticsInput): string {
  return JSON.stringify({
    app: 'GA1A', generatedAt: new Date().toISOString(),
    userAgent: input.userAgent, locale: input.locale, cloudStatus: input.cloudStatus,
    projectCount: input.projectCount, activeProject: input.activeProject ?? null,
    recentLog: input.log.slice(0, 30),
    errors: input.errors,
    note: 'Local diagnostics bundle — generated in your browser; review before sharing.',
  }, null, 2);
}
