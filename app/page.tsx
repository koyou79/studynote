import { redirect } from "next/navigation";
import { createClient, isConfigured } from "@/lib/supabase/server";
import StudyNote from "@/components/StudyNote";
import type { BestBook, Book, MonthlyReport, Scrap, StudyLog } from "@/lib/types";

export const dynamic = "force-dynamic";

/* Supabase는 한 번에 최대 1,000줄만 주므로 1,000줄씩 나눠서 끝까지 가져오기 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAll<T>(make: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error || !data?.length) break;
    out.push(...(data as T[]));
    if (data.length < 1000) break;
  }
  return out;
}

export default async function Home() {
  if (!isConfigured()) redirect("/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [data, reports, books, scraps, best] = await Promise.all([
    fetchAll<StudyLog>(() => supabase.from("study_logs").select("id, log_date, subjects, memo, mom_book, updated_at").order("log_date", { ascending: false })),
    fetchAll<MonthlyReport>(() => supabase.from("monthly_reports").select("id, ym, title, grade, course, written_on, body, updated_at").order("ym", { ascending: false })),
    fetchAll<Book>(() => supabase.from("books").select("id, lang, title, series, author, publisher, pages, level, isbn, cover_url, status, started_on, read_dates, rating, created_at, updated_at").order("created_at")),
    fetchAll<Scrap>(() => supabase.from("scraps").select("id, title, source, url, body, category, created_at, updated_at").order("created_at", { ascending: false })),
    fetchAll<BestBook>(() => supabase.from("best_books").select("id, grp, grp_order, rank, level, title, author, votes, en_level, en_title").order("grp_order").order("rank")),
  ]);

  return (
    <StudyNote
      userId={user.id}
      email={user.email ?? ""}
      avatar={(user.user_metadata?.avatar_url as string | undefined) ?? null}
      name={(user.user_metadata?.full_name as string | undefined) ?? user.email ?? ""}
      initialLogs={data}
      initialReports={reports}
      initialBooks={books}
      initialScraps={scraps}
      initialBest={best}
    />
  );
}
