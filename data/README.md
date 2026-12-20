# Seed data

Regenerate everything with `pnpm --filter @fitness/data build` (downloads the exercise library; pass a local `exercises.json` path to skip the download). The generated `*.json` files are committed so builds work offline.

| File | Source | Notes |
| --- | --- | --- |
| `exercises.json` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain | 887 exercises, text only. Its photos load on first view (`IMAGE_BASE_URL`) and are used for exercises the design has no photo for; the design's own photos win where they exist (`apps/mobile/src/exercise/photoSets.ts`). |
| `foods.txt` → `foods.json` | Written by hand | Starter list of everyday and Indian foods, per 100 g, with portions (katori, roti, bowl). These lead the list and win when a name is taken. |
| `sources/ifct2017.csv` → `foods.json` | [Indian Food Composition Tables 2017](https://www.nin.res.in/) (ICMR-National Institute of Nutrition), through the MIT-licensed npm package `@ifct2017/compositions` | 542 raw ingredients per 100 g. Energy is in kilojoules in the source and converted to kcal; grains, legumes, meat, poultry and fish are named "..., raw". |
| `sources/indb.json` → `foods.json` | [Indian Nutrient Databank (INDB)](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-), `INDB.xlsx` | 1,014 cooked dishes per 100 g, each with one household serving ("bowl", "piece") whose weight is worked out from the per-serving figures. |
| `templates.src.mjs` → `templates.json` | Written by hand | Ten program templates for 2 to 6 days a week, matching the program picker table. |
| `version.json` | Hash of exercises and foods | The app reloads its catalog tables when this changes. |

## Foods: check before you rely on them

The nutrition numbers in `foods.txt` are approximate values for home-style cooking, typed from general knowledge of IFCT and USDA tables, not copied from a dataset. `data.test.ts` checks they are internally consistent (calories within 20% of 4·protein + 4·carbs + 9·fat), which catches typos but not a wrong-but-plausible number. Real home dishes vary a lot by recipe.

The two Indian tables are used as published, converted by `sources/convert.mjs` (tested in `catalog.test.ts`): the foods in them are not re-checked beyond being within what a food can be. INDB dishes are one cook's recipes, so a dish can differ a lot from yours: for a dish you cook often, use "Build a recipe".

### Where the Indian data came from, and how to redo it

- `sources/ifct2017.csv`: the columns food code, name, group, energy (kJ), fat, available carbohydrate and protein from `@ifct2017/compositions` 2.0.9 (`index.csv`), which is MIT. Its licence is kept in `sources/IFCT-compositions.LICENSE.txt`. Newer releases of the parent `ifct2017` package are AGPL-3.0, so this one pins the older MIT component. The numbers are the National Institute of Nutrition's.
- `sources/indb.json`: the columns we use from `INDB.xlsx` in the INDB repository (food code, name, energy, protein, carbohydrate, fat, serving unit, and the per-serving energy and macros), read with `openpyxl`.
- **Licence note.** The INDB repository states no licence, and its README says the IFCT tables behind it must be requested from the original source. These tables are kept in this repository on the owner's decision, for use in this app. If the repository is ever published, check with the National Institute of Nutrition and the INDB authors first, or drop `sources/` and rebuild from the hand-written list. The server image, which includes the catalog, was published to Docker Hub (`ifeelsam/kaizen`) on 2026-12-20 on the owner's decision; those authors have not been asked.
- After changing anything: `pnpm --filter @fitness/data build` then `sh server/gen.sh` (it copies `foods.json` into the server).

## Templates

A template lists *moves* (such as "Horizontal push") with sets and a rep range. Each move names an exercise per equipment choice: full gym, home dumbbells or bodyweight. `null` means there is no sensible version, so that slot is dropped for that equipment. Onboarding (step 4) resolves a template to real exercises.
