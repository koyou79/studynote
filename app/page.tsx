import { redirect } from "next/navigation";
import { createClient, isConfigured } from "@/lib/supabase/server";
import StudyNote from "@/components/StudyNote";
import type { StudyLog } from "@/lib/types";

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

  return (
    <StudyNote
      userId={user.id}
      email={user.email ?? ""}
      avatar={(user.user_metadata?.avatar_url as string | undefined) ?? null}
      name={(user.user_metadata?.full_name as string | undefined) ?? user.email ?? ""}
      initialLogs={(data ?? []) as StudyLog[]}
    />
  );
}
