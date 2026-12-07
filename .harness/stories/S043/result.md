# S043 — 예약에 실제 받은 금액과 수단을 기록하면 완료되고, 잘못 넣은 금액은 차액과 사유로 정정한다

## 한 일
- 예약 행의 `결제 기록`에서 받은 금액(시술 지금 가격 합계로 미리 채움, 하나라도 모르면 빈 칸)과 수단(현금·카드·계좌이체, 직접 고름)을 넣으면 예약이 완료된다. 목록·좁은 화면에 `완료` 딱지와 `45,000원 · 현금`이 보인다.
- 완료된 예약은 수정·취소·다시 기록할 수 없다(버튼 없음, 서버 409). 먼저 완료·취소된 예약에 저장하면 결제 기록·수정·취소 창이 `이미 완료된 예약이에요.` 등으로 알리고 더 저장하지 않는다.
- 완료된 예약은 `결제 정정`에서 더하기/빼기·금액·사유로 고치고, 이력(시각·증감액·사유·정정 후 금액)이 최근 것부터 보인다. 창에 보이던 금액을 기준으로 보내 다르면 409, 같은 저장 시도는 시도 id로 한 번만 반영한다.

## 결정과 한계
- 결제는 예약 표 열 3개(완료 시각·지금 금액·수단)와 정정 이력 표로 저장했다(별도 결제 표는 S047에서). 서버 e2e(완료 조건 7)와 마이그레이션 확인(조건 10)·브라우저 검증(QA)은 DB·Docker가 없어 모두 미실행이다.
- 검토 한도에서 남은 지적: 결과 불명 뒤 정정 재전송·정정 창 기준 금액·재조회 판정의 경계(R8–R10, 두 번 고쳐도 남음)와 검증 중 연속 제출(R11).

## 바뀐 파일
- `shared/contracts/reservation/`, `server/db/schemas/reservations.schema.ts`, `server/db/migrations/`(3개), `server/src/reservations/`, `server/test/reservation-payments.e2e-spec.ts`
- `client/src/features/reservations/`(결제 기록·정정 창, 요약·알림 공통 파일, 목록·행 버튼), `client/src/routes/_app.reservations.tsx`

<!-- c2h:stats {"rounds":3,"max":3,"qa":true,"basis":"reviewed","checks":["reviewer","designer","qa"]} -->

<!-- c2h:sealed 20261207T134014455000Z-cdcc95a078f7 -->
