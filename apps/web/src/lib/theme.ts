export type Theme = "steel" | "graphite" | "patina" | "notebook" | "glass";

export const THEMES: { id: Theme; name: string; blurb: string }[] = [
  { id: "steel", name: "Raw Steel", blurb: "Neutral greys, safety-orange accent" },
  { id: "graphite", name: "Graphite", blurb: "Cool gunmetal, steel-blue accent" },
  { id: "patina", name: "Patina", blurb: "Warm cast iron, verdigris accent" },
  { id: "notebook", name: "Notebook", blurb: "Pencil on ruled paper, blue-ink accent" },
  { id: "glass", name: "Glass", blurb: "See-through panels over a mountain lake" },
];

/** Where the last-used finish is cached so the next page load paints in it straight away. */
export const THEME_STORAGE_KEY = "1stplate-theme";

/**
 * Runs before first paint (see layout.tsx). The profile is the source of
 * truth, but it only arrives after the API call; this avoids a flash of the
 * default finish on every load.
 */
export const themeBootScript = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the theme still applies for this page.
  }
}

