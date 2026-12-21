/**
 * Per-article search metadata and related-article picks, keyed by slug.
 *
 * Both belong here rather than on the article itself, for the same reason:
 * two of the seven articles are rows in the BlogPost table, written in the
 * admin, and are not in this repository at all. Keying by slug means an
 * editorial decision can be made for every article on the site from one file,
 * without a database migration and without a round trip through /admin/blog.
 *
 * An unknown slug — a new article written in the admin — falls back to its own
 * title and excerpt, and to a sensible related pair, so nothing here has to be
 * updated before a new article works.
 */

/**
 * A `<title>` that is not the article's headline, and a meta description that
 * is not its excerpt.
 *
 * The headline on the page is what makes someone want to read; the `<title>`
 * is what someone scanning ten blue links needs to see. For most articles they
 * are the same sentence, and these are the ones where they should not be:
 * the headlines ran long enough that Google cut off the part that answers the
 * question. The H1 on the page is untouched.
 *
 * Lengths are what Google shows, roughly 60 characters.
 */
export const ARTICLE_TITLES: Record<string, { en?: string; es?: string }> = {
  // 92 chars in English, 86 in Spanish: both lost "the Island Loop" entirely.
  "how-long-does-it-take-to-drive-around-cozumel": {
    en: "How Long Does It Take to Drive Around Cozumel?",
    es: "¿Cuánto se tarda en recorrer Cozumel en auto?",
  },
  "cozumel-cruise-day-guide": {
    en: "Cozumel Cruise Day Guide: Hour-by-Hour Plan",
    es: "Guía para tu Día de Crucero en Cozumel, Hora por Hora",
  },
  // English already fits; the Spanish headline did not.
  "cozumel-east-side-secret-beaches": {
    es: "El Lado Este de Cozumel que Pocos Cruceristas Ven",
  },
};

/**
 * Meta descriptions that replace the article excerpt.
 *
 * The excerpt is written to sit under a headline on the blog index, where the
 * cover photo and the category chip have already said what the article is. In
 * a search result it is the only line of prose, so it has to carry the answer
 * and the reason to click.
 */
export const ARTICLE_DESCRIPTIONS: Record<string, { en?: string; es?: string }> = {
  "how-long-does-it-take-to-drive-around-cozumel": {
    en: "The full Cozumel loop takes 1 h 15 to 1 h 30 without stops. Local route, map, best beaches and how much time to plan on a cruise day.",
    es: "La vuelta a Cozumel toma de 1 h 15 a 1 h 30 sin paradas. Ruta local, mapa, playas y cuánto tiempo planear en tu día de crucero.",
  },
};

/**
 * The two articles to offer at the foot of each one, chosen by subject.
 *
 * "You might also like" used to be the first two articles in the list minus
 * the current one, so six of the seven articles recommended the same pair and
 * the pair was unrelated to what had just been read. These are picked by what
 * the reader is likely to want next: the route article after a "where to go"
 * article, the itinerary after anything aimed at cruise passengers.
 *
 * A slug missing from this map, or a pick that no longer exists, falls back to
 * the same category and then to the rest, so the section is never empty and a
 * new article needs no entry here to work.
 */
export const RELATED_ARTICLES: Record<string, string[]> = {
  "best-places-to-visit-cozumel-by-buggy": [
    "cozumel-east-side-secret-beaches",
    "how-long-does-it-take-to-drive-around-cozumel",
  ],
  "cozumel-cruise-day-guide": [
    "how-long-does-it-take-to-drive-around-cozumel",
    "best-places-to-visit-cozumel-by-buggy",
  ],
  "cozumel-with-kids-family-guide": [
    "best-places-to-visit-cozumel-by-buggy",
    "cozumel-cruise-day-guide",
  ],
  "cozumel-east-side-secret-beaches": [
    "how-long-does-it-take-to-drive-around-cozumel",
    "best-places-to-visit-cozumel-by-buggy",
  ],
  "buggy-rental-cozumel-complete-guide": [
    "cozumel-cruise-day-guide",
    "how-long-does-it-take-to-drive-around-cozumel",
  ],
  "how-long-does-it-take-to-drive-around-cozumel": [
    "best-places-to-visit-cozumel-by-buggy",
    "cozumel-east-side-secret-beaches",
  ],
  "this-was-never-just-about-renting-buggies": [
    "buggy-rental-cozumel-complete-guide",
    "best-places-to-visit-cozumel-by-buggy",
  ],
};

/** Picks the locale's override, if there is one for this article. */
function pick(
  map: Record<string, { en?: string; es?: string }>,
  slug: string,
  locale: string
): string | undefined {
  return map[slug]?.[locale === "es" ? "es" : "en"];
}

export const seoTitle = (slug: string, locale: string, fallback: string) =>
  pick(ARTICLE_TITLES, slug, locale) ?? fallback;

export const seoDescription = (slug: string, locale: string, fallback: string) =>
  pick(ARTICLE_DESCRIPTIONS, slug, locale) ?? fallback;

/**
 * Two articles to show after this one, by subject where we have said so and by
 * category otherwise. Never returns the article itself.
 */
export function relatedTo<T extends { slug: string; category: string }>(
  slug: string,
  all: T[],
  category: string,
  count = 2
): T[] {
  const others = all.filter((a) => a.slug !== slug);
  const bySlug = new Map(others.map((a) => [a.slug, a]));

  const picked: T[] = [];
  for (const want of RELATED_ARTICLES[slug] ?? []) {
    const found = bySlug.get(want);
    if (found) picked.push(found);
  }

  // Same subject area first, then anything, so the section always fills.
  for (const pool of [others.filter((a) => a.category === category), others]) {
    for (const a of pool) {
      if (picked.length >= count) break;
      if (!picked.some((p) => p.slug === a.slug)) picked.push(a);
    }
  }

  return picked.slice(0, count);
}
