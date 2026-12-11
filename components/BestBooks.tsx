"use client";

import { useState } from "react";
import type { BestBook, Book } from "@/lib/types";

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[\s\p{P}]/gu, "");

export default function BestBooks({ best, books, defaultGrp }: { best: BestBook[]; books: Book[]; defaultGrp: string }) {
  const groups = [...new Map(best.map((b) => [b.grp, b.grp_order])).entries()].sort((a, b) => a[1] - b[1]).map(([g]) => g);
  const [grp, setGrp] = useState(groups.includes(defaultGrp) ? defaultGrp : groups[0] ?? "");
  const [q, setQ] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showEn, setShowEn] = useState(false);

  // 읽은책목록(한글책)과 제목으로 맞춰보기
  const read = new Map<string, Book>();
  for (const b of books) if (b.lang === "ko" && b.read_dates.length) read.set(norm(b.title), b);
  const readingSet = new Set(books.filter((b) => b.lang === "ko" && b.status === "reading").map((b) => norm(b.title)));
  const isRead = (t: string) => {
    const k = norm(t);
    if (read.has(k)) return true;
    // 시리즈 제목은 "시리즈: 책이름" 형태가 많아서 뒷부분으로도 맞춰보기
    const tail = t.includes(":") ? norm(t.split(":").slice(1).join(":")) : "";
    return !!tail && tail.length >= 2 && read.has(tail);
  };

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const pool = searching ? best : best.filter((b) => b.grp === grp);
  const listed = pool
    .filter((b) => words.every((w) => `${b.title} ${b.author ?? ""} ${b.en_title ?? ""}`.toLowerCase().includes(w)))
    .filter((b) => !unreadOnly || !isRead(b.title))
    .sort((a, b) => a.grp_order - b.grp_order || a.rank - b.rank);
  const inGrp = best.filter((b) => b.grp === grp);
  const readInGrp = inGrp.filter((b) => isRead(b.title)).length;
  const level = inGrp[0]?.level;

  if (!best.length)
    return (
      <section className="rp">
        <div className="empty">
          <b>베스트한글책 목록이 아직 없어요</b>
          목록을 가져오면 여기에 학년별로 정리돼요.
        </div>
      </section>
    );

  return (
    <section className="bb">
      <div className="bbgrps" role="tablist" aria-label="학년">
        {groups.map((g) => (
          <button
            key={g}
            role="tab"
            aria-selected={!searching && grp === g}
            onClick={() => {
              setGrp(g);
              setQ("");
            }}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="bbhead">
        {searching ? (
          <h2 className="sh">
            검색 결과<span>{listed.length}권</span>
          </h2>
        ) : (
          <h2 className="sh">
            {grp} 베스트
            <span>
              {level && <em className="lv">{level}</em>}
              {inGrp.length}권 중 <b>{readInGrp}권</b> 읽음
            </span>
          </h2>
        )}
        {!searching && inGrp.length > 0 && (
          <div className="bbprog" aria-hidden>
            <i style={{ width: `${(readInGrp / inGrp.length) * 100}%` }} />
          </div>
        )}
      </div>

      <div className="bbtools">
        <input className="sq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="전체 학년에서 제목·작가 찾기" aria-label="베스트한글책 검색" />
        <label className="tg">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />안 읽은 책만
        </label>
        <label className="tg">
          <input type="checkbox" checked={showEn} onChange={(e) => setShowEn(e.target.checked)} />영어판 보기
        </label>
      </div>

      {listed.length === 0 ? (
        <p className="none">{unreadOnly ? "이 학년 베스트는 다 읽었어요! 👏" : "찾는 책이 없어요."}</p>
      ) : (
        <ol className="bblist">
          {listed.map((b) => {
            const done = isRead(b.title);
            const reading = !done && readingSet.has(norm(b.title));
            return (
              <li key={b.id} className={done ? "done" : ""}>
                <span className="rk">{b.rank}</span>
                <span className="bi">
                  <span className="bt">
                    {b.title}
                    {searching && <em className="gtag">{b.grp}</em>}
                  </span>
                  <span className="ba">
                    {b.author ?? (b.title.includes("시리즈") ? "시리즈" : "")}
                    {showEn && b.en_title && (
                      <span className="en">
                        {b.en_level && <em>{b.en_level}</em>}
                        {b.en_title}
                      </span>
                    )}
                  </span>
                </span>
                <span className="bm">
                  {done ? <em className="rd">✓ 읽음</em> : reading ? <em className="rg">읽는 중</em> : null}
                  {b.votes != null && <span className="vt" title="이 책을 읽은 집 수">{b.votes.toLocaleString()}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="foot">* 오른쪽 숫자는 그 학년 아이들이 많이 읽은 정도예요. 읽은책목록에 다 읽은 책으로 담으면 자동으로 「✓ 읽음」이 붙어요.</p>
    </section>
  );
}
