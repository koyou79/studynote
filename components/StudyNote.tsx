"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CHILD_NAME, SUBJECTS, type BestBook, type Book, type MonthlyReport, type Scrap, type StudyLog, type SubjectEntry, type SubjectKey } from "@/lib/types";
import Reports from "@/components/Reports";
import Books from "@/components/Books";
import Scraps from "@/components/Scraps";
import BestBooks from "@/components/BestBooks";

/* ───────── 날짜 도우미 (기기 시간대 기준) ───────── */
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const WD = "일월화수목금토";
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

/* ───────── 시간 표시 ───────── */
const fmt = (min: number) => {
  if (!min) return "–";
  const h = Math.floor(min / 60),
    m = min % 60;
  return h ? `${h}h ${pad(m)}m` : `${m}m`;
};
const minOf = (e?: SubjectEntry) => (e && !e.skip ? e.min ?? 0 : 0);
const emptyLog = (date: string): StudyLog => ({ log_date: date, subjects: {}, memo: null, mom_book: null });
const hasContent = (l?: StudyLog) =>
  !!l &&
  (!!l.memo?.trim() ||
    !!l.mom_book?.trim() ||
    Object.values(l.subjects ?? {}).some((e) => e && (e.skip || (e.min ?? 0) > 0 || !!e.text?.trim())));

const ENG = SUBJECTS.filter((s) => s.english);
/* 지금 학년에 맞는 베스트 목록 (2026학년도 중2 기준, 3월에 학년이 바뀜) */
const currentGroup = (d: Date) => {
  const sy = d.getMonth() >= 2 ? d.getFullYear() : d.getFullYear() - 1;
  const g = sy - 2026 + 8; // 8 = 중2
  return g >= 9 ? "중3 이상" : g >= 7 ? "중등" : g >= 1 ? `초${g}` : "5~7세";
};
const NON = SUBJECTS.filter((s) => !s.english);

type SaveState = "idle" | "saving" | "saved" | "error";

