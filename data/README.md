# Seed data

Regenerate everything with `pnpm --filter @fitness/data build` (downloads the exercise library; pass a local `exercises.json` path to skip the download). The generated `*.json` files are committed so builds work offline.

| File | Source | Notes |
| --- | --- | --- |
| `exercises.json` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain | 887 exercises, text only. Its photos load on first view (`IMAGE_BASE_URL`) and are used for exercises the design has no photo for; the design's own photos win where they exist (`apps/mobile/src/exercise/photoSets.ts`). |
| `foods.txt` → `foods.json` | Written by hand | Starter list of everyday and Indian foods, per 100 g, with portions (katori, roti, bowl). |
| `templates.src.mjs` → `templates.json` | Written by hand | Ten program templates for 2 to 6 days a week, matching the program picker table. |
| `version.json` | Hash of exercises and foods | The app reloads its catalog tables when this changes. |

## Foods: check before you rely on them

The nutrition numbers in `foods.txt` are approximate values for home-style cooking, typed from general knowledge of IFCT and USDA tables, not copied from a dataset. `data.test.ts` checks they are internally consistent (calories within 20% of 4·protein + 4·carbs + 9·fat), which catches typos but not a wrong-but-plausible number. Real home dishes vary a lot by recipe. The full Indian Nutrient Databank arrives in phase 3.

## Templates

A template lists *moves* (such as "Horizontal push") with sets and a rep range. Each move names an exercise per equipment choice: full gym, home dumbbells or bodyweight. `null` means there is no sensible version, so that slot is dropped for that equipment. Onboarding (step 4) resolves a template to real exercises.
