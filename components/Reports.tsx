"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHILD_NAME, SUBJECTS, type Book, type MonthlyReport, type StudyLog, type SubjectKey } from "@/lib/types";

/* ───────── 도우미 ───────── */
const pad = (n: number) => String(n).padStart(2, "0");
const ymOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const ymLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${y}년 ${m}월`;
};
const daysIn = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};
const prevYm = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return ymOf(new Date(y, m - 2, 1));
};
const hm = (min: number) => {
  const h = Math.floor(min / 60),
    m = Math.round(min % 60);
  if (!h && !m) return "0분";
  return [h ? `${h}시간` : "", m ? `${m}분` : ""].filter(Boolean).join(" ");
};
const shortDate = (s: string) => s.slice(2).replace(/-/g, "-");
const minOf = (l: StudyLog | undefined, k: SubjectKey) => {
  const e = l?.subjects?.[k];
  return e && !e.skip ? e.min ?? 0 : 0;
};
const hasContent = (l?: StudyLog) =>
  !!l &&
  (!!l.memo?.trim() ||
    !!l.mom_book?.trim() ||
    Object.values(l.subjects ?? {}).some((e) => e && (e.skip || (e.min ?? 0) > 0 || !!e.text?.trim())));

/* 한 달 기록 모으기 */
function monthData(ym: string, logs: Record<string, StudyLog>) {
  const list = Object.values(logs)
    .filter((l) => l.log_date.startsWith(ym))
    .sort((a, b) => a.log_date.localeCompare(b.log_date));
  const subj = SUBJECTS.map((s) => {
    const items = list
      .map((l) => ({ date: l.log_date, min: minOf(l, s.key), text: l.subjects?.[s.key]?.text?.trim() ?? "" }))
      .filter((x) => x.min > 0 || x.text);
    return { ...s, total: items.reduce((a, x) => a + x.min, 0), days: items.filter((x) => x.min > 0).length, items };
  });
  const total = subj.reduce((a, s) => a + s.total, 0);
  const books = [...new Set(list.map((l) => l.mom_book?.trim()).filter(Boolean) as string[])];
  const memos = list.filter((l) => l.memo?.trim()).map((l) => ({ date: l.log_date, text: l.memo!.trim() }));
  const recorded = list.filter(hasContent).length;
  return { subj, total, avg: total / daysIn(ym), books, memos, recorded };
}

/* 그 달에 다 읽은 책 */
const bookLine = (b: Book) => `${b.level ? `[${b.level}] ` : ""}${b.title}${b.series ? `(${b.series})` : ""}`;
const finishedIn = (ym: string, books: Book[], lang: Book["lang"]) =>
  books
    .filter((b) => b.lang === lang && b.read_dates.some((d) => d.startsWith(ym)))
    .sort((a, b) => (a.read_dates.find((d) => d.startsWith(ym)) ?? "").localeCompare(b.read_dates.find((d) => d.startsWith(ym)) ?? ""));

/* 포트폴리오로 초안 만들기 — 기존 진행글과 같은 순서 */
function buildDraft(ym: string, logs: Record<string, StudyLog>, books: Book[]) {
  const [, m] = ym.split("-").map(Number);
  const last = daysIn(ym);
  const cur = monthData(ym, logs);
  const prev = monthData(prevYm(ym), logs);
  const cumulative = Object.values(logs).filter((l) => l.log_date <= `${ym}-${pad(last)}` && hasContent(l)).length;
  const lines: string[] = [];
  lines.push(`* ${m}월 ${last}일 : 기록 ${cumulative}일째`);
  lines.push(`* ${m}월 총 공부시간 : ${hm(cur.total)}(일 평균 ${hm(cur.avg)})`);
  if (prev.total > 0) {
    const diff = Math.round(cur.avg - prev.avg);
    lines.push(`* 일 평균 공부시간 전월대비 ${diff === 0 ? "변화 없음" : `${hm(Math.abs(diff))} ${diff > 0 ? "증" : "감"}`}`);
  }
  lines.push("");
  cur.subj.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.label}${s.total ? ` (총 ${hm(s.total)}, ${s.days}일)` : ""}`);
    lines.push("- ");
    const fin = s.key === "hangul" ? finishedIn(ym, books, "ko") : s.key === "engbook" ? finishedIn(ym, books, "en") : [];
    if (fin.length) {
      lines.push(`- 다 읽은 책 ${fin.length}권${fin.some((b) => b.pages) ? ` (${fin.reduce((a, b) => a + (b.pages ?? 0), 0).toLocaleString()}쪽)` : ""}`);
      fin.forEach((b) => lines.push(bookLine(b)));
    }
    lines.push("");
  });
  let n = cur.subj.length + 1;
  lines.push(`${n++}. 엄마독서`);
  if (cur.books.length) cur.books.forEach((b) => lines.push(`- ${b}`));
  else lines.push("- ");
  lines.push("");
  lines.push(`${n}. 노력할 점`);
  lines.push("- ");
  return lines.join("\n");
}

