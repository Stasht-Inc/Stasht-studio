// Category Color Management System with localStorage persistence

// Predefined color palette for categories
export const CATEGORY_COLOR_PALETTE = [
  '#6C60FF', // Purple (brand color) - for Personal
  '#10B981', // Green  
  '#3B82F6', // Blue - for Shared with
  '#047857', // Teal - for Published
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#8B5CF6', // Violet
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#F97316', // Orange
  '#F59E0B', // Yellow
  '#EC4899', // Pink
  '#14B8A6', // Teal-500
  '#A855F7', // Purple-500
  '#059669', // Emerald-600
];

// Shopify brand green. Single source of truth: the sidebar catalog box and the memories-page
// card badges both resolve to this, so they can never drift apart.
export const SHOPIFY_COLOR = '#95BF47';

// Cars catalog box accent color. Same single-source-of-truth reasoning as SHOPIFY_COLOR above.
export const CARS_COLOR = '#0EA5E9';

// Website Catalogue accent: the sidebar catalogue box and the account's auto-created
// "Website Catalogue" category (spec 2026-09-30 §9.2). Kept out of CATEGORY_COLOR_PALETTE so
// reserving it doesn't take a colour away from user-created categories.
export const WEBSITE_CATALOG_COLOR = '#0F766E';

// Fixed colors for system categories
const SYSTEM_CATEGORY_COLORS: { [key: string]: string } = {
  'Unassigned': '#9CA3AF',   // Gray - for unassigned content
  'Personal': '#6C60FF',     // Purple (brand color)
  'Shared With': '#DC2626',  // Red - for Shared With
  'Published': '#9333EA',    // Emerald - for Published
  'Invites': '#EC4899',      // Pink - for Invites
  'Suggested': '#9CA3AF',    // Grey - for Suggested
  // Shopify is connector-owned, not user-created, so it gets a fixed brand colour rather than
  // a palette slot. Listed here (checked before localStorage) so it also overrides any colour
  // already auto-assigned and persisted for "Shopify" on existing installs.
  'Shopify': SHOPIFY_COLOR,
  // Cars is a read-only inventory feed, not a user-created category — same reasoning as Shopify.
  'Cars': CARS_COLOR,
  // Website Catalogue is the connector's category: fixed colour, same reasoning as Cars.
  'Website Catalogue': WEBSITE_CATALOG_COLOR,
};

// LocalStorage key for storing category colors
const CATEGORY_COLORS_KEY = 'stasht_category_colors';

/**
 * The six colours the Campaigns sidebar's picker offers (Chris, 17 Nov 2026: "an assortment of colors … 5 or 6").
 * Picked colours are the owner's (user_categories.color on the web API, sent as custom_color) and win over every
 * automatic one, the fixed "Personal" purple included.
 */
export const CATEGORY_PICKER_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#6C60FF', name: 'Purple' },
  { value: '#3B82F6', name: 'Blue' },
  { value: '#10B981', name: 'Green' },
  { value: '#F59E0B', name: 'Amber' },
  { value: '#EF4444', name: 'Red' },
  { value: '#EC4899', name: 'Pink' },
];

// Picked colours by category name, as the web API last sent them (kept so the first paint after a reload matches).
const CUSTOM_COLORS_KEY = 'stasht_category_custom_colors';
let customColors: StoredCategoryColors | null = null;

function getCustomColors(): StoredCategoryColors {
  if (customColors) return customColors;
  try {
    const stored = localStorage.getItem(CUSTOM_COLORS_KEY);
    customColors = stored ? JSON.parse(stored) : {};
  } catch {
    customColors = {};
  }
  return customColors!;
}

function saveCustomColors(): void {
  try {
    localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(getCustomColors()));
  } catch {
    // storage blocked: the colours still apply for this visit
  }
}

/** The web API offers a colour for this sidebar category: it sent custom_color (an own-account category). */
export function canPickCategoryColor(cat: unknown): boolean {
  return Boolean(cat && typeof cat === 'object' && 'custom_color' in (cat as object) && (cat as { id?: unknown }).id);
}

/** One category's picked colour (null = back to automatic). */
export function setCustomCategoryColor(name: string, color: string | null): void {
  const all = getCustomColors();
  if (color) all[name] = color.toUpperCase();
  else delete all[name];
  saveCustomColors();
}

export function getCustomCategoryColor(name: string): string | null {
  return getCustomColors()[name] ?? null;
}

/**
 * The web API's answer for the sidebar: every category that carries a custom_color key sets (or clears) its picked
 * colour. Categories without the key (an older web API, a property account's list) leave theirs as they are.
 */
