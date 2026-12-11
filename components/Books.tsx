"use client";

import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Book, BookHit, BookLang, BookStatus, SubjectKey } from "@/lib/types";

const LANGS: { id: BookLang; label: string }[] = [
  { id: "ko", label: "한글책" },
  { id: "en", label: "영어책" },
];
const SORTS = [
  ["level", "단계순"],
  ["title", "책제목순"],
  ["series", "시리즈순"],
  ["author", "작가순"],
  ["publisher", "출판사순"],
  ["pages", "쪽수순"],
  ["date", "읽은날짜순"],
  ["count", "횟수순"],
  ["rating", "평가순"],
] as const;
type SortKey = (typeof SORTS)[number][0];
const STATUS: { id: BookStatus; label: string }[] = [
  { id: "done", label: "다 읽음" },
  { id: "reading", label: "읽는 중" },
  { id: "stopped", label: "중지" },
];

const short = (d: string | null | undefined) => (d ? d.slice(2) : "");
const lastRead = (b: Book) => [...(b.read_dates ?? [])].sort().at(-1) ?? null;
const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}]/gu, "");
const levelNum = (l: string | null) => {
  const m = l?.match(/\d+/);
  return m ? Number(m[0]) : l ? 999 : 1000;
};

/* 휴대폰 사진을 표지 크기로 줄여 JPEG로 */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const max = 520;
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej()), "image/jpeg", 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Cover({ src, title, big }: { src: string | null; title: string; big?: boolean }) {
  const [bad, setBad] = useState(false);
  if (src && !bad)
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`bcv${big ? " big" : ""}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return <div className={`bcv ph${big ? " big" : ""}`}>{title.trim()[0] ?? "책"}</div>;
}

const Stars = ({ n }: { n: number | null }) => (
  <span className="bstars" aria-label={n ? `${n}점` : "평가 없음"}>
    {n ? "★".repeat(n) : <span className="dim">–</span>}
  </span>
);

type Draft = Book & { _new?: boolean };
type LogDraft = { on: boolean; date: string; min: number };

export default function Books({
  supabase,
  userId,
  books,
  setBooks,
  today,
  onLog,
}: {
  supabase: SupabaseClient;
  userId: string;
  books: Book[];
  setBooks: React.Dispatch<React.SetStateAction<Book[]>>;
  today: string;
  onLog: (date: string, key: SubjectKey, min: number, line: string) => void;
}) {
  const [lang, setLang] = useState<BookLang>("ko");
  const [view, setView] = useState<"input" | "list">("list");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<BookHit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [sort, setSort] = useState<SortKey>("date");
  const [level, setLevel] = useState<string>("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [lg, setLg] = useState<LogDraft>({ on: true, date: today, min: 0 });
  const [toast, setToast] = useState("");
  const open = (d: Draft, logOn: boolean, date?: string) => {
    setDraft(d);
    setAsk(false);
    setLg({ on: logOn, date: date ?? today, min: 0 });
  };

  const mine = books.filter((b) => b.lang === lang);
  const reading = mine.filter((b) => b.status === "reading");
  const owned = new Set(mine.map((b) => norm(b.title)));
  const lab = LANGS.find((l) => l.id === lang)!.label;

  /* ───── 저장 ───── */
  async function persist(b: Book) {
    const row = {
      id: b.id,
      user_id: userId,
      lang: b.lang,
      title: b.title.trim().slice(0, 300),
      series: b.series?.trim() || null,
      author: b.author?.trim() || null,
      publisher: b.publisher?.trim() || null,
      pages: b.pages && b.pages > 0 ? Math.round(b.pages) : null,
      level: b.level?.trim().toUpperCase() || null,
      isbn: b.isbn || null,
      cover_url: b.cover_url || null,
      status: b.status,
      started_on: b.started_on,
      read_dates: [...new Set(b.read_dates)].sort(),
      rating: b.rating,
      updated_at: new Date().toISOString(),
    };
    const prev = books;
    setBooks((bs) => (bs.some((x) => x.id === b.id) ? bs.map((x) => (x.id === b.id ? { ...x, ...row } : x)) : [...bs, row]));
    const { error } = await supabase.from("books").upsert(row);
    if (error) {
      setBooks(prev);
      setErr("저장하지 못했어요. 인터넷 연결을 확인해주세요.");
      return false;
    }
    setErr("");
    return true;
  }

  async function removeBook(b: Book) {
    setBooks((bs) => bs.filter((x) => x.id !== b.id));
    setDraft(null);
    const { error } = await supabase.from("books").delete().eq("id", b.id);
    if (error) setBooks((bs) => [...bs, b]);
  }

  const blank = (p: Partial<Book> = {}): Draft => ({
    id: crypto.randomUUID(),
    lang,
    title: "",
    series: null,
    author: null,
    publisher: null,
    pages: null,
    level: null,
    isbn: null,
    cover_url: null,
    status: "done",
    started_on: null,
    read_dates: [today],
    rating: null,
    _new: true,
    ...p,
  });

  /* ───── 검색 ───── */
  async function search(e: React.FormEvent) {
    e.preventDefault();
    const s = q.trim();
    if (!s) return;
    setSearching(true);
    setHits(null);
    try {
      const r = await fetch(`/api/book-lookup?lang=${lang}&q=${encodeURIComponent(s)}`);
      const j = await r.json();
      setHits(j.results ?? []);
      setFailed(!(j.results ?? []).length && (j.problems ?? []).length > 0);
    } catch {
      setHits([]);
      setFailed(true);
    } finally {
      setSearching(false);
    }
  }

  async function upload(file: File) {
    if (!draft) return;
    setBusy(true);
    try {
      const blob = await shrink(file);
      const path = `${userId}/${draft.id}-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("book-covers").upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("book-covers").getPublicUrl(path);
      setDraft((d) => (d ? { ...d, cover_url: data.publicUrl } : d));
    } catch {
      setErr("사진을 올리지 못했어요. 다른 사진으로 해보세요.");
    } finally {
      setBusy(false);
    }
  }

  /* ───── 목록 정렬 ───── */
  const levels = [...new Set(mine.map((b) => b.level).filter(Boolean) as string[])].sort((a, b) => levelNum(a) - levelNum(b));
  const listed = mine
    .filter((b) => !level || b.level === level)
    .sort((a, b) => {
      const s = (x?: string | null, y?: string | null) => (x ?? "￿").localeCompare(y ?? "￿", "ko");
      const byDate = () => {
        const da = a.status === "reading" ? "9999" : lastRead(a) ?? a.started_on ?? "0000";
        const db = b.status === "reading" ? "9999" : lastRead(b) ?? b.started_on ?? "0000";
        return db.localeCompare(da);
      };
      switch (sort) {
        case "level":
          return levelNum(a.level) - levelNum(b.level) || byDate();
        case "title":
          return s(a.title, b.title);
        case "series":
          return s(a.series, b.series) || s(a.title, b.title);
        case "author":
          return s(a.author, b.author);
        case "publisher":
          return s(a.publisher, b.publisher);
        case "pages":
          return (b.pages ?? -1) - (a.pages ?? -1);
        case "count":
          return b.read_dates.length - a.read_dates.length || byDate();
        case "rating":
          return (b.rating ?? 0) - (a.rating ?? 0) || byDate();
        default:
          return byDate();
      }
    });
  const doneBooks = mine.filter((b) => b.read_dates.length > 0);
  const firstDate = doneBooks.flatMap((b) => b.read_dates).sort()[0];
  const totalPages = doneBooks.reduce((a, b) => a + (b.pages ?? 0) * b.read_dates.length, 0);

  const dateCell = (b: Book) =>
    b.status === "reading" ? <span className="st reading">읽는중</span> : b.status === "stopped" ? <span className="st stopped">중지</span> : short(lastRead(b));

  return (
    <section className="bk">
      <div className="bktabs" role="tablist">
        {LANGS.map((l) => (
          <button
            key={l.id}
            role="tab"
            aria-selected={lang === l.id}
            onClick={() => {
              setLang(l.id);
              setHits(null);
              setLevel("");
            }}
          >
            {l.label}
            <sup>{books.filter((b) => b.lang === l.id && b.read_dates.length).length || ""}</sup>
          </button>
        ))}
      </div>
      <div className="bksub">
        <button className={view === "input" ? "on" : ""} onClick={() => setView("input")}>
          읽은책 입력
        </button>
        <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>
          읽은책 목록
        </button>
      </div>
      {err && <p className="bkerr">{err}</p>}

      {view === "input" ? (
        <>
          <form className="bksearch" onSubmit={search}>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={lang === "ko" ? "책 제목, 작가, 출판사 또는 ISBN" : "Title, author or ISBN"}
              aria-label={`${lab} 검색`}
              enterKeyHint="search"
            />
            <button className="pri" type="submit" disabled={searching}>
              {searching ? "찾는 중…" : `${lab} 검색`}
            </button>
          </form>

          <div className="readingbox">
            <h3>
              읽는 중 <span>다 읽으면 「다 읽음」을 눌러주세요</span>
            </h3>
            {reading.length === 0 ? (
              <p className="none">지금 읽는 {lab}이 없어요.</p>
            ) : (
              <ul>
                {reading.map((b) => (
                  <li key={b.id}>
                    <button className="rinfo" onClick={() => open({ ...b }, false)}>
                      <Cover src={b.cover_url} title={b.title} />
                      <span>
                        {b.level && <em className="lv">{b.level}</em>}
                        <b>{b.title}</b>
                        {b.series && <small> ({b.series})</small>}
                        <i>{[b.author, b.publisher, b.started_on && `${short(b.started_on)} 시작`].filter(Boolean).join(" · ")}</i>
                      </span>
                    </button>
                    <div className="racts">
                      <button className="ghost sm" onClick={() => open({ ...b }, true)}>
                        시간 기록
                      </button>
                      <button className="pri sm" onClick={() => persist({ ...b, status: "done", read_dates: [...b.read_dates, today] })}>
                        다 읽음
                      </button>
                      <button className="ghost sm" onClick={() => persist({ ...b, status: "stopped" })}>
                        중지
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {hits !== null && (
            <div className="hits">
              <div className="hitshd">
                <h3>검색 결과 {hits.length}권</h3>
                <button className="ghost sm" onClick={() => open(blank({ title: q.trim() }), true)}>
                  찾는 책이 없으면 직접 입력
                </button>
              </div>
              {hits.length === 0 ? (
                <p className="none">
                  {failed
                    ? "책 검색 서비스가 지금 응답하지 않았어요. 잠시 뒤 다시 검색하거나, 직접 입력해서 표지 사진을 올려주세요."
                    : "찾지 못했어요. 제목을 짧게 하거나, 직접 입력해서 표지 사진을 올려주세요."}
                </p>
              ) : (
                <ul>
                  {hits.map((h, i) => (
                    <li key={i}>
                      <button
                        onClick={() =>
                          open(blank({ title: h.title, author: h.author, publisher: h.publisher, pages: h.pages, isbn: h.isbn, cover_url: h.cover }), true)
                        }
                      >
                        <Cover src={h.cover} title={h.title} />
                        <span>
                          <b>{h.title}</b>
                          <i>{[h.author, h.publisher, h.pages && `${h.pages}쪽`].filter(Boolean).join(" · ")}</i>
                        </span>
                        {owned.has(norm(h.title)) ? <em className="owned">읽은 책</em> : <em className="addtag">＋ 담기</em>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="bkhelp">
            <p>
              · <b>읽은책 입력</b>: 책제목, 작가, 출판사를 넣어 검색 → 입력하려는 책을 눌러 담기 (ISBN 숫자로도 검색돼요)
            </p>
            <p>· 검색에 없는 책은 <b>직접 입력</b>에서 표지를 사진으로 찍어 올릴 수 있어요.</p>
            <p>· 「읽는 중」으로 담은 책은 다 읽어야 쪽수·권수에 들어가요.</p>
            <button className="ghost sm" onClick={() => open(blank(), true)}>
              ＋ 직접 입력
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="bkintro">
            {firstDate ? (
              <>
                {firstDate.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일")}부터 지금까지 읽은 {lab} <b>{doneBooks.length}권</b> · 총{" "}
                <b>{totalPages.toLocaleString()}쪽</b>
              </>
            ) : (
              <>아직 다 읽은 {lab}이 없어요. 「읽은책 입력」에서 담아보세요.</>
            )}
          </p>
          <div className="chips2">
            {SORTS.map(([k, label]) => (
              <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>
                {label}
              </button>
            ))}
          </div>
          {levels.length > 0 && (
            <div className="chips2 lvs">
              {levels.map((l) => (
                <button key={l} aria-pressed={level === l} onClick={() => setLevel(level === l ? "" : l)}>
                  {l}
                </button>
              ))}
              <button aria-pressed={!level} onClick={() => setLevel("")}>
                전체
              </button>
            </div>
          )}

          {listed.length > 0 && (
            <>
              <div className="scroll bkwide">
                <table className="tbl btbl">
                  <thead>
                    <tr>
                      <th>번호</th>
                      <th>단계</th>
                      <th />
                      <th className="l">책제목 · 시리즈</th>
                      <th className="l">작가</th>
                      <th className="l">출판사</th>
                      <th>쪽수</th>
                      <th>읽은날짜</th>
                      <th>횟수</th>
                      <th>평가</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listed.map((b, i) => (
                      <tr key={b.id} onClick={() => open({ ...b }, false)} className="click">
                        <td className="num">{listed.length - i}</td>
                        <td>{b.level ?? <span className="dim">–</span>}</td>
                        <td className="cv">
                          <Cover src={b.cover_url} title={b.title} />
                        </td>
                        <td className="l t">
                          {b.title}
                          {b.series && <small>{b.series}</small>}
                        </td>
                        <td className="l s">{b.author}</td>
                        <td className="l s">{b.publisher}</td>
                        <td className="num">{b.pages ?? ""}</td>
                        <td>{dateCell(b)}</td>
                        <td title={b.read_dates.join(", ")}>{b.read_dates.length ? b.read_dates.length : "0+"}</td>
                        <td>
                          <Stars n={b.rating} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="bkcards">
                {listed.map((b, i) => (
                  <li key={b.id}>
                    <button onClick={() => open({ ...b }, false)}>
                      <Cover src={b.cover_url} title={b.title} />
                      <span className="cinfo">
                        <span className="ctop">
                          <em className="no">{listed.length - i}</em>
                          {b.level && <em className="lv">{b.level}</em>}
                          <span className="cdate">{dateCell(b)}</span>
                        </span>
                        <b>{b.title}</b>
                        {b.series && <small>{b.series}</small>}
                        <i>
                          {[b.author, b.publisher, b.pages && `${b.pages}쪽`].filter(Boolean).join(" · ")}
                          {b.read_dates.length > 1 ? ` · ${b.read_dates.length}회` : ""}
                        </i>
                        {b.rating ? <Stars n={b.rating} /> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {/* 담기 / 고치기 */}
      {draft && (
        <div className="sheet" onClick={(e) => e.target === e.currentTarget && !busy && (setDraft(null), setAsk(false))}>
          <div role="dialog" aria-label={draft._new ? "책 담기" : "책 고치기"} className="bsheet">
            <h3>{draft._new ? `${lab} 담기` : "책 정보"}</h3>
            <div className="bform">
              <div className="cvbox">
                <Cover src={draft.cover_url} title={draft.title || "책"} big />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(f);
                    e.target.value = "";
                  }}
                />
                <button className="ghost sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {busy ? "올리는 중…" : draft.cover_url ? "표지 사진 바꾸기" : "표지 사진 올리기"}
                </button>
                {draft.cover_url && (
                  <button className="link" onClick={() => setDraft({ ...draft, cover_url: null })}>
                    표지 지우기
                  </button>
                )}
              </div>
              <div className="bfields">
                <label className="fld">
                  <span>책제목</span>
                  <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} autoFocus={draft._new && !draft.title} />
                </label>
                <label className="fld">
                  <span>시리즈</span>
                  <input value={draft.series ?? ""} placeholder="예: 우리학교 소설 읽는 시간" onChange={(e) => setDraft({ ...draft, series: e.target.value })} />
                </label>
                <div className="two">
                  <label className="fld">
                    <span>작가</span>
                    <input value={draft.author ?? ""} onChange={(e) => setDraft({ ...draft, author: e.target.value })} />
                  </label>
                  <label className="fld">
                    <span>출판사</span>
                    <input value={draft.publisher ?? ""} onChange={(e) => setDraft({ ...draft, publisher: e.target.value })} />
                  </label>
                </div>
                <div className="two">
                  <label className="fld">
                    <span>쪽수</span>
                    <input
                      inputMode="numeric"
                      value={draft.pages ?? ""}
                      onChange={(e) => setDraft({ ...draft, pages: parseInt(e.target.value.replace(/\D/g, "")) || null })}
                    />
                  </label>
                  <label className="fld">
                    <span>단계</span>
                    <input value={draft.level ?? ""} placeholder="예: JK9" list="lv-list" onChange={(e) => setDraft({ ...draft, level: e.target.value })} />
                    <datalist id="lv-list">
                      {Array.from({ length: 10 }, (_, i) => (
                        <option key={i} value={`JK${i + 1}`} />
                      ))}
                    </datalist>
                  </label>
                </div>
              </div>
            </div>

            <div className="fld">
              <span>상태</span>
              <div className="seg3">
                {STATUS.map((s) => (
                  <button
                    key={s.id}
                    aria-pressed={draft.status === s.id}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        status: s.id,
                        started_on: s.id === "reading" ? draft.started_on ?? today : draft.started_on,
                        read_dates: s.id === "done" && draft.read_dates.length === 0 ? [today] : draft._new && s.id !== "done" ? [] : draft.read_dates,
                      })
                    }
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {draft.status === "reading" && (
              <label className="fld">
                <span>읽기 시작한 날</span>
                <input type="date" value={draft.started_on ?? today} onChange={(e) => setDraft({ ...draft, started_on: e.target.value || null })} />
              </label>
            )}
            {(draft.status === "done" || draft.read_dates.length > 0) && (
              <div className="fld">
                <span>
                  읽은 날짜 <small>{draft.read_dates.length > 1 ? `${draft.read_dates.length}번 읽음` : ""}</small>
                </span>
                <div className="dates">
                  {[...draft.read_dates].sort().map((d, i) => (
                    <span key={d + i} className="dchip">
                      <input
                        type="date"
                        value={d}
                        aria-label="읽은 날짜"
                        onChange={(e) =>
                          e.target.value && setDraft({ ...draft, read_dates: [...draft.read_dates].sort().map((x, j) => (j === i ? e.target.value : x)) })
                        }
                      />
                      {draft.read_dates.length > 1 && (
                        <button
                          aria-label="이 날짜 빼기"
                          onClick={() => setDraft({ ...draft, read_dates: [...draft.read_dates].sort().filter((_, j) => j !== i) })}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                  <button className="ghost sm" onClick={() => setDraft({ ...draft, status: "done", read_dates: [...draft.read_dates, today] })}>
                    ＋ 다시 읽음
                  </button>
                </div>
              </div>
            )}

            <div className={`logbox${lg.on ? " on" : ""}`}>
              <label className="logtoggle">
                <input type="checkbox" checked={lg.on} onChange={(e) => setLg({ ...lg, on: e.target.checked })} />
                포트폴리오 「{lang === "ko" ? "한글책읽기" : "영어책읽기"}」에도 기록
              </label>
              {lg.on && (
                <div className="logrow">
                  <input type="date" value={lg.date} aria-label="기록할 날짜" onChange={(e) => e.target.value && setLg({ ...lg, date: e.target.value })} />
                  <span className="logmin">{lg.min ? `${lg.min >= 60 ? `${Math.floor(lg.min / 60)}시간 ` : ""}${lg.min % 60 ? `${lg.min % 60}분` : ""}` : "시간 없이 제목만"}</span>
                  <div className="quick">
                    {[10, 20, 30, 60].map((m) => (
                      <button key={m} onClick={() => setLg({ ...lg, min: lg.min + m })}>
                        +{m === 60 ? "1시간" : `${m}분`}
                      </button>
                    ))}
                    {lg.min > 0 && (
                      <button className="reset" onClick={() => setLg({ ...lg, min: 0 })}>
                        정정
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="fld">
              <span>평가</span>
              <div className="rate">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    className={(draft.rating ?? 0) >= n ? "f" : ""}
                    aria-label={`${n}점`}
                    onClick={() => setDraft({ ...draft, rating: draft.rating === n ? null : n })}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>

            <div className="bbtns">
              {!draft._new &&
                (ask ? (
                  <span className="askdel">
                    지울까요?
                    <button className="del" onClick={() => (removeBook(draft), setAsk(false))}>
                      지우기
                    </button>
                    <button onClick={() => setAsk(false)}>취소</button>
                  </span>
                ) : (
                  <button className="link del2" onClick={() => setAsk(true)}>
                    삭제
                  </button>
                ))}
              <button className="x" onClick={() => (setDraft(null), setAsk(false))}>
                닫기
              </button>
              <button
                className="save"
                disabled={!draft.title.trim() || busy}
                onClick={async () => {
                  const { _new, ...b } = draft;
                  void _new;
                  if (await persist(b)) {
                    if (lg.on) {
                      const line = `${b.level?.trim() ? `[${b.level.trim().toUpperCase()}] ` : ""}${b.title.trim()}`;
                      onLog(lg.date, lang === "ko" ? "hangul" : "engbook", lg.min, line);
                      const [, mm, dd] = lg.date.split("-").map(Number);
                      setToast(`${mm}월 ${dd}일 포트폴리오에 기록했어요`);
                      setTimeout(() => setToast(""), 3500);
                    }
                    setDraft(null);
                    setAsk(false);
                  }
                }}
              >
                {draft._new ? "담기" : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="bktoast" role="status">{toast}</div>}
    </section>
  );
}
