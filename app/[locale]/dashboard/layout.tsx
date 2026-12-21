import type { Metadata } from "next";

/**
 * Keeps the customer account pages out of the index, in both languages.
 *
 * /dashboard, its login and its one-time-code screen have nothing to offer a
 * search result and the sign-in page competes with the real pages for the
 * brand name. Covers every route under /[locale]/dashboard; see the note in
 * the admin layout for why this is `noindex` rather than a robots.txt rule.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
