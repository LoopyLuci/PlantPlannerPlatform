/**
 * How the survey editor behaves: the turn step and whether plants snap into pots and beds. The
 * Android app keeps these on the device; so does this one, in the browser's local storage. A read
 * or write that fails leaves the defaults in place.
 */

export interface SurveySettings {
  /** Degrees a selected object turns per Turn button press. One of TURN_STEPS_DEG. */
  turnStepDeg: number;
  /** When on, a plant placed inside a pot or bed goes into it. When off, every object goes where it is placed. */
  snapPlants: boolean;
}

export const DEFAULT_TURN_STEP_DEG = 45;
export const TURN_STEPS_DEG: readonly number[] = [15, 45, 90];
export const DEFAULT_SETTINGS: SurveySettings = { turnStepDeg: DEFAULT_TURN_STEP_DEG, snapPlants: true };

const KEY = 'ppp.survey.settings';

/** The step when it is one the settings offer, otherwise the default. Guards against an edited value. */
export function validTurnStep(deg: unknown): number {
  return typeof deg === 'number' && TURN_STEPS_DEG.includes(deg) ? deg : DEFAULT_TURN_STEP_DEG;
}

export function parseSettings(raw: unknown): SurveySettings {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_SETTINGS };
  const value = raw as Record<string, unknown>;
  return {
    turnStepDeg: validTurnStep(value.turnStepDeg),
    snapPlants: typeof value.snapPlants === 'boolean' ? value.snapPlants : DEFAULT_SETTINGS.snapPlants,
  };
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): SurveySettings {
  try {
    const text = storage?.getItem(KEY);
    return text ? parseSettings(JSON.parse(text)) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: SurveySettings, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage is full or blocked: the settings still apply for this visit.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
