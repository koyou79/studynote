# 학습노트

아이의 하루 공부(한글책읽기·영어책읽기·국어·영어·수학·그외공부)를 시간과 내용으로 기록하고,
메모·엄마독서와 함께 Today/Weekly 결과분석을 보여주는 가정용 학습노트 앱.

- Next.js 15 (App Router) + TypeScript
- Supabase (Postgres, Google 로그인, Realtime) — 읽고 볼 것·살 것과 같은 프로젝트를 함께 사용
- 입력하면 0.7초 뒤 자동 저장 (날짜별 한 줄)
- 아이 이름과 과목 목록은 `lib/types.ts`에서 바꿀 수 있어요

## 처음 설정
1. Supabase SQL Editor에서 `supabase/schema.sql` 실행
2. Supabase > Authentication > URL Configuration > Redirect URLs에 `https://<배포 주소>/auth/callback` 추가
3. `.env.example`을 참고해 Vercel 환경 변수 등록 후 다시 배포
