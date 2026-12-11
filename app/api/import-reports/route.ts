import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import data from "./data.json";

// 예전 사이트 진행글 45편을 한 번 가져오기 위한 임시 주소 (가져온 뒤 삭제 예정)
const OWNER = "665af5a8-4372-47e9-99e1-a4b9620f7a9e";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, message: "먼저 앱에 로그인해주세요." }, { status: 401 });
  if (user.id !== OWNER) return NextResponse.json({ ok: false, message: "이 계정에는 가져올 글이 없어요." }, { status: 403 });

  const rows = (data as { ym: string; title: string; grade: string | null; course: string | null; written_on: string; body: string }[]).map((p) => ({
    user_id: user.id,
    ym: p.ym,
    title: p.title,
    grade: p.grade,
    course: p.course,
    written_on: p.written_on,
    body: p.body,
  }));
  const { data: inserted, error } = await supabase
    .from("monthly_reports")
    .upsert(rows, { onConflict: "user_id,ym", ignoreDuplicates: true })
    .select("ym");
  if (error) return NextResponse.json({ ok: false, message: "가져오지 못했어요: " + error.message }, { status: 500 });
  return NextResponse.json({
    ok: true,
    message: `진행글 ${inserted?.length ?? 0}편을 가져왔어요. (이미 있던 달은 건너뜀) 이제 앱으로 돌아가 한달진행기록을 확인해주세요.`,
  });
}