export default function StudyNote({
  userId,
  email,
  avatar,
  name,
  initialLogs,
  initialReports,
  initialBooks,
  initialScraps,
  initialBest,
}: {
  userId: string;
  email: string;
  avatar: string | null;
  name: string;
  initialLogs: StudyLog[];
  initialReports: MonthlyReport[];
  initialBooks: Book[];
  initialScraps: Scrap[];
  initialBest: BestBook[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [logs, setLogs] = useState<Record<string, StudyLog>>(() =>
    Object.fromEntries(initialLogs.map((l) => [l.log_date, l]))
  );
  const [today, setToday] = useState<string>("");
  const [sel, setSel] = useState<string>("");
  const [month, setMonth] = useState<Date | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [me, setMe] = useState<{ x: number; y: number } | null>(null);
  const [tab, setTab] = useState<"portfolio" | "reports" | "books" | "scraps" | "best">("portfolio");
  const [books, setBooks] = useState<Book[]>(initialBooks);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const latest = useRef(logs);
  latest.current = logs;

  /* 오늘 날짜는 기기 시간 기준으로 (서버와 시간대가 달라도 정확하게) */
  useEffect(() => {
    const t = ymd(new Date());
    setToday(t);
    setSel(t);
    setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    try {
      const t = localStorage.getItem("sn-tab");
      if (t === "reports" || t === "books" || t === "scraps" || t === "best") setTab(t);
    } catch {}
  }, []);

  /* 다른 기기에서 고친 내용 반영 */
  useEffect(() => {
    const ch = supabase
      .channel("study-" + userId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "study_logs", filter: `user_id=eq.${userId}` },
        (p) => {
          const row = (p.eventType === "DELETE" ? p.old : p.new) as StudyLog;
          if (!row?.log_date || timers.current[row.log_date]) return; // 지금 고치는 중인 날짜는 내 화면 우선
          setLogs((ls) => {
            const n = { ...ls };
            if (p.eventType === "DELETE") delete n[row.log_date];
            else n[row.log_date] = row;
            return n;
          });
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, userId]);

  /* 자동 저장 (입력을 멈추고 0.7초 뒤) */
  const flush = useCallback(
    async (date: string) => {
      delete timers.current[date];
      const l = latest.current[date];
      if (!l) return;
      setSave("saving");
      const { error } = await supabase.from("study_logs").upsert(
        {
          user_id: userId,
          log_date: date,
          subjects: l.subjects,
          memo: l.memo,
          mom_book: l.mom_book,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,log_date" }
      );
      setSave(error ? "error" : Object.keys(timers.current).length ? "saving" : "saved");
    },
    [supabase, userId]
  );

  function edit(date: string, f: (l: StudyLog) => StudyLog) {
    setLogs((ls) => ({ ...ls, [date]: f(ls[date] ?? emptyLog(date)) }));
    setSave("saving");
    clearTimeout(timers.current[date]);
    timers.current[date] = setTimeout(() => flush(date), 700);
  }
  /* 읽은책목록 → 포트폴리오: 그 날 한글/영어책읽기에 시간 더하고 제목 적기 */
  function logReading(date: string, key: SubjectKey, min: number, line: string) {
    edit(date, (l) => {
      const e = l.subjects?.[key] ?? {};
      const text = e.text?.trim() ?? "";
      const nextText = text.includes(line) ? text : [text, line].filter(Boolean).join("\n");
      return {
        ...l,
        subjects: { ...l.subjects, [key]: { ...e, skip: false, min: (e.skip ? 0 : e.min ?? 0) + min || null, text: nextText } },
      };
    });
  }

  const editSubject = (key: SubjectKey, f: (e: SubjectEntry) => SubjectEntry) =>
    edit(sel, (l) => ({ ...l, subjects: { ...l.subjects, [key]: f(l.subjects?.[key] ?? {}) } }));

  /* 창을 닫기 전에 남은 저장 처리 */
  useEffect(() => {
    const h = () => Object.keys(timers.current).forEach((d) => flush(d));
    window.addEventListener("pagehide", h);
    return () => window.removeEventListener("pagehide", h);
  }, [flush]);

  useEffect(() => {
    if (!me) return;
    const close = () => setMe(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close);
    };
  }, [me]);

  if (!sel || !month) return <div className="app" />;

  const selDate = parse(sel);
  const log = logs[sel] ?? emptyLog(sel);
  const go = (d: Date) => {
    setSel(ymd(d));
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };

  /* ───── 달력 ───── */
  const first = month;
  const start = addDays(first, -first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const weeksNeeded = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
  const shown = cells.slice(0, weeksNeeded * 7);

  /* ───── 요약 숫자 ───── */
  const todayD = parse(today);
  const monthDays = Object.values(logs).filter((l) => {
    const d = parse(l.log_date);
    return d.getFullYear() === todayD.getFullYear() && d.getMonth() === todayD.getMonth() && hasContent(l);
  }).length;
  const weekStart = mondayOf(selDate);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekLogs = week.map((d) => logs[ymd(d)]);
  const subjMin = (l: StudyLog | undefined, k: SubjectKey) => minOf(l?.subjects?.[k]);
  const sumOf = (l: StudyLog | undefined, keys: readonly { key: SubjectKey }[]) => keys.reduce((a, s) => a + subjMin(l, s.key), 0);
  const thisWeekTotal = Array.from({ length: 7 }, (_, i) => logs[ymd(addDays(mondayOf(todayD), i))]).reduce(
    (a, l) => a + sumOf(l, SUBJECTS),
    0
  );
  // 일평균: 지난 주는 7일, 이번 주는 오늘까지 지난 날 수
  const elapsed = week.filter((d) => d <= todayD).length;

  /* ───── Today ───── */
  const todayTotal = sumOf(log, SUBJECTS);

  /* ───── Weekly 행 ───── */
  type Row = { label: string; kind: "s" | "sum" | "total"; vals: number[] };
  const subjRow = (k: SubjectKey, label: string): Row => ({ label, kind: "s", vals: weekLogs.map((l) => subjMin(l, k)) });
  const sumRow = (label: string, keys: readonly { key: SubjectKey }[], kind: Row["kind"]): Row => ({
    label,
    kind,
    vals: weekLogs.map((l) => sumOf(l, keys)),
  });
  const rows: Row[] = [
    ...ENG.map((s) => subjRow(s.key, s.label)),
    sumRow("영어 합계", ENG, "sum"),
    ...NON.map((s) => subjRow(s.key, s.label)),
    sumRow("영어 외 합계", NON, "sum"),
    sumRow("합계", SUBJECTS, "total"),
  ];

  const saveText = { idle: "", saving: "저장 중…", saved: "저장됨", error: "저장 실패 · 인터넷 확인" }[save];

  return (
    <div>
      <div className="app">
        <header className="hd">
          <div className="date">{`${todayD.getMonth() + 1}월 ${todayD.getDate()}일 ${WD[todayD.getDay()]}요일`}</div>
          <h1>학습노트</h1>
          <button
            className="who"
            aria-label="계정"
            onClick={(e) => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              setMe(me ? null : { x: Math.max(12, r.right - 220), y: r.bottom + 6 });
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : name.trim()[0] || "나"}
          </button>
          <p className="stat">
            <b className="kid">{CHILD_NAME}</b> · 이번 달 기록 <b>{monthDays}일</b> · 이번 주 공부 <b>{fmt(thisWeekTotal)}</b>
          </p>
        </header>

        <nav className="tabs" role="tablist">
          {(
            [
              ["portfolio", "포트폴리오"],
              ["reports", "한달진행기록"],
              ["books", "읽은책목록"],
              ["scraps", "스크랩"],
              ["best", "베스트한글책"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => {
                setTab(k);
                try {
                  localStorage.setItem("sn-tab", k);
                } catch {}
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === "reports" ? (
          <Reports supabase={supabase} userId={userId} logs={logs} books={books} initialReports={initialReports} today={today} />
        ) : tab === "best" ? (
          <BestBooks best={initialBest} books={books} defaultGrp={currentGroup(todayD)} />
        ) : tab === "scraps" ? (
          <Scraps supabase={supabase} userId={userId} initialScraps={initialScraps} />
        ) : tab === "books" ? (
          <Books supabase={supabase} userId={userId} books={books} setBooks={setBooks} today={today} onLog={logReading} />
        ) : (
        <>
        {/* 달력 */}
        <section className="cal" aria-label="달력">
          <div className="calhd">
            <button aria-label="이전 해" onClick={() => setMonth(new Date(month.getFullYear() - 1, month.getMonth(), 1))}>
              «
            </button>
            <button aria-label="이전 달" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              ‹
            </button>
            <b>
              {month.getFullYear()}년 {month.getMonth() + 1}월
            </b>
            <button aria-label="다음 달" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              ›
            </button>
            <button aria-label="다음 해" onClick={() => setMonth(new Date(month.getFullYear() + 1, month.getMonth(), 1))}>
              »
            </button>
          </div>
          <div className="grid">
            {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((w, i) => (
              <span key={w} className={`wd${i === 0 ? " sun" : i === 6 ? " sat" : ""}`}>
                {w}
              </span>
            ))}
            {shown.map((d) => {
              const k = ymd(d);
              const cls = [
                "day",
                d.getMonth() !== month.getMonth() ? "out" : "",
                d.getDay() === 0 ? "sun" : d.getDay() === 6 ? "sat" : "",
                hasContent(logs[k]) ? "has" : "",
                k === today ? "today" : "",
                k === sel ? "sel" : "",
              ].join(" ");
              return (
                <button key={k} className={cls} onClick={() => go(d)} aria-label={`${d.getMonth() + 1}월 ${d.getDate()}일`} aria-pressed={k === sel}>
                  <span>{d.getDate()}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 선택한 날짜 */}
        <div className="dayband">
          <button aria-label="전날" onClick={() => go(addDays(selDate, -1))}>
            ‹
          </button>
          <h2>
            {selDate.getMonth() + 1}월 {selDate.getDate()}일 ({WD[selDate.getDay()]})
          </h2>
          <button aria-label="다음날" onClick={() => go(addDays(selDate, 1))}>
            ›
          </button>
          {sel !== today && (
            <button className="totoday" onClick={() => go(todayD)}>
              오늘
            </button>
          )}
          <span className={`saved ${save}`} role="status">
            {saveText}
          </span>
        </div>

        {/* 과목 */}
        <section className="subjects">
          {SUBJECTS.map((s) => {
            const e = log.subjects?.[s.key] ?? {};
            const min = e.min ?? 0;
            const h = Math.floor(min / 60),
              m = min % 60;
            const setMin = (v: number) => editSubject(s.key, (x) => ({ ...x, min: Math.max(0, Math.min(24 * 60, v)) || null, skip: false }));
            return (
              <div key={s.key} className={`subj${e.skip ? " skip" : ""}`}>
                <div className="subjhd">
                  <h3>{s.label}</h3>
                  <div className="time">
                    <label>
                      <input
                        inputMode="numeric"
                        value={min ? String(h) : ""}
                        placeholder="0"
                        aria-label={`${s.label} 시간`}
                        onChange={(ev) => setMin((parseInt(ev.target.value.replace(/\D/g, "")) || 0) * 60 + m)}
                      />
                      시간
                    </label>
                    <label>
                      <input
                        inputMode="numeric"
                        value={min ? String(m) : ""}
                        placeholder="0"
                        aria-label={`${s.label} 분`}
                        onChange={(ev) => setMin(h * 60 + Math.min(59, parseInt(ev.target.value.replace(/\D/g, "")) || 0))}
                      />
                      분
                    </label>
                  </div>
                  <div className="quick">
                    {[5, 15, 30, 60].map((q) => (
                      <button key={q} onClick={() => setMin(min + q)}>
                        +{q === 60 ? "1시간" : `${q}분`}
                      </button>
                    ))}
                    <button
                      className={e.skip ? "on" : ""}
                      aria-pressed={!!e.skip}
                      onClick={() => editSubject(s.key, (x) => ({ ...x, skip: !x.skip, min: x.skip ? x.min : null }))}
                    >
                      안함
                    </button>
                    <button className="reset" onClick={() => editSubject(s.key, (x) => ({ ...x, min: null, skip: false }))}>
                      정정
                    </button>
                  </div>
                </div>
                <textarea
                  value={e.text ?? ""}
                  placeholder={e.skip ? "오늘은 안 했어요" : `${s.label} 내용을 적어주세요`}
                  rows={3}
                  onChange={(ev) => editSubject(s.key, (x) => ({ ...x, text: ev.target.value.slice(0, 5000) }))}
                />
              </div>
            );
          })}
        </section>

        <section className="extra">
          <label className="fld">
            <span>메모</span>
            <textarea
              value={log.memo ?? ""}
              rows={4}
              placeholder="오늘 있었던 일, 칭찬할 점, 다음에 챙길 것"
              onChange={(ev) => edit(sel, (l) => ({ ...l, memo: ev.target.value.slice(0, 20000) || null }))}
            />
          </label>
          <label className="fld mom">
            <span>엄마독서</span>
            <input
              value={log.mom_book ?? ""}
              placeholder="오늘 엄마가 읽은 책 제목"
              onChange={(ev) => edit(sel, (l) => ({ ...l, mom_book: ev.target.value.slice(0, 500) || null }))}
            />
          </label>
        </section>

        {/* Today 결과분석 */}
        <section className="an">
          <h2 className="sh">
            Today 결과분석<span>{selDate.getMonth() + 1}.{selDate.getDate()} ({WD[selDate.getDay()]})</span>
          </h2>
          <table className="tbl today">
            <thead>
              <tr>
                <th>과목</th>
                <th>진행시간</th>
                <th>비중</th>
              </tr>
            </thead>
            <tbody>
              {SUBJECTS.map((s) => {
                const e = log.subjects?.[s.key];
                const v = minOf(e);
                return (
                  <tr key={s.key}>
                    <th>{s.label}</th>
                    <td className="num">{e?.skip ? <span className="skiptag">안함</span> : fmt(v)}</td>
                    <td>
                      <div className="bar">
                        <i style={{ width: todayTotal ? `${(v / todayTotal) * 100}%` : 0 }} />
                        <em>{todayTotal && v ? `${Math.round((v / todayTotal) * 100)}%` : ""}</em>
                      </div>
                    </td>
                  </tr>
                );
              })}
              <tr className="total">
                <th>합계</th>
                <td className="num">{fmt(todayTotal)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </section>

        {/* Weekly 결과분석 */}
        <section className="an">
          <h2 className="sh">
            Weekly 결과분석
            <span>
              {week[0].getMonth() + 1}.{week[0].getDate()} ~ {week[6].getMonth() + 1}.{week[6].getDate()}
            </span>
          </h2>
          <div className="scroll">
            <table className="tbl weekly">
              <thead>
                <tr>
                  <th className="lab" />
                  {week.map((d) => {
                    const k = ymd(d);
                    return (
                      <th key={k} className={`${k === sel ? "cur" : ""}${d.getDay() === 0 ? " sun" : d.getDay() === 6 ? " sat" : ""}`}>
                        <button onClick={() => go(d)}>
                          {d.getMonth() + 1}.{d.getDate()}
                          <br />
                          {WD[d.getDay()]}
                        </button>
                      </th>
                    );
                  })}
                  <th className="agg">주간 합계</th>
                  <th className="agg">일평균</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const total = r.vals.reduce((a, b) => a + b, 0);
                  return (
                    <tr key={r.label} className={r.kind}>
                      <th className="lab">{r.label}</th>
                      {r.vals.map((v, i) => (
                        <td key={i} className={`num${ymd(week[i]) === sel ? " cur" : ""}`}>
                          {fmt(v)}
                        </td>
                      ))}
                      <td className="num agg">{fmt(total)}</td>
                      <td className="num agg">{elapsed ? fmt(Math.round(total / elapsed)) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="foot">* 일평균은 지난 주는 7일, 이번 주는 오늘까지 지난 날 수로 나눠요.</p>
        </section>
        </>
        )}
      </div>

      {me && (
        <div className="menu" style={{ left: me.x, top: me.y }} onClick={(e) => e.stopPropagation()}>
          <div className="who-mail">{email}</div>
          <hr />
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.href = "/login";
            }}
          >
            로그아웃
          </button>
        </div>
      )}
    </div>
  );
}
