# Phase 3: fast logging

Done when: **a meal is logged in under 10 seconds** (see `docs/architecture.md`, "Build plan"). Follow `CLAUDE.md`. One runnable step at a time, tests first for anything in `packages/stats`.

1. **Adaptive targets (maths).** `packages/stats/src/adaptive.ts`: real maintenance calories from the trend weight and the food logs (turns on after about 3 weeks of weight readings and 2 weeks of logged food), and a suggested calorie target from it. *(done)*
2. **Adaptive targets (screens).** Progress shows "your real maintenance is about N kcal" once it is available; Settings or Progress offers "Change your target to N?" which the person accepts or ignores. Never changes a target silently. *(done)*
3. **Portion units.** katori, roti, bowl and similar already exist per food in `data/foods.txt`. Check the units against the full Indian catalog (step 4) and add the missing ones. *(partly done in phase 1)*
4. **Indian food catalog: IFCT for ingredients, INDB for ready-made dishes.** Direction from Sam: IFCT 2017 (through the npm package, so no PDF parsing) for raw ingredients, the Indian Nutrient Databank (INDB) for cooked dishes, with a recipe builder on top. *(done: 542 IFCT ingredients and 1,014 INDB dishes, bundled in the app and the server; see `data/README.md`)*
5. **Barcode scanning, with label entry for packaged food.** Server lookup through Open Food Facts, remembered by the server; when a product is not there, type its label in once (per 100 g or per serving) and it is kept on the phone against its barcode, so the next scan needs no signal. *(done)*
6. **Recipe builder.** Ingredients in grams, the cooked weight, how many servings; saved as a food of your own, per 100 g of the cooked dish with a "serving" portion; the ingredients are kept with it. *(built; opening a recipe again to edit it is not)*
7. **Typed meals, then AI meal parsing.** The typed-meal box is built without AI (`apps/mobile/src/food/mealText.ts`: splits the words, finds foods on the phone, weighs them from their own portions; offline). AI parsing would only improve how messy text is split, behind the same box. *(typed meals done; AI optional and later)*

## Sourcing the Indian catalog (findings, before any of it is bundled)

- **IFCT 2017** is the book of the National Institute of Nutrition (ICMR-NIN, Hyderabad). The `ifct2017` npm package (542 foods, per 100 g) has been **AGPL-3.0-or-later since 18 April 2025**; its earlier releases (up to 2.0.15, 2023) are **MIT**. The data itself is NIN's. Use an MIT release for the data, and say where it comes from.
- **INDB** is published as a GitHub repository (`lindsayjaacks/Indian-Nutrient-Databank-INDB-`) with `INDB.xlsx` (about 1,000 recipes, nutrients per 100 g and per serving). **The repository declares no licence**, and its README says the underlying IFCT 2017 tables "must be requested from the original source". So INDB's numbers derive from NIN data and have no stated permission to redistribute.
- **What that means for this project:** both are fine for use on your own phone and server. Committing them to a repository that becomes public, or shipping them in a public APK or image, is not clearly allowed. The architecture plan already says this: bundled in the image for personal use, downloaded on first start if the image is ever published. So the plan is: **a script downloads and converts the data on your machine; the converted file is not committed** (`.gitignore`), it goes into your own server image, and the phone searches it through the server (issue #1). Phone-only users (no server) would not have the full catalog.
- **Decision (Sam, 2026-12-17): keep the data in the repository.** It is bundled in the app and the server image so the full catalog works offline for everyone. Before the repository or an APK is ever public, ask NIN and the INDB authors, or drop `data/sources/` and rebuild from the hand-written list (`data/README.md` says how).

## Decisions still open

- **Where the AI call runs.** The plan says "the phone sends the text to the server", so the server holds the key (environment variable, never in the repo) and the phone never sees it. That means AI parsing only works with a server connected. Alternative: the person pastes their own key into the app. Which?
- **Which provider first.** The plan lists Ollama, Claude, ChatGPT and Grok to choose from. Build one first (suggestion: Claude through the API, with the provider behind an interface so the others are small additions) or all four?
- **The Indian Nutrient Databank file** (step 4), as above.
