"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scrap } from "@/lib/types";

const CATS = ["국어", "영어", "수학", "과학", "입시", "독서", "생활", "기타"] as const;
const KEYWORDS: Record<string, RegExp> = {
  국어: /국어|문학|비문학|독해|맞춤법|글쓰기|논술|개념어/g,
  영어: /영어|리딩|어법|문법|영단어|단어장|리스닝|듣기|원서|토플|텝스/g,
  수학: /수학|개념노트|문제집|미적|확통|기하|연산|선행|심화/g,
  과학: /과학|물리|화학|생물|지구과학|실험|탐구/g,
  입시: /입시|수시|정시|대입|고입|설명회|학종|생기부|학생부|자소서|내신|입학사정|특목고|자사고|영재고|과학고/g,
  독서: /독서|책읽기|도서|추천도서|필독/g,
  생활: /습관|운동|건강|수면|진로|사춘기|공부법|플래너|계획표/g,
};

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim()) || /^www\.\S+$/i.test(s.trim());
const firstUrl = (s: string) => s.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? null;
const hostOf = (u: string) => u.replace(/^https?:\/\//i, "").replace(/^www\./, "").split(/[/?#]/)[0];
const hrefOf = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);
const ymd = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

/* 붙여넣은 글에서 대표 제목·출처 뽑기 */
const META_LINE = /조회\s*\d|URL\s*복사|^\d{4}[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}|^\d+세\/|^(작성자|글쓴이|출처)\s*[:：]/;
function guessTitle(text: string) {
  const lines = text
    .split(/\n/)
    .map((l) => l.replace(/^[\s▶■●◆★☆\-*·•>]+/, "").trim())
    .filter((l) => l && !META_LINE.test(l) && !isUrl(l));
  if (!lines.length) return "";
  const clean = (s: string) => s.replace(/[.~…,!\s]+$/u, "").replace(/\s+/g, " ").trim();
  const first = lines[0];
  if (first.length <= 40) return clean(first);
  const sentence = first.split(/(?<=[.!?。])\s|(?<=다)\s|(?<=요)\s/)[0];
  if (sentence.length <= 40) return clean(sentence);
  return clean(first.slice(0, 36)) + "…";
}
function guessSource(text: string) {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean).slice(0, 6);
  for (const l of lines) {
    const m = l.match(/^(.{1,20}?)\s+\d+세\/[남여]/) || l.match(/^(?:작성자|글쓴이|출처)\s*[:：]\s*(.{1,30})$/);
    if (m) return m[1].trim();
  }
  return "";
}
function guessCategory(text: string) {
  let best = "기타",
    score = 0;
  for (const [cat, re] of Object.entries(KEYWORDS)) {
    const n = (text.match(re) ?? []).length;
    if (n > score) {
      best = cat;
      score = n;
    }
  }
  return best;
}

type Draft = Scrap & { _new?: boolean };
type View = { kind: "list" } | { kind: "read"; id: string };