export function syncCustomCategoryColors(items: Array<{ name: string; custom_color?: string | null }>): void {
  let changed = false;
  const all = getCustomColors();
  for (const item of items) {
    if (!item || !('custom_color' in item)) continue;
    const next = item.custom_color ? item.custom_color.toUpperCase() : null;
    if ((all[item.name] ?? null) === next) continue;
    if (next) all[item.name] = next;
    else delete all[item.name];
    changed = true;
  }
  if (changed) saveCustomColors();
}

/** Sidebar names that are never the owner's own category (fixed colours or not saveable). */
const NOT_OWN_CATEGORY_NAMES = new Set(['shared with', 'shared', 'published', 'invites', 'suggested', 'personal', 'unassigned', 'shopify', 'cars', 'website catalogue']);

export interface AutoColorToSave { id: string; name: string; color: string }

/**
 * Chris, 26 Nov 2026 ("Combine is red on my phone, green on my desktop"): an automatic colour is picked per browser, so
 * each device could pick a different one. The own-account categories the web API offers a colour for (canPickCategoryColor)
 * that have no saved colour yet (custom_color null) — with the colour this browser shows for them — to save once on the web
 * API, so every device then gets the same one through custom_color. System categories and ones already done are skipped.
 */
export function autoColorsToSave(
  items: ReadonlyArray<unknown> | null | undefined,
  colorOf: (name: string) => string,
  done: ReadonlySet<string> = new Set(),
): AutoColorToSave[] {
  const out: AutoColorToSave[] = [];
  for (const raw of items ?? []) {
    if (!canPickCategoryColor(raw)) continue;
    const cat = raw as { id?: unknown; name?: unknown; custom_color?: unknown; is_owner?: unknown };
    if (cat.custom_color || cat.is_owner === false) continue;
    const id = String(cat.id);
    const name = typeof cat.name === 'string' ? cat.name : '';
    if (!name.trim() || NOT_OWN_CATEGORY_NAMES.has(name.trim().toLowerCase()) || SYSTEM_CATEGORY_COLORS[name]) continue;
    if (done.has(id)) continue;
    const color = String(colorOf(name) || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color)) continue;
    out.push({ id, name, color });
  }
  return out;
}

// Interface for stored color data
interface StoredCategoryColors {
  [categoryName: string]: string;
}

/**
 * Get stored category colors from localStorage
 */
