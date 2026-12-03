// Einfache Schlagwortliste für den Kategorie-Vorschlag. Reihenfolge = Weg durch den Markt.
export const CATEGORIES = [
  'Obst & Gemüse',
  'Brot & Gebäck',
  'Kühlregal',
  'Fleisch & Fisch',
  'Tiefkühl',
  'Vorrat',
  'Süßes & Snacks',
  'Getränke',
  'Drogerie',
  'Haushalt',
  'Sonstiges',
] as const
export type Category = (typeof CATEGORIES)[number]

const KEYWORDS: Record<Exclude<Category, 'Sonstiges'>, string[]> = {
  'Obst & Gemüse': ['banane', 'apfel', 'äpfel', 'birne', 'tomate', 'gurke', 'salat', 'zwiebel', 'kartoffel', 'erdäpfel', 'karotte', 'paprika', 'zitrone', 'orange', 'trauben', 'beeren', 'erdbeer', 'avocado', 'knoblauch', 'pilz', 'champignon', 'brokkoli', 'zucchini', 'kiwi', 'mango', 'obst', 'gemüse', 'kräuter', 'petersilie', 'spinat'],
  'Brot & Gebäck': ['brot', 'semmel', 'gebäck', 'weckerl', 'toast', 'croissant', 'kipferl', 'baguette', 'brioche', 'laugen', 'wrap', 'tortilla'],
  'Kühlregal': ['milch', 'joghurt', 'jogurt', 'käse', 'butter', 'topfen', 'rahm', 'sahne', 'schlagobers', 'obers', 'ei', 'eier', 'mozzarella', 'feta', 'aufstrich', 'schinken', 'wurst', 'extrawurst', 'salami', 'tofu', 'hummus', 'pudding', 'skyr', 'frischkäse', 'gouda', 'parmesan'],
  'Fleisch & Fisch': ['fleisch', 'hendl', 'huhn', 'hähnchen', 'faschiert', 'hack', 'rind', 'schwein', 'steak', 'schnitzel', 'fisch', 'lachs', 'thunfisch', 'garnelen', 'speck', 'würstel', 'leberkäse'],
  'Tiefkühl': ['tiefkühl', 'tk ', 'pizza', 'eis', 'pommes', 'fischstäbchen', 'tiefgekühlt', 'erbsen tk', 'spinat tk'],
  'Vorrat': ['nudeln', 'pasta', 'spaghetti', 'reis', 'mehl', 'zucker', 'salz', 'öl', 'essig', 'sauce', 'soße', 'passata', 'dose', 'bohnen', 'linsen', 'müsli', 'haferflocken', 'cornflakes', 'honig', 'marmelade', 'nutella', 'kaffee', 'tee', 'gewürz', 'pfeffer', 'senf', 'ketchup', 'mayo', 'brühe', 'suppe'],
  'Süßes & Snacks': ['schokolade', 'schoko', 'chips', 'kekse', 'gummibär', 'snack', 'riegel', 'nüsse', 'popcorn', 'manner', 'waffel', 'bonbon', 'cracker', 'soletti'],
  'Getränke': ['wasser', 'mineral', 'saft', 'cola', 'bier', 'wein', 'limo', 'eistee', 'red bull', 'energy', 'sprite', 'fanta', 'almdudler', 'mate', 'sekt', 'radler', 'spritzer', 'getränk'],
  'Drogerie': ['zahnpasta', 'zahnbürste', 'shampoo', 'duschgel', 'seife', 'deo', 'klopapier', 'toilettenpapier', 'taschentücher', 'creme', 'rasier', 'tampon', 'binden', 'windeln', 'pflaster', 'wattepads'],
  'Haushalt': ['spülmittel', 'geschirrspül', 'waschmittel', 'müllsack', 'müllbeutel', 'alufolie', 'frischhaltefolie', 'küchenrolle', 'schwamm', 'putzmittel', 'reiniger', 'batterien', 'kerze', 'backpapier', 'servietten'],
}

export function suggestCategory(text: string): Category {
  const t = ' ' + text.toLowerCase() + ' '
  let best: Category = 'Sonstiges'
  let bestLen = 0
  for (const [cat, words] of Object.entries(KEYWORDS) as [Category, string[]][]) {
    for (const w of words) {
      // kurze Wörter (z. B. "ei", "eis") nur als ganzes Wort
      const hit = w.length <= 3 ? new RegExp(`[^a-zäöüß]${w}[^a-zäöüß]`).test(t) : t.includes(w)
      if (hit && w.length > bestLen) { best = cat; bestLen = w.length }
    }
  }
  return best
}

export function categoryOrder(cat: string | null | undefined): number {
  const i = CATEGORIES.indexOf((cat ?? 'Sonstiges') as Category)
  return i === -1 ? CATEGORIES.length : i
}
