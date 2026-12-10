import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Vercel 크론이 하루 한 번 이 주소를 불러 Supabase 데이터베이스를 가볍게 조회합니다.
// 무료 프로젝트가 활동 부족으로 일시 정지되지 않게 하려는 용도예요.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, reason: "not configured" }, { status: 500 });

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  // 로그인하지 않은 요청이라 보안 규칙 때문에 항목은 0개로 나오지만, 데이터베이스 조회는 실제로 실행돼요.
  const { error } = await supabase.from("study_logs").select("id", { head: true, count: "exact" }).limit(1);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
