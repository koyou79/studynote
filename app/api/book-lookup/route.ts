import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { BookHit } from "@/lib/types";

export const runtime = "nodejs";

const problems: string[] = [];
async function get(name: string, url: string, headers: Record<string, string> = {}, ms = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers, next: { revalidate: 3600 } });
    if (!r.ok) {
      console.warn(`[book-lookup] ${name} HTTP ${r.status}`, (await r.text()).slice(0, 300));
      problems.push(`${name}:${r.status}`);
      return null;
    }
    return await r.json();
  } catch (e) {
    console.warn(`[book-lookup] ${name} failed`, String(e));
    problems.push(`${name}:error`);
    return null;
  } finally {
    clearTimeout(t);
  }
}

const https = (u?: string | null) => (u ? u.replace(/^http:/, "https:") : null);

// 키 없이 쓰는 책 검색: Google 도서 + (영어책) Open Library
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim().slice(0, 200);
  const lang = sp.get("lang") === "en" ? "en" : "ko";
  if (!q) return NextResponse.json({ results: [] });

  problems.length = 0;
  const isIsbn = /^[\d-]{10,17}$/.test(q);
  const gq = isIsbn ? `isbn:${q.replace(/-/g, "")}` : q;
  const gkey = process.env.GOOGLE_BOOKS_API_KEY;
  const kakao = process.env.KAKAO_REST_API_KEY;
  const [k, g, ol] = await Promise.all([
    kakao
      ? get("kakao", `https://dapi.kakao.com/v3/search/book?size=20&query=${encodeURIComponent(q)}${isIsbn ? "&target=isbn" : ""}`, {
          Authorization: `KakaoAK ${kakao}`,
        })
      : Promise.resolve(null),
    get(
      "google",
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(gq)}&maxResults=20&printType=books${isIsbn || lang === "ko" ? "" : `&langRestrict=${lang}`}${gkey ? `&key=${gkey}` : ""}`
    ),
    lang === "en"
      ? get(
          "openlibrary",
          `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=12&fields=title,author_name,publisher,number_of_pages_median,isbn,cover_i`
        )
      : Promise.resolve(null),
  ]);

  const out: BookHit[] = [];
  for (const d of k?.documents ?? []) {
    out.push({
      title: String(d.title ?? "").slice(0, 300),
      author: (d.authors ?? []).join(", ") || null,
      publisher: d.publisher || null,
      pages: null,
      isbn: String(d.isbn ?? "").split(" ").filter(Boolean).pop() ?? null,
      cover: https(d.thumbnail) || null,
      source: "kakao",
    });
  }
  for (const it of g?.items ?? []) {
    const v = it.volumeInfo ?? {};
    const ids: { type: string; identifier: string }[] = v.industryIdentifiers ?? [];
    const isbn = ids.find((x) => x.type === "ISBN_13")?.identifier ?? ids.find((x) => x.type === "ISBN_10")?.identifier ?? null;
    const thumb = https(v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail);
    out.push({
      title: [v.title, v.subtitle].filter(Boolean).join(": ").slice(0, 300),
      author: (v.authors ?? []).join(", ") || null,
      publisher: v.publisher ?? null,
      pages: typeof v.pageCount === "number" && v.pageCount > 0 ? v.pageCount : null,
      isbn,
      cover: thumb ? thumb.replace("&edge=curl", "") : null,
      source: "google",
    });
  }
  for (const d of ol?.docs ?? []) {
    out.push({
      title: String(d.title ?? "").slice(0, 300),
      author: (d.author_name ?? []).slice(0, 3).join(", ") || null,
      publisher: d.publisher?.[0] ?? null,
      pages: d.number_of_pages_median ?? null,
      isbn: d.isbn?.find((x: string) => x.length === 13) ?? d.isbn?.[0] ?? null,
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
      source: "openlibrary",
    });
  }

  // 같은 책 합치기(제목+작가), 표지 있는 것 먼저
  const seen = new Map<string, BookHit>();
  for (const b of out) {
    if (!b.title) continue;
    const k = (b.title + "|" + (b.author ?? "")).toLowerCase().replace(/\s+/g, "");
    const prev = seen.get(k);
    if (!prev) seen.set(k, b);
    else {
      prev.cover ??= b.cover;
      prev.pages ??= b.pages;
      prev.publisher ??= b.publisher;
      prev.isbn ??= b.isbn;
    }
  }
  const results = [...seen.values()].sort((a, b) => Number(!a.cover) - Number(!b.cover)).slice(0, 24);
  console.info(`[book-lookup] lang=${lang} q="${q}" results=${results.length} problems=${problems.join(",") || "none"}`);
  return NextResponse.json({ results, problems: [...problems] });
}
