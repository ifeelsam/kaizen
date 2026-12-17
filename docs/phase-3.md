# Phase 3: fast logging

Done when: **a meal is logged in under 10 seconds** (see `docs/architecture.md`, "Build plan"). Follow `CLAUDE.md`. One runnable step at a time, tests first for anything in `packages/stats`.

1. **Adaptive targets (maths).** `packages/stats/src/adaptive.ts`: real maintenance calories from the trend weight and the food logs (turns on after about 3 weeks of weight readings and 2 weeks of logged food), and a suggested calorie target from it. *(done)*
2. **Adaptive targets (screens).** Progress shows "your real maintenance is about N kcal" once it is available; Settings or Progress offers "Change your target to N?" which the person accepts or ignores. Never changes a target silently. *(done)*
3. **Portion units.** katori, roti, bowl and similar already exist per food in `data/foods.txt`. Check the units against the full Indian catalog (step 4) and add the missing ones. *(partly done in phase 1)*
4. **Indian food catalog.** Load the Indian Nutrient Databank into `data/`, behind the same `Food` shape, with portions. **Needs the dataset file from Sam**: it has to be a file you put in the repo (or give me a path to), because I do not fetch it myself. Decide the licence note for `data/README.md` at the same time.
5. **Barcode scanning.** *(done: server lookup with a saved answer, scan screen, typed fallback)* Camera scan in the Log screen, lookup through Open Food Facts called by the server (cached), so the phone never depends on a third party. Needs a server for lookup; offline it says so and offers search. Native camera module: a development-build change.
6. **Typed meals, then AI meal parsing.** The typed-meal box is built without AI (`apps/mobile/src/food/mealText.ts`: it splits the words, finds foods on the phone and weighs them from their own portions; offline). AI parsing would only improve how messy text is split, behind the same box.
   **AI meal parsing.** One text box: "2 rotis, dal makhani". The AI only picks catalog items and quantities, never makes up nutrition numbers; anything it cannot match is flagged and every item is confirmed on the Log screen before saving. Offline, the same box searches the foods cached on the phone. Seam: the TODO at the top of the search effect in `apps/mobile/src/app/log.tsx`.

## Decisions needed before steps 4 and 6

- **Where the AI call runs.** The plan says "the phone sends the text to the server", so the server holds the key (environment variable, never in the repo) and the phone never sees it. That means AI parsing only works with a server connected. Alternative: the person pastes their own key into the app. Which?
- **Which provider first.** The plan lists Ollama, Claude, ChatGPT and Grok to choose from. Build one first (suggestion: Claude through the API, with the provider behind an interface so the others are small additions) or all four?
- **The Indian Nutrient Databank file** (step 4), as above.
