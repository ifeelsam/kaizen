// Turns the two published Indian food tables into foods in this app's shape (values per 100 g), and merges them with the
// hand-written list. Pure functions: build.mjs reads the files and calls these; data.test.ts checks them.
//
//   IFCT 2017: Indian Food Composition Tables 2017, ICMR-National Institute of Nutrition, Hyderabad. Raw ingredients.
//   INDB: the Indian Nutrient Databank, github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-. Cooked dishes, with a serving in a household unit.

const KJ_PER_KCAL = 4.184;
const round1 = (n) => Math.round(n * 10) / 10;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** A name that fits in 80 characters: a long list of alternative names in brackets is cut first. */
const tidyName = (s) => {
  const name = s.trim();
  if (name.length <= 80) return name;
  const cut = name.lastIndexOf(' (', 79);
  return (cut > 10 ? name.slice(0, cut) : name.slice(0, 79)).trim();
};
const num = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Minimal CSV reader: quoted fields, "" for a quote, commas and new lines inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') (row.push(field), (field = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) (row.push(field), rows.push(row));
  return rows;
}

// IFCT lists these groups as they come from the ground, the sea or the butcher, so the name says so.
const RAW_GROUPS = new Set(['Cereals and Millets', 'Grain Legumes', 'Animal Meat', 'Poultry', 'Marine Fish', 'Marine Shellfish', 'Marine Mollusks', 'Fresh Water Fish and Shellfish']);
const COOKED_WORDS = /\b(raw|dry|dried|cooked|boiled|fried|roasted|uncooked)\b/i;

/** IFCT 2017 rows (code, name, group, energy_kj, fat_g, carb_g, protein_g) as foods. Rows with no energy are left out. */
export function ifctFoods(csvText) {
  const [head, ...rows] = parseCsv(csvText);
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  const out = [];
  for (const r of rows) {
    const kj = num(r[col.energy_kj]);
    const name0 = tidyName(r[col.name] ?? '');
    if (kj === null || kj < 0 || !name0) continue;
    const group = (r[col.group] ?? '').trim();
    out.push({
      id: `ifct-${slug(r[col.code])}`,
      name: RAW_GROUPS.has(group) && !COOKED_WORDS.test(name0) ? `${name0}, raw` : name0,
      category: group.toLowerCase() || 'ifct',
      kcal100: round1(kj / KJ_PER_KCAL),
      protein100: round1(num(r[col.protein_g]) ?? 0),
      carbs100: round1(num(r[col.carb_g]) ?? 0),
      fat100: round1(num(r[col.fat_g]) ?? 0),
      portions: [],
    });
  }
  return out;
}

/**
 * INDB rows as foods. The table gives values per 100 g and for one serving in a household unit ("bowl", "piece"); the
 * weight of that serving is worked out from how the two compare, and kept as the food's first portion.
 */
export function indbFoods(rows) {
  const out = [];
  for (const r of rows) {
    const name = tidyName(r.name ?? '');
    if (!name || r.kcal === null || r.kcal < 0 || r.protein === null || r.carbs === null || r.fat === null) continue;
    const food = {
      id: `indb-${slug(r.code)}`,
      name,
      category: 'dish',
      kcal100: round1(r.kcal),
      protein100: round1(r.protein),
      carbs100: round1(r.carbs),
      fat100: round1(r.fat),
      portions: [],
    };
    const unit = (r.unit ?? '').trim().toLowerCase();
    const grams = servingGrams(r);
    if (unit && grams !== null) food.portions.push({ unit, grams });
    out.push(food);
  }
  return out;
}

/** Weight of one serving: per-serving energy against per-100 g energy, else the same with protein, carbs or fat. */
function servingGrams(r) {
  const pairs = [
    [r.serving_kcal, r.kcal],
    [r.serving_carb, r.carbs],
    [r.serving_protein, r.protein],
    [r.serving_fat, r.fat],
  ];
  for (const [serving, per100] of pairs) {
    if (serving !== null && serving > 0 && per100 !== null && per100 >= 5) {
      const g = Math.round((serving / per100) * 100);
      return g >= 1 && g <= 2000 ? g : null;
    }
  }
  return null;
}

/** Hand-written foods first, then IFCT, then INDB. A food whose name is already taken (ignoring case) is dropped, so the curated one wins. */
export function mergeCatalog(...lists) {
  const seenNames = new Set();
  const seenIds = new Set();
  const out = [];
  for (const list of lists) {
    for (const f of list) {
      const key = f.name.toLowerCase();
      if (seenNames.has(key) || seenIds.has(f.id)) continue;
      seenNames.add(key);
      seenIds.add(f.id);
      out.push(f);
    }
  }
  return out;
}
