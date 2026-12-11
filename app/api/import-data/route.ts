import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import data from "./data.json";

// 베스트한글책 목록과 예전 읽은책 엑셀을 한 번 가져오기 위한 임시 주소 (가져온 뒤 삭제 예정)
export const maxDuration = 60;
const OWNER = "665af5a8-4372-47e9-99e1-a4b9620f7a9e";

type BestRow = { grp: string; grp_order: number; rank: number; level: string | null; title: string; author: string | null; votes: number | null; en_level: string | null; en_title: string | null };
type XlBook = { title: string; level: string | null; series: string | null; author: string | null; publisher: string | null; pages: number | null; date: string | null; count: number; rating: number | null };

const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}]/gu, "");

async function findCover(b: XlBook, key: string) {
  try {
    const q = `${b.title} ${b.author ?? ""}`.trim();
    const r = await fetch(`https://dapi.kakao.com/v3/search/book?size=10&query=${encodeURIComponent(q)}`, {
      headers: { Authorization: `KakaoAK ${key}` },
    });
    if (!r.ok) return null;
    const j = await r.json();
    const docs: { title: string; thumbnail: string; isbn: string; publisher: string }[] = j.documents ?? [];
    const t = norm(b.title.replace(/\(.*?\)/g, ""));
    const hit =
      docs.find((d) => d.thumbnail && norm(d.title).includes(t) && (!b.publisher || d.publisher === b.publisher)) ??
      docs.find((d) => d.thumbnail && norm(d.title).includes(t)) ??
      null;
    if (!hit) return null;
    return { cover: hit.thumbnail.replace(/^http:/, "https:"), isbn: hit.isbn.split(" ").filter(Boolean).pop() ?? null };
  } catch {
    return null;
  }
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, message: "먼저 앱에 로그인해주세요." }, { status: 401 });
  if (user.id !== OWNER) return NextResponse.json({ ok: false, message: "이 계정에는 가져올 내용이 없어요." }, { status: 403 });

  const { best, books } = data as { best: BestRow[]; books: XlBook[] };

  // 1) 베스트한글책
  const bestRows = best.map((b) => ({ ...b, user_id: user.id }));
  let bestCount = 0;
  for (let i = 0; i < bestRows.length; i += 500) {
    const { data: ins, error } = await supabase
      .from("best_books")
      .upsert(bestRows.slice(i, i + 500), { onConflict: "user_id,grp,rank", ignoreDuplicates: true })
      .select("id");
    if (error) return NextResponse.json({ ok: false, message: "베스트한글책을 넣지 못했어요: " + error.message }, { status: 500 });
    bestCount += ins?.length ?? 0;
  }

  // 2) 읽은책 (이미 같은 제목·같은 읽은날짜가 있으면 건너뜀)
  const { data: existing } = await supabase.from("books").select("title, read_dates").eq("lang", "ko");
  const seen = new Set((existing ?? []).flatMap((e: { title: string; read_dates: string[] }) => e.read_dates.map((d) => norm(e.title) + d)));
  const todo = books.filter((b) => !(b.date && seen.has(norm(b.title) + b.date)));
  const key = process.env.KAKAO_REST_API_KEY;
  const covers = key ? await Promise.all(todo.map((b) => findCover(b, key))) : todo.map(() => null);
  const bookRows = todo.map((b, i) => ({
    user_id: user.id,
    lang: "ko",
    title: b.title,
    level: b.level,
    series: b.series,
    author: b.author,
    publisher: b.publisher,
    pages: b.pages,
    isbn: covers[i]?.isbn ?? null,
    cover_url: covers[i]?.cover ?? null,
    status: b.date ? "done" : "reading",
    read_dates: b.date ? Array.from({ length: Math.max(1, b.count) }, () => b.date) : [],
    rating: b.rating,
  }));
  let bookCount = 0;
  if (bookRows.length) {
    const { data: ins, error } = await supabase.from("books").insert(bookRows).select("id");
    if (error) return NextResponse.json({ ok: false, message: "읽은책을 넣지 못했어요: " + error.message }, { status: 500 });
    bookCount = ins?.length ?? 0;
  }

  return NextResponse.json({
    ok: true,
    message: `베스트한글책 ${bestCount}권, 읽은책 ${bookCount}권(표지 ${covers.filter(Boolean).length}권)을 가져왔어요. 앱으로 돌아가 확인해주세요.`,
  });
}
