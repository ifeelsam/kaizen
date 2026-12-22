export interface Exercise {
  id: string;
  name: string;
  equipment: string | null;
  level: string;
  mechanic: string | null;
  force: string | null;
  category: string;
  primary: string[];
  secondary: string[];
  instructions: string[];
  /** Paths under IMAGE_BASE_URL. Images are fetched on first view, never bundled. */
  images: string[];
}

export interface Portion {
  unit: string;
  grams: number;
}

export interface Food {
  id: string;
  name: string;
  category: string;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  /** First portion is the default. Grams are always allowed on top of these. */
  portions: Portion[];
}

export type Equipment = 'gym' | 'dumbbells' | 'bodyweight';

export interface Move {
  name: string;
  /** Exercise id per equipment. null = no sensible version, so the slot is dropped for that equipment. */
  gym: string | null;
  dumbbells: string | null;
  bodyweight: string | null;
}

export interface Slot {
  move: string;
  sets: number;
  repMin: number;
  repMax: number;
  /** Add this many kg next time when every set hits repMax. */
  stepKg: number;
}

/** A kind of program, such as Push / Pull / Legs. Each has templates for the day counts it suits. */
export interface ProgramType {
  id: string;
  name: string;
  blurb: string;
}

export interface Template {
  id: string;
  /** The ProgramType this template belongs to. */
  type: string;
  version: number;
  name: string;
  daysPerWeek: number;
  recommended: boolean;
  /** Default weekday for each day, 0 = Monday. */
  weekdays: number[];
  days: { name: string; slots: Slot[] }[];
}
