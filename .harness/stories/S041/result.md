# S041 — 예약 서버가 날짜별 조회·등록·수정·취소를 계약대로 응답하고, 시드가 고객 15명·시술 4개·예약 0건으로 고정됐다

## 한 일
- 예약 서비스·저장소를 구현했다. 등록·수정·취소는 공용 `TransactionService` 트랜잭션 하나에서 고객·시술 확인과 종료 시각 계산을 끝낸 뒤에만 쓴다. 수정·취소는 본문 행을 `FOR UPDATE`로 먼저 잠그고 판단하며, 수정은 그대로 둔 고객·시술의 예약 당시 값을 유지하고 새로 고른 시술만 마스터에서 읽는다. 이미 취소된 예약은 최초 취소 기록과 함께 409로 거절한다.
- 날짜별 조회는 본문·시술 조인 한 문장으로 한국 시간 하루([0시, 다음 날 0시) 시작)를 시작 시각·id·시술 순으로 돌려준다. 행→계약 변환은 `reservations.mapper.ts`가 맡는다.
- `db:seed`가 고객 15명, 시술 4개(커트 30분 20,000원 / 펌 120분 80,000원 / 염색 90분 70,000원 / 클리닉 60분 50,000원), 예약 0건을 만든다.
- 경로 `{id}` 검증을 공용 `pathIdSchema`로 고객·예약 계약이 함께 쓰게 했다(사용자 승인 범위 확대). 라우터 생성 파일을 포맷 검사에서 빼 클라이언트 `vp check`가 통과한다.

## 결정과 한계
- 화면 동작(완료 조건 1~5·8·9)은 브라우저 미확인(QA 생략)이다. 롤백·수정과 취소 겹침·조회 중 수정·`schedule_out_of_range` 응답은 실행 확인하지 않았다(동시 취소는 1회만 실행, 200 1건·409 3건).
- 저장소 쓰기의 `tx`를 필수로 바꾸자는 refactor 제안(F1)은 사용자가 건너뛰었다. 저장소는 `tx?`를 받고 없으면 스스로 처리하는 구조를 유지한다.

## 바뀐 파일
- `server/src/reservations/`(service·repository·mapper·module), `server/src/shared/transaction/`, `server/src/shared/service-result.ts`, `server/src/customers/`·`server/src/treatments/`(저장소·모듈), `server/db/seeds/`, `shared/contracts/id.schema.ts`·고객·예약 계약 스키마, `vite.config.ts`

<!-- c2h:stats {"rounds":1,"max":3,"qa":false,"basis":"reviewed","checks":["reviewer","refactor"]} -->

<!-- c2h:sealed 20261201T003635153000Z-db24823bff29 -->
