import exercisesJson from './exercises.json';
import foodsJson from './foods.json';
import templatesJson from './templates.json';
import versionJson from './version.json';

import type { Exercise, Food, Move, ProgramType, Template } from './types';

export * from './program';
export type * from './types';

export const IMAGE_BASE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

export const exercises = exercisesJson as Exercise[];
export const foods = foodsJson as Food[];
export const moves = templatesJson.moves as Record<string, Move>;
export const templates = templatesJson.templates as Template[];
export const programTypes = templatesJson.programTypes as ProgramType[];
/** Changes whenever exercises or foods change; the app reloads its catalog tables when it does. */
export const catalogVersion: string = versionJson.catalog;
