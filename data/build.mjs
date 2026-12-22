// Regenerates exercises.json, foods.json, templates.json and version.json.
//   node build.mjs [path/to/free-exercise-db exercises.json]
// With no argument it downloads the dataset (public domain, github.com/yuhonas/free-exercise-db).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ifctFoods, indbFoods, mergeCatalog } from './sources/convert.mjs';
import { moves, programTypes, templates } from './templates.src.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = (name, value) => writeFileSync(join(here, name), JSON.stringify(value) + '\n');
const SOURCE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';

// Exercises: keep the text, drop nothing the app needs. Images stay on GitHub and load on first view.
const raw = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(SOURCE)).json();
const exercises = raw
  .map((x) => ({
    id: x.id,
    name: x.name,
    equipment: x.equipment ?? null,
    level: x.level,
    mechanic: x.mechanic ?? null,
    force: x.force ?? null,
    category: x.category,
    primary: x.primaryMuscles,
    secondary: x.secondaryMuscles,
    instructions: x.instructions,
    images: x.images,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

// Foods: foods.txt, one row per food: name | category | kcal | protein | carbs | fat | portions. Values per 100 g.
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const handWritten = readFileSync(join(here, 'foods.txt'), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((line) => {
    const [name, category, kcal, p, c, f, portions = ''] = line.split('|').map((x) => x.trim());
    return {
      id: `food-${slug(name)}`,
      name,
      category,
      kcal100: Number(kcal),
      protein100: Number(p),
      carbs100: Number(c),
      fat100: Number(f),
      portions: portions
        .split(',')
        .filter(Boolean)
        .map((x) => {
          const [unit, grams] = x.split('=');
          return { unit: unit.trim(), grams: Number(grams) };
        }),
    };
  });

// Then the two Indian tables (data/sources/, see data/README.md): IFCT 2017 for raw ingredients, INDB for cooked dishes.
// The hand-written foods come first and win when a name is already taken.
const ifct = ifctFoods(readFileSync(join(here, 'sources/ifct2017.csv'), 'utf8'));
const indb = indbFoods(JSON.parse(readFileSync(join(here, 'sources/indb.json'), 'utf8')));
const foods = mergeCatalog(handWritten, ifct, indb);

out('exercises.json', exercises);
out('foods.json', foods);
out('templates.json', { moves, templates, programTypes });
out('version.json', { catalog: createHash('sha1').update(JSON.stringify([exercises, foods])).digest('hex').slice(0, 12) });
console.log(`${exercises.length} exercises, ${foods.length} foods (${handWritten.length} by hand, ${ifct.length} IFCT, ${indb.length} INDB, before merging), ${templates.length} templates`);
