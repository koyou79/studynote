import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Meta = { title: string | null; thumbnail: string | null; siteName: string | null; description?: string | null };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function metaTag(html: string, prop: string) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re1) || html.match(re2);
  return m ? decode(m[1]) : null;
}

function isYouTube(u: URL) {
  return /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname);
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 5000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, redirect: "follow" });
  } finally {
    clearTimeout(t);
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let target: URL;
  try {
    const { url } = await request.json();
    target = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (!/^https?:$/.test(target.protocol)) throw new Error();
  } catch {
    return NextResponse.json({ error: "bad url" }, { status: 400 });
  }

  const fallback: Meta = { title: null, thumbnail: null, siteName: target.hostname.replace(/^www\./, "") };

  try {
    if (isYouTube(target)) {
      const r = await fetchWithTimeout(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target.toString())}`
      );
      if (r.ok) {
        const j = await r.json();
        return NextResponse.json({ title: j.title ?? null, thumbnail: j.thumbnail_url ?? null, siteName: "YouTube" });
      }
    }

    const r = await fetchWithTimeout(target.toString(), {
      headers: { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8", Accept: "text/html" },
    });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("html")) return NextResponse.json(fallback);
    const html = (await r.text()).slice(0, 400_000);

    let thumb = metaTag(html, "og:image") || metaTag(html, "twitter:image");
    if (thumb) {
      try {
        thumb = new URL(thumb, r.url).toString();
      } catch {
        thumb = null;
      }
    }
    const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    return NextResponse.json({
      title: metaTag(html, "og:title") || metaTag(html, "twitter:title") || (titleTag ? decode(titleTag[1]) : null),
      thumbnail: thumb,
      siteName: metaTag(html, "og:site_name") || fallback.siteName,
      description: (metaTag(html, "og:description") || metaTag(html, "description") || "").slice(0, 2000) || null,
    } satisfies Meta);
  } catch {
    return NextResponse.json(fallback);
  }
}