export default function Scraps({
  supabase,
  userId,
  initialScraps,
}: {
  supabase: SupabaseClient;
  userId: string;
  initialScraps: Scrap[];
}) {
  const [scraps, setScraps] = useState<Scrap[]>(initialScraps);
  const [view, setView] = useState<View>({ kind: "list" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paste, setPaste] = useState("");
  const [fetching, setFetching] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState({ title: false, source: false, category: false });

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setAsk(false);
  }, [view]);

  /* 새 스크랩: 붙여넣은 내용을 보고 자동 채우기 */
  async function analyze(text: string, base: Draft) {
    const url = isUrl(text) ? hrefOf(text.trim()) : firstUrl(text);
    const onlyLink = isUrl(text);
    const body = onlyLink ? "" : text;
    let next: Draft = {
      ...base,
      url: url ?? base.url,
      body,
      title: touched.title ? base.title : guessTitle(text),
      source: touched.source ? base.source : guessSource(text) || (url ? hostOf(url) : "") || null,
      category: touched.category ? base.category : guessCategory(text),
    };
    setDraft(next);
    if (url && (onlyLink || !next.title)) {
      setFetching(true);
      try {
        const r = await fetch("/api/metadata", { method: "POST", body: JSON.stringify({ url }) });
        const m = await r.json();
        next = {
          ...next,
          title: touched.title ? next.title : (m.title ? String(m.title).slice(0, 120) : next.title) || hostOf(url),
          source: touched.source ? next.source : m.siteName || next.source,
          body: next.body || (m.description ? String(m.description) : ""),
          category: touched.category ? next.category : guessCategory(`${m.title ?? ""} ${m.description ?? ""} ${text}`),
        };
        setDraft((d) => (d && d.id === next.id ? next : d));
      } catch {
      } finally {
        setFetching(false);
      }
    }
  }

  function openNew() {
    setPaste("");
    setTouched({ title: false, source: false, category: false });
    setErr("");
    setDraft({ id: crypto.randomUUID(), title: "", source: null, url: null, body: "", category: null, created_at: new Date().toISOString(), _new: true });
  }

  async function save() {
    if (!draft) return;
    const { _new, ...d } = draft;
    const title = d.title.trim() || guessTitle(d.body) || (d.url ? hostOf(d.url) : "제목 없는 스크랩");
    const row = {
      id: d.id,
      user_id: userId,
      title: title.slice(0, 200),
      source: d.source?.trim().slice(0, 100) || null,
      url: d.url?.trim() ? hrefOf(d.url.trim()).slice(0, 2000) : null,
      body: d.body.slice(0, 100000),
      category: d.category || null,
      created_at: d.created_at,
      updated_at: new Date().toISOString(),
    };
    const prev = scraps;
    setScraps((ss) => (ss.some((x) => x.id === row.id) ? ss.map((x) => (x.id === row.id ? row : x)) : [row, ...ss]));
    const { error } = await supabase.from("scraps").upsert(row);
    if (error) {
      setScraps(prev);
      setErr("저장하지 못했어요. 인터넷 연결을 확인해주세요.");
      return;
    }
    setDraft(null);
    if (_new) setView({ kind: "read", id: row.id });
  }

  async function remove(s: Scrap) {
    setScraps((ss) => ss.filter((x) => x.id !== s.id));
    setView({ kind: "list" });
    const { error } = await supabase.from("scraps").delete().eq("id", s.id);
    if (error) setScraps((ss) => [s, ...ss]);
  }

  const counts = Object.fromEntries(CATS.map((c) => [c, scraps.filter((s) => s.category === c).length]));
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const listed = scraps
    .filter((s) => !cat || s.category === cat)
    .filter((s) => words.every((w) => `${s.title} ${s.source ?? ""} ${s.body}`.toLowerCase().includes(w)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const sheet = draft && (
    <div className="sheet" onClick={(e) => e.target === e.currentTarget && setDraft(null)}>
      <div role="dialog" aria-label="스크랩" className="ssheet">
        <h3>{draft._new ? "스크랩하기" : "스크랩 고치기"}</h3>
        {draft._new && (
          <label className="fld">
            <span>글이나 링크를 붙여넣으세요</span>
            <textarea
              className="paste"
              rows={7}
              autoFocus
              value={paste}
              placeholder={"좋은 글을 복사해서 붙여넣거나,\nhttps:// 로 시작하는 링크를 붙여넣으세요.\n제목과 출처, 분류는 자동으로 채워져요."}
              onChange={(e) => {
                setPaste(e.target.value);
                analyze(e.target.value, draft);
              }}
            />
          </label>
        )}
        <label className="fld">
          <span className="ttlhd">
            제목 {fetching && <em>링크에서 제목 가져오는 중…</em>}
            {!fetching && (draft.body || paste) && (
              <button
                className="link"
                onClick={() => {
                  setTouched((t) => ({ ...t, title: false }));
                  setDraft({ ...draft, title: guessTitle(draft._new ? paste : draft.body) || draft.title });
                }}
              >
                자동 제목 다시 만들기
              </button>
            )}
          </span>
          <input
            value={draft.title}
            placeholder="자동으로 채워져요"
            onChange={(e) => {
              setTouched((t) => ({ ...t, title: true }));
              setDraft({ ...draft, title: e.target.value });
            }}
          />
        </label>
        <div className="two">
          <label className="fld">
            <span>출처 (글쓴이·사이트)</span>
            <input
              value={draft.source ?? ""}
              placeholder="예: 별따기"
              onChange={(e) => {
                setTouched((t) => ({ ...t, source: true }));
                setDraft({ ...draft, source: e.target.value });
              }}
            />
          </label>
          <label className="fld">
            <span>링크</span>
            <input value={draft.url ?? ""} placeholder="https://" inputMode="url" onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          </label>
        </div>
        <div className="fld">
          <span>분류</span>
          <div className="chips2">
            {CATS.map((c) => (
              <button
                key={c}
                aria-pressed={draft.category === c}
                onClick={() => {
                  setTouched((t) => ({ ...t, category: true }));
                  setDraft({ ...draft, category: draft.category === c ? null : c });
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        {!draft._new && (
          <label className="fld">
            <span>내용</span>
            <textarea rows={12} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          </label>
        )}
        {err && <p className="bkerr">{err}</p>}
        <div className="bbtns">
          <button className="x" onClick={() => setDraft(null)}>
            닫기
          </button>
          <button className="save" disabled={!(draft.title.trim() || draft.body.trim() || draft.url?.trim())} onClick={save}>
            저장
          </button>
        </div>
      </div>
    </div>
  );

  /* ───── 읽기 ───── */
  if (view.kind === "read") {
    const s = scraps.find((x) => x.id === view.id);
    if (!s)
      return (
        <section className="rp">
          <button className="back" onClick={() => setView({ kind: "list" })}>
            ← 스크랩 목록
          </button>
        </section>
      );
    return (
      <section className="rp">
        <button className="back" onClick={() => setView({ kind: "list" })}>
          ← 스크랩 목록
        </button>
        <article className="post">
          <h2>{s.title}</h2>
          <p className="pm">
            {[s.source && `[${s.source}]`, s.category, ymd(s.created_at) + " 스크랩"].filter(Boolean).join(" · ")}
          </p>
          {s.url && (
            <a className="srclink" href={hrefOf(s.url)} target="_blank" rel="noopener noreferrer">
              원문 열기 ↗ <span>{hostOf(s.url)}</span>
            </a>
          )}
          {s.body && <div className="pb">{s.body}</div>}
        </article>
        <div className="pact">
          <button
            className="pri"
            onClick={() => {
              setTouched({ title: true, source: true, category: true });
              setErr("");
              setDraft({ ...s });
            }}
          >
            고치기
          </button>
          {ask ? (
            <span className="askdel">
              정말 지울까요?
              <button className="del" onClick={() => remove(s)}>
                지우기
              </button>
              <button onClick={() => setAsk(false)}>취소</button>
            </span>
          ) : (
            <button className="ghost" onClick={() => setAsk(true)}>
              삭제
            </button>
          )}
        </div>
        {sheet}
      </section>
    );
  }

  /* ───── 목록 ───── */
  return (
    <section className="rp">
      <div className="rphd">
        <h2 className="sh">
          스크랩<span>{scraps.length || ""}</span>
        </h2>
        <button className="pri" onClick={openNew}>
          + 스크랩
        </button>
      </div>
      <input className="sq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목·내용·출처에서 찾기" aria-label="스크랩 검색" />
      <div className="chips2">
        <button aria-pressed={!cat} onClick={() => setCat("")}>
          전체
        </button>
        {CATS.filter((c) => counts[c]).map((c) => (
          <button key={c} aria-pressed={cat === c} onClick={() => setCat(cat === c ? "" : c)}>
            {c} {counts[c]}
          </button>
        ))}
      </div>
      {scraps.length === 0 ? (
        <div className="empty">
          <b>아직 스크랩한 글이 없어요</b>
          도움이 될 만한 글을 발견하면 복사해서, 또는 링크째로 붙여넣어 보세요. 제목은 자동으로 만들어져요.
        </div>
      ) : listed.length === 0 ? (
        <p className="none">찾는 스크랩이 없어요.</p>
      ) : (
        <ul className="slist">
          {listed.map((s) => (
            <li key={s.id}>
              <button onClick={() => setView({ kind: "read", id: s.id })}>
                {s.source && <em>[{s.source}]</em>}
                <span className="stt">{s.title}</span>
                {s.url && !s.body && <i aria-label="링크">↗</i>}
                <small>{ymd(s.created_at)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sheet}
    </section>
  );
}
