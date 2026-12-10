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
