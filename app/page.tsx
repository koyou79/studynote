import { redirect } from "next/navigation";
import { createClient, isConfigured } from "@/lib/supabase/server";
import StudyNote from "@/components/StudyNote";
import type { BestBook, Book, MonthlyReport, Scrap, StudyLog } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!isConfigured()) redirect("/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("study_logs")
    .select("id, log_date, subjects, memo, mom_book, updated_at")
    .order("log_date", { ascending: false })
    .limit(1000);
  const { data: reports } = await supabase
    .from("monthly_reports")
    .select("id, ym, title, grade, course, written_on, body, updated_at")
    .order("ym", { ascending: false });
  const { data: books } = await supabase
    .from("books")
    .select("id, lang, title, series, author, publisher, pages, level, isbn, cover_url, status, started_on, read_dates, rating, created_at, updated_at")
    .limit(5000);
  const { data: scraps } = await supabase
    .from("scraps")
    .select("id, title, source, url, body, category, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(3000);
  const { data: best } = await supabase
    .from("best_books")
    .select("id, grp, grp_order, rank, level, title, author, votes, en_level, en_title")
    .order("grp_order")
    .order("rank")
    .limit(5000);

  return (
    <StudyNote
      userId={user.id}
      email={user.email ?? ""}
      avatar={(user.user_metadata?.avatar_url as string | undefined) ?? null}
      name={(user.user_metadata?.full_name as string | undefined) ?? user.email ?? ""}
      initialLogs={(data ?? []) as StudyLog[]}
      initialReports={(reports ?? []) as MonthlyReport[]}
      initialBooks={(books ?? []) as Book[]}
      initialScraps={(scraps ?? []) as Scrap[]}
      initialBest={(best ?? []) as BestBook[]}
    />
  );
}
