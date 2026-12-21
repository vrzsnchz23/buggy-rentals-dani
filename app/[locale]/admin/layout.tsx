import type { Metadata } from "next";

/**
 * Keeps the admin out of the index.
 *
 * robots.txt used to carry `Disallow: /admin`, which is the wrong tool: it
 * stops a crawler reading the page, so a crawler that finds the URL elsewhere
 * — a link, a browser, a sitemap of someone else's making — can still list it
 * in search, titleless, because it was never allowed to fetch the page and see
 * that it should not. `noindex` has to be readable to be obeyed. The pages are
 * behind an auth check either way; this is about what shows up in search.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
