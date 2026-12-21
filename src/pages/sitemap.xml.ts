import type { APIRoute } from "astro";
import { getProducts } from "../data/catalog";
import { guides } from "../data/guides";
import { withBase } from "../lib/paths";

export const GET: APIRoute = ({ site, url }) => {
  const routes = [
    "/",
    "/products",
    "/compare",
    "/recommend",
    "/deals",
    "/insights",
    "/about",
    "/privacy",
    ...getProducts().map((p) => `/products/${p.id}`),
    ...guides.map((g) => `/guides/${g.id}`),
  ];
  const entries = routes.map(
    (route) => `<url><loc>${new URL(withBase(route), site ?? url).href.replaceAll("&", "&amp;")}</loc></url>`,
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>`,
    {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    },
  );
};
