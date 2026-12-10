import type { Metadata } from "next";

const CONTACT = process.env.CONTACT_EMAIL || "운영자 이메일 (준비 중)";

export const metadata: Metadata = { title: "서비스 이용약관 · 학습노트" };

export default function Terms() {
  return (
    <main className="doc">
      <a className="back" href="/login">← 학습노트</a>
      <h1>서비스 이용약관</h1>
      <p className="upd">시행일: 2026년 12월 10일</p>

      <h2>1. 서비스 소개</h2>
      <p>「학습노트」은 아이의 하루 학습 시간과 내용을 기록하고 주간 합계를 보여주는 무료 개인용 학습노트 서비스입니다.</p>

      <h2>2. 이용</h2>
      <ul>
        <li>구글 계정으로 로그인해 이용할 수 있습니다.</li>
        <li>이용자는 자기 기록에 입력한 내용에 책임이 있으며, 서비스를 불법적인 목적으로 사용해서는 안 됩니다.</li>
      </ul>

      <h2>3. 서비스 변경과 중단</h2>
      <p>서비스는 개인이 운영하는 시범 서비스로, 기능이 바뀌거나 예고 없이 중단될 수 있습니다. 중요한 기록은 따로 보관해주세요.</p>

      <h2>4. 책임의 한계</h2>
      <p>서비스는 있는 그대로 제공되며, 입력한 기록의 보관을 보장하지 않습니다.</p>

      <h2>5. 개인정보</h2>
      <p>개인정보 처리는 <a href="/privacy">개인정보처리방침</a>을 따릅니다.</p>

      <h2>6. 문의</h2>
      <p>{CONTACT}</p>
    </main>
  );
}