function getStoredColors(): StoredCategoryColors {
  try {
    const stored = localStorage.getItem(CATEGORY_COLORS_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    console.warn('Failed to parse stored category colors:', error);
    return {};
  }
}

/**
 * Save category colors to localStorage
 */
function saveColors(colors: StoredCategoryColors): void {
  try {
    localStorage.setItem(CATEGORY_COLORS_KEY, JSON.stringify(colors));
    console.log('💾 Saved category colors to localStorage:', colors);
  } catch (error) {
    console.error('Failed to save category colors to localStorage:', error);
  }
}

/**
 * Get next available color from palette, avoiding already used colors
 */
function getNextAvailableColor(usedColors: Set<string>): string {
  // Find first color from palette that's not used
  const availableColor = CATEGORY_COLOR_PALETTE.find(color => !usedColors.has(color));
  
  // If all colors are used, cycle back to start (shouldn't happen with 15 colors)
  return availableColor || CATEGORY_COLOR_PALETTE[0];
}

/**
 * Main function to get persistent category color
 */
export function getPersistentCategoryColor(categoryName: string): string {
  // A colour the owner picked wins (Chris, 17 Nov 2026).
  const custom = getCustomColors()[categoryName];
  if (custom) {
    return custom;
  }

  // Return system color if it exists
  if (SYSTEM_CATEGORY_COLORS[categoryName]) {
    return SYSTEM_CATEGORY_COLORS[categoryName];
  }

  // Get stored colors
  const storedColors = getStoredColors();
  
  // If category already has a stored color, return it
  if (storedColors[categoryName]) {
    console.log(`🎨 Using stored color for "${categoryName}":`, storedColors[categoryName]);
    return storedColors[categoryName];
  }

  // Assign new color for this category
  const usedColors = new Set([
    ...Object.values(SYSTEM_CATEGORY_COLORS),
    ...Object.values(storedColors)
  ]);
  
  const newColor = getNextAvailableColor(usedColors);
  
  // Save the new color
  storedColors[categoryName] = newColor;
  saveColors(storedColors);
  
  console.log(`🆕 Assigned new color to "${categoryName}":`, newColor);
  return newColor;
}

/**
 * Initialize colors for multiple categories at once
 * This is useful when loading categories from API
 *
 * fromServer (Chris, 29 Nov 2026): the list is the web API's answer, whose colours are now each category's one stored
 * (or fixed) colour, the same on every request. Then a valid #RRGGBB colour replaces whatever this browser stored for
 * that name earlier (older API answers were random), so every device shows the server's colour.
 */
export function initializeCategoryColors(categories: Array<{ name: string; color?: string }>, fromServer = false): void {
  const storedColors = getStoredColors();
  let hasNewColors = false;
  
  const usedColors = new Set([
    ...Object.values(SYSTEM_CATEGORY_COLORS),
    ...Object.values(storedColors)
  ]);

  categories.forEach(category => {
    // Skip system categories
    if (SYSTEM_CATEGORY_COLORS[category.name]) {
      return;
    }

    // The web API's colour wins over an earlier one this browser stored.
    const serverColor = fromServer && typeof category.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(category.color)
      ? category.color.toUpperCase()
      : null;
    if (serverColor) {
      if (storedColors[category.name] !== serverColor) {
        storedColors[category.name] = serverColor;
        usedColors.add(serverColor);
        hasNewColors = true;
      }
      return;
    }

    // Skip if already has stored color
    if (storedColors[category.name]) {
      return;
    }

    // Use color from API if available (a web API answer's colour that isn't #RRGGBB is not used)
    if (category.color && !fromServer) {
      storedColors[category.name] = category.color;
      usedColors.add(category.color);
      hasNewColors = true;
      console.log(`🎨 Using API color for "${category.name}":`, category.color);
      return;
    }

    // Assign new color
    const newColor = getNextAvailableColor(usedColors);
    storedColors[category.name] = newColor;
    usedColors.add(newColor);
    hasNewColors = true;
    console.log(`🆕 Assigned new color to "${category.name}":`, newColor);
  });

  // Save all new colors at once
  if (hasNewColors) {
    saveColors(storedColors);
  }
}

/**
 * Get all stored category colors (for debugging)
 */
export function getAllStoredColors(): StoredCategoryColors {
  return { ...SYSTEM_CATEGORY_COLORS, ...getStoredColors() };
}

/**
 * Clear all stored colors (for testing/reset)
 */
export function clearStoredColors(): void {
  try {
    localStorage.removeItem(CATEGORY_COLORS_KEY);
    console.log('🗑️ Cleared all stored category colors');
  } catch (error) {
    console.error('Failed to clear stored category colors:', error);
  }
}

/**
 * Update existing category color (for category rename)
 */
export function updateCategoryColor(oldName: string, newName: string): void {
  // A picked colour follows the rename.
  const custom = getCustomColors()[oldName];
  if (custom) {
    setCustomCategoryColor(newName, custom);
    setCustomCategoryColor(oldName, null);
  }

  // Don't update system categories
  if (SYSTEM_CATEGORY_COLORS[oldName] || SYSTEM_CATEGORY_COLORS[newName]) {
    return;
  }

  const storedColors = getStoredColors();
  
  if (storedColors[oldName]) {
    storedColors[newName] = storedColors[oldName];
    delete storedColors[oldName];
    saveColors(storedColors);
    console.log(`🔄 Updated category color from "${oldName}" to "${newName}":`, storedColors[newName]);
  }
}
// Chris, 26 Nov 2026 (second round): "They should be able to pick any color. If it is light, then we will just auto change
// the text to black. We need to be able to inherit their brand colors." Any custom colour is accepted; text on a category
// colour is white while it keeps at least this contrast against white, else black. 2:1 keeps white on every preset
// (Amber, the lightest, is 2.15:1), so only light custom colours (yellows, pastels, light greys, white) turn black.
export const CATEGORY_MIN_CONTRAST = 2;
export const CATEGORY_DARK_TEXT = '#111827';

/** Contrast of a #RRGGBB colour against white (1 … 21); null when it isn't #RRGGBB. */
export function categoryContrastWithWhite(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const lin = (i: number) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
  return 1.05 / (l + 0.05);
}

/** True when a category colour is too light for white text (so its text is black). */
export function isLightCategoryColor(hex: string): boolean {
  const ratio = categoryContrastWithWhite(hex);
  return ratio !== null && ratio < CATEGORY_MIN_CONTRAST;
}

/** The text colour on a category colour: white, or black when the colour is light. */
export function categoryTextColor(hex: string): string {
  return isLightCategoryColor(hex) ? CATEGORY_DARK_TEXT : '#FFFFFF';
}

/** Text drawn IN the category colour on a white/tinted background: the colour itself, or black when it is light. */
export function categoryInkColor(hex: string): string {
  return isLightCategoryColor(hex) ? CATEGORY_DARK_TEXT : hex;
}
