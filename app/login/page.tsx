import { isConfigured } from "@/lib/supabase/server";
import LoginButton from "./LoginButton";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="login">
      <div className="box">
        <div className="mark" aria-hidden />
        <h1>학습노트</h1>
        <p>아이의 하루 공부를 기록하고,
          <br />한 주를 한눈에 확인하세요.</p>
        {isConfigured() ? (
          <LoginButton />
        ) : (
          <div className="setup">
            아직 Supabase가 연결되지 않았어요. Vercel 환경 변수에 <code>NEXT_PUBLIC_SUPABASE_URL</code>과{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>를 넣고 다시 배포해주세요.
          </div>
        )}
        {error && <div className="err">로그인하지 못했어요. 다시 시도해주세요.</div>}
        <nav className="legal">
          <a href="/privacy">개인정보처리방침</a>
          <span aria-hidden>·</span>
          <a href="/terms">서비스 이용약관</a>
        </nav>
      </div>
    </main>
  );
}
