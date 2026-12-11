export const CHILD_NAME = "전지우";

export const SUBJECTS = [
  { key: "hangul", label: "한글책읽기", english: false },
  { key: "engbook", label: "영어책읽기", english: true },
  { key: "korean", label: "국어", english: false },
  { key: "english", label: "영어", english: true },
  { key: "math", label: "수학", english: false },
  { key: "etc", label: "그외공부", english: false },
] as const;

export type SubjectKey = (typeof SUBJECTS)[number]["key"];

export type SubjectEntry = {
  min?: number | null; // 공부한 시간(분)
  skip?: boolean; // 안함
  text?: string; // 내용
};

export type StudyLog = {
  id?: string;
  user_id?: string;
  log_date: string; // YYYY-MM-DD (한국 날짜)
  subjects: Partial<Record<SubjectKey, SubjectEntry>>;
  memo: string | null;
  mom_book: string | null;
  updated_at?: string;
};

export type MonthlyReport = {
  id: string;
  user_id?: string;
  ym: string; // YYYY-MM
  title: string;
  grade: string | null;
  course: string | null;
  written_on: string; // YYYY-MM-DD
  body: string;
  updated_at?: string;
};

export type BookLang = "ko" | "en";
export type BookStatus = "reading" | "done" | "stopped";

export type Book = {
  id: string;
  user_id?: string;
  lang: BookLang;
  title: string;
  series: string | null;
  author: string | null;
  publisher: string | null;
  pages: number | null;
  level: string | null;
  isbn: string | null;
  cover_url: string | null;
  status: BookStatus;
  started_on: string | null;
  read_dates: string[]; // 다 읽은 날짜들 (횟수 = 개수)
  rating: number | null;
  created_at?: string;
  updated_at?: string;
};

export type BookHit = {
  title: string;
  author: string | null;
  publisher: string | null;
  pages: number | null;
  isbn: string | null;
  cover: string | null;
  source: "kakao" | "google" | "openlibrary";
};

export type Scrap = {
  id: string;
  user_id?: string;
  title: string;
  source: string | null;
  url: string | null;
  body: string;
  category: string | null;
  created_at: string;
  updated_at?: string;
};

export type BestBook = {
  id: string;
  grp: string;
  grp_order: number;
  rank: number;
  level: string | null;
  title: string;
  author: string | null;
  votes: number | null;
  en_level: string | null;
  en_title: string | null;
};
