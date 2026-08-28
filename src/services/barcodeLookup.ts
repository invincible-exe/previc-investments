/**
 * Barcode Lookup Service
 * Queries free external APIs to identify products by barcode.
 *
 * Sources (in priority order):
 * 1. Open Food Facts — free, no API key, great for food/grocery
 * 2. UPC Item DB — free tier, good for general products
 *
 * Returns a normalized result or null if nothing found.
 */

export interface BarcodeLookupResult {
  name: string;
  brand: string;
  category: string;
  imageUrl: string | null;
  barcode: string;
  source: "openfoodfacts" | "upcitemdb";
  raw: Record<string, unknown>;
}

/**
 * Look up a barcode across all available sources
 */
export async function lookupBarcode(
  barcode: string
): Promise<BarcodeLookupResult | null> {
  // Try Open Food Facts first (free, no key)
  const offResult = await lookupOpenFoodFacts(barcode);
  if (offResult) return offResult;

  // Fallback to UPC Item DB
  const upcResult = await lookupUPCItemDB(barcode);
  if (upcResult) return upcResult;

  return null;
}

/**
 * Open Food Facts — https://world.openfoodfacts.org/api/v2/
 * Completely free, no API key needed
 */
async function lookupOpenFoodFacts(
  barcode: string
): Promise<BarcodeLookupResult | null> {
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json`;
    const response = await fetch(url, {
      headers: { "User-Agent": "PreviC-Inventory/1.0" },
    });

    if (!response.ok) return null;

    const data = await response.json();

    // status 1 = product found, 0 = not found
    if (data.status !== 1 || !data.product) return null;

    const product = data.product;

    const name =
      product.product_name ||
      product.product_name_en ||
      product.generic_name ||
      null;

    if (!name) return null;

    return {
      name: name.trim(),
      brand: product.brands || "Unknown",
      category:
        product.categories_tags?.[0]?.replace("en:", "") ||
        product.generic_name ||
        "general",
      imageUrl:
        product.image_url || product.image_front_url || null,
      barcode,
      source: "openfoodfacts",
      raw: product,
    };
  } catch (error) {
    console.warn("Open Food Facts lookup failed:", error);
    return null;
  }
}

/**
 * UPC Item DB — https://api.upcitemdb.com/
 * Free tier: 100 requests/day, no key for basic lookups
 */
async function lookupUPCItemDB(
  barcode: string
): Promise<BarcodeLookupResult | null> {
  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${barcode}`;
    const response = await fetch(url);

    if (!response.ok) return null;

    const data = await response.json();

    if (!data.items || data.items.length === 0) return null;

    const item = data.items[0];

    const name = item.title || item.description || null;
    if (!name) return null;

    // Map UPC categories to our types
    const category = mapUPCCategory(item.category);

    return {
      name: name.trim(),
      brand: item.brand || "Unknown",
      category,
      imageUrl: item.images?.[0] || null,
      barcode,
      source: "upcitemdb",
      raw: item,
    };
  } catch (error) {
    console.warn("UPC Item DB lookup failed:", error);
    return null;
  }
}

/**
 * Map UPC Item DB categories to our inventory types
 */
function mapUPCCategory(upcCategory: string | undefined): string {
  if (!upcCategory) return "general";

  const cat = upcCategory.toLowerCase();

  if (
    cat.includes("food") ||
    cat.includes("grocery") ||
    cat.includes("snack") ||
    cat.includes("beverage") ||
    cat.includes("dairy") ||
    cat.includes("meat") ||
    cat.includes("produce")
  ) {
    return "grocery";
  }

  if (
    cat.includes("electronic") ||
    cat.includes("computer") ||
    cat.includes("phone") ||
    cat.includes("audio") ||
    cat.includes("video") ||
    cat.includes("battery")
  ) {
    return "electronics";
  }

  if (
    cat.includes("cloth") ||
    cat.includes("apparel") ||
    cat.includes("fashion") ||
    cat.includes("wear")
  ) {
    return "clothing";
  }

  if (
    cat.includes("accessor") ||
    cat.includes("bag") ||
    cat.includes("case") ||
    cat.includes("charger") ||
    cat.includes("cable") ||
    cat.includes("earphone") ||
    cat.includes("headphone")
  ) {
    return "accessories";
  }

  return "general";
}

/**
 * Generate tags from barcode lookup result
 */
export function generateTagsFromLookup(
  result: BarcodeLookupResult
): string[] {
  const tags: string[] = [];

  // Always include barcode
  tags.push(`barcode:${result.barcode}`);

  // Add brand
  if (result.brand && result.brand !== "Unknown") {
    tags.push(`brand:${result.brand.toLowerCase().replace(/\s+/g, "_")}`);
  }

  // Add source
  tags.push(`source:${result.source}`);

  return tags;
}
