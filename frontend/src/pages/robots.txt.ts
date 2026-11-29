import type { APIRoute } from "astro";
import { CACHE_FEED } from "../lib/cache";
import { buildRobotsTxt } from "../lib/seo-sitemap";
import { absoluteUrl } from "../lib/url";

export const prerender = false;

export const GET: APIRoute = () =>
  new Response(buildRobotsTxt(absoluteUrl), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": CACHE_FEED },
  });