type View = { kind: "list" } | { kind: "new" } | { kind: "read"; id: string } | { kind: "edit"; id: string };
type SaveState = "idle" | "saving" | "saved" | "error";

export default function Reports({
  supabase,
  userId,
  logs,
  books,
  initialReports,
  today,
}: {
  supabase: SupabaseClient;
  userId: string;
  logs: Record<string, StudyLog>;
  books: Book[];
  initialReports: MonthlyReport[];
  today: string;
}) {
  const [reports, setReports] = useState<MonthlyReport[]>(initialReports);
  const [view, setView] = useState<View>({ kind: "list" });
  const [save, setSave] = useState<SaveState>("idle");
  const [ask, setAsk] = useState<"" | "redraft" | "delete">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(reports);
  latest.current = reports;
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // 새 글 기본 달: 지난달(아직 안 썼으면), 아니면 이번 달
  const thisYm = today.slice(0, 7);
  const lastYm = prevYm(thisYm);
  const [newYm, setNewYm] = useState(reports.some((r) => r.ym === lastYm) ? thisYm : lastYm);
  const [useDraft, setUseDraft] = useState(true);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setAsk("");
  }, [view]);

  const sorted = [...reports].sort((a, b) => b.ym.localeCompare(a.ym));
  const latestMeta = sorted[0];

  async function flush(id: string) {
    timer.current = undefined;
    const r = latest.current.find((x) => x.id === id);
    if (!r) return;
    setSave("saving");
    const { error } = await supabase.from("monthly_reports").upsert({
      id: r.id,
      user_id: userId,
      ym: r.ym,
      title: r.title.trim() || `${ymLabel(r.ym)} 진행글`,
      grade: r.grade?.trim() || null,
      course: r.course?.trim() || null,
      written_on: r.written_on,
      body: r.body,
      updated_at: new Date().toISOString(),
    });
    setSave(error ? "error" : timer.current ? "saving" : "saved");
  }
  function patch(id: string, p: Partial<MonthlyReport>) {
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    setSave("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(id), 700);
  }
  async function finish(id: string) {
    if (timer.current) {
      clearTimeout(timer.current);
      await flush(id);
    }
    setView({ kind: "read", id });
  }

  async function create() {
    const exists = reports.find((r) => r.ym === newYm);
    if (exists) return setView({ kind: "edit", id: exists.id });
    const r: MonthlyReport = {
      id: crypto.randomUUID(),
      ym: newYm,
      title: `${ymLabel(newYm)} 진행글`,
      grade: latestMeta?.grade ?? null,
      course: latestMeta?.course ?? null,
      written_on: today,
      body: useDraft ? buildDraft(newYm, logs, books) : "",
    };
    setReports((rs) => [...rs, r]);
    setView({ kind: "edit", id: r.id });
    latest.current = [...latest.current, r];
    await flush(r.id);
  }

  async function remove(r: MonthlyReport) {
    setReports((rs) => rs.filter((x) => x.id !== r.id));
    setView({ kind: "list" });
    const { error } = await supabase.from("monthly_reports").delete().eq("id", r.id);
    if (error) setReports((rs) => [...rs, r]);
  }

  /* 본문 커서 위치에 한 줄 넣기 */
  function insertLine(id: string, text: string) {
    const ta = bodyRef.current;
    const r = reports.find((x) => x.id === id);
    if (!r) return;
    const line = `- ${text.replace(/\s*\n\s*/g, " ")}`;
    const pos = ta && document.activeElement === ta ? ta.selectionStart : r.body.length;
    const before = r.body.slice(0, pos),
      after = r.body.slice(pos);
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    const next = before + lead + line + (after.startsWith("\n") ? "" : "\n") + after;
    patch(id, { body: next });
    requestAnimationFrame(() => {
      if (!ta) return;
      const c = (before + lead + line).length;
      ta.focus();
      ta.setSelectionRange(c, c);
    });
  }

  const saveText = { idle: "", saving: "저장 중…", saved: "저장됨", error: "저장 실패 · 인터넷 확인" }[save];

  /* ───── 목록 ───── */
  if (view.kind === "list")
    return (
      <section className="rp">
        <div className="rphd">
          <h2 className="sh">
            한달진행기록<span>{reports.length || ""}</span>
          </h2>
          <button className="pri" onClick={() => setView({ kind: "new" })}>
            + 새 진행글
          </button>
        </div>
        {sorted.length === 0 ? (
          <div className="empty">
            <b>아직 쓴 진행글이 없어요</b>
            한 달 동안의 포트폴리오를 바탕으로 첫 진행글을 써보세요. 예전에 써둔 글도 달을 골라 붙여넣을 수 있어요.
          </div>
        ) : (
          <ul className="rlist">
            {sorted.map((r) => (
              <li key={r.id}>
                <button onClick={() => setView({ kind: "read", id: r.id })}>
                  <span className="rt">{r.title}</span>
                  <span className="rm">
                    {[r.grade, r.course].filter(Boolean).join(" · ")}
                    <em>{shortDate(r.written_on)}</em>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );

  /* ───── 새 글 ───── */
  if (view.kind === "new") {
    const exists = reports.find((r) => r.ym === newYm);
    const md = monthData(newYm, logs);
    return (
      <section className="rp">
        <button className="back" onClick={() => setView({ kind: "list" })}>
          ← 목록
        </button>
        <div className="newbox">
          <h2>새 진행글</h2>
          <label className="fld">
            <span>몇 월 진행글인가요?</span>
            <input type="month" value={newYm} max={thisYm} onChange={(e) => e.target.value && setNewYm(e.target.value)} />
          </label>
          {exists ? (
            <p className="hint">{ymLabel(newYm)} 진행글은 이미 있어요. 열어서 이어서 쓸 수 있어요.</p>
          ) : (
            <>
              <p className="hint">
                {md.recorded
                  ? `${ymLabel(newYm)} 포트폴리오 기록 ${md.recorded}일 · 총 ${hm(md.total)}`
                  : `${ymLabel(newYm)}에는 포트폴리오 기록이 없어요. 예전 글을 옮겨 적을 때는 빈 글로 시작하세요.`}
              </p>
              <div className="choice">
                <button className={useDraft ? "on" : ""} aria-pressed={useDraft} onClick={() => setUseDraft(true)}>
                  <b>포트폴리오로 초안 채우기</b>
                  <span>총 공부시간·과목별 시간·엄마독서를 자동으로 넣어요</span>
                </button>
                <button className={!useDraft ? "on" : ""} aria-pressed={!useDraft} onClick={() => setUseDraft(false)}>
                  <b>빈 글로 시작</b>
                  <span>예전에 써둔 글을 붙여넣을 때</span>
                </button>
              </div>
            </>
          )}
          <button className="pri wide" onClick={create}>
            {exists ? "열어서 이어 쓰기" : "시작하기"}
          </button>
        </div>
      </section>
    );
  }

  const r = reports.find((x) => x.id === view.id);
  if (!r)
    return (
      <section className="rp">
        <button className="back" onClick={() => setView({ kind: "list" })}>
          ← 목록
        </button>
      </section>
    );

  /* ───── 읽기 ───── */
  if (view.kind === "read")
    return (
      <section className="rp">
        <button className="back" onClick={() => setView({ kind: "list" })}>
          ← 목록
        </button>
        <article className="post">
          <h2>{r.title}</h2>
          <p className="pm">
            {CHILD_NAME}
            {[r.grade, r.course].filter(Boolean).length ? ` · ${[r.grade, r.course].filter(Boolean).join(" · ")}` : ""} ·{" "}
            {r.written_on.replace(/-/g, ".")}
          </p>
          <div className="pb">{r.body || "아직 내용이 없어요."}</div>
        </article>
        <div className="pact">
          <button className="pri" onClick={() => setView({ kind: "edit", id: r.id })}>
            고치기
          </button>
          {ask === "delete" ? (
            <span className="askdel">
              정말 지울까요?
              <button className="del" onClick={() => remove(r)}>
                지우기
              </button>
              <button onClick={() => setAsk("")}>취소</button>
            </span>
          ) : (
            <button className="ghost" onClick={() => setAsk("delete")}>
              삭제
            </button>
          )}
        </div>
      </section>
    );

  /* ───── 쓰기 ───── */
  const md = monthData(r.ym, logs);
  const rows = Math.max(16, r.body.split("\n").length + 2);
  return (
    <section className="rp">
      <div className="edbar">
        <button className="back" onClick={() => finish(r.id)}>
          ← 다 썼어요
        </button>
        <span className={`saved ${save}`} role="status">
          {saveText}
        </span>
      </div>

      <div className="edmeta">
        <label className="fld">
          <span>제목</span>
          <input value={r.title} onChange={(e) => patch(r.id, { title: e.target.value.slice(0, 200) })} />
        </label>
        <div className="edrow">
          <label className="fld">
            <span>학년</span>
            <input value={r.grade ?? ""} placeholder="중2" onChange={(e) => patch(r.id, { grade: e.target.value.slice(0, 20) })} />
          </label>
          <label className="fld">
            <span>과정</span>
            <input value={r.course ?? ""} placeholder="심화1" onChange={(e) => patch(r.id, { course: e.target.value.slice(0, 20) })} />
          </label>
          <label className="fld">
            <span>작성일</span>
            <input type="date" value={r.written_on} onChange={(e) => e.target.value && patch(r.id, { written_on: e.target.value })} />
          </label>
        </div>
      </div>

      <label className="fld">
        <span className="bodyhd">
          본문
          {ask === "redraft" ? (
            <span className="askdel">
              지금 쓴 내용이 초안으로 바뀌어요.
              <button className="del" onClick={() => (patch(r.id, { body: buildDraft(r.ym, logs, books) }), setAsk(""))}>
                바꾸기
              </button>
              <button onClick={() => setAsk("")}>취소</button>
            </span>
          ) : (
            <button className="ghost sm" onClick={() => (r.body.trim() ? setAsk("redraft") : patch(r.id, { body: buildDraft(r.ym, logs, books) }))}>
              포트폴리오로 초안 채우기
            </button>
          )}
        </span>
        <textarea ref={bodyRef} className="body" rows={rows} value={r.body} onChange={(e) => patch(r.id, { body: e.target.value.slice(0, 50000) })} />
      </label>

      <details className="ref" open={md.recorded > 0}>
        <summary>
          {ymLabel(r.ym)} 기록 모아보기 <span>{md.recorded ? `기록 ${md.recorded}일 · 총 ${hm(md.total)}` : "기록 없음"}</span>
        </summary>
        <p className="hint">＋를 누르면 본문의 커서 위치에 그 내용이 한 줄로 들어가요.</p>
        <table className="tbl reft">
          <thead>
            <tr>
              <th>과목</th>
              <th>총 시간</th>
              <th>공부한 날</th>
            </tr>
          </thead>
          <tbody>
            {md.subj.map((s) => (
              <tr key={s.key}>
                <th>{s.label}</th>
                <td className="num">{s.total ? hm(s.total) : "–"}</td>
                <td className="num">{s.days ? `${s.days}일` : "–"}</td>
              </tr>
            ))}
            <tr className="total">
              <th>합계</th>
              <td className="num">{hm(md.total)}</td>
              <td className="num">일 평균 {hm(md.avg)}</td>
            </tr>
          </tbody>
        </table>
        {md.subj
          .filter((s) => s.items.some((x) => x.text))
          .map((s) => (
            <div key={s.key} className="refgrp">
              <h4>{s.label}</h4>
              <ul>
                {s.items
                  .filter((x) => x.text)
                  .map((x) => (
                    <li key={x.date}>
                      <button aria-label="본문에 넣기" onClick={() => insertLine(r.id, x.text)}>
                        ＋
                      </button>
                      <em>{Number(x.date.slice(8))}일</em>
                      {x.text}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        {(["ko", "en"] as const).map((lg) => {
          const fin = finishedIn(r.ym, books, lg);
          if (!fin.length) return null;
          return (
            <div key={lg} className="refgrp">
              <h4>다 읽은 {lg === "ko" ? "한글책" : "영어책"} {fin.length}권</h4>
              <ul>
                {fin.map((b) => (
                  <li key={b.id}>
                    <button aria-label="본문에 넣기" onClick={() => insertLine(r.id, bookLine(b))}>
                      ＋
                    </button>
                    {bookLine(b)}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {md.books.length > 0 && (
          <div className="refgrp">
            <h4>엄마독서</h4>
            <ul>
              {md.books.map((b) => (
                <li key={b}>
                  <button aria-label="본문에 넣기" onClick={() => insertLine(r.id, b)}>
                    ＋
                  </button>
                  {b}
                </li>
              ))}
            </ul>
          </div>
        )}
        {md.memos.length > 0 && (
          <div className="refgrp">
            <h4>메모</h4>
            <ul>
              {md.memos.map((x) => (
                <li key={x.date}>
                  <button aria-label="본문에 넣기" onClick={() => insertLine(r.id, x.text)}>
                    ＋
                  </button>
                  <em>{Number(x.date.slice(8))}일</em>
                  {x.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>
    </section>
  );
}
