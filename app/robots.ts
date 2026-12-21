import { MetadataRoute } from "next";

/**
 * /admin is deliberately NOT disallowed here.
 *
 * It used to be, which kept crawlers from fetching the pages — and therefore
 * from ever reading the `noindex` that is supposed to keep them out of
 * search. A URL blocked in robots.txt can still be listed if it is linked
 * from anywhere. The admin and customer account pages carry `noindex` in
 * their layouts instead, which is the instruction that actually removes them.
 * They are behind an auth check regardless.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: "https://buggycozumel.com/sitemap.xml",
  };
}
