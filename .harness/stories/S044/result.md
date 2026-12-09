# S044 — 달을 고르면 실제 결제액 기준 전체·담당자별·날짜별 매출을 한 화면에서 본다

## 한 일
- 메뉴에 `매출`(예약과 설정 사이)을 더하고 `/sales?month=YYYY-MM` 화면을 만들었다. 합계(금액·건수) → 담당자별 표 → 날짜별 표 순이며, 이전·다음·이번 달로 옮기고 잘못된 달 주소는 이번 달로 바로잡는다.
- 매출은 결제를 기록한 예약의 지금 결제 금액(정정 반영)을 예약 날짜(한국 날짜)로 센다. 결제를 다음 날 기록하거나 정정해도 원래 예약 날짜에 반영되고, 미결제·취소 예약은 들지 않는다. 담당자는 담당자 목록 순서와 지금 이름으로 한 줄씩 묶는다.
- 서버 조회 `GET /sales?from=&to=`(한국 날짜, 끝 포함, 최대 366일)와 `shared/date/kst.ts`의 달 계산을 더했다. 결제 기록·정정 뒤에는 매출 조회 캐시를 지워 다시 열 때 새로 불러온다.
- 불러오는 중 뼈대, 매출 없음 빈 상태, 보던 달과 다시 시도·달 옮기기 안내를 담은 매출 전용 오류 상태를 그렸다(공용 오류 상태는 그대로).
- `docs/v1-spec.md`에 매출 날짜 기준·정정 반영·취소 제외를 확정하고 환불·고객별 집계만 미정으로 남겼다.

## 결정과 한계
- 조회 계약은 `month` 대신 기간(`from`/`to`)으로 사용자가 정했다. 리뷰 R1(결제 저장 응답 대기 중 열린 매출 조회가 갱신되지 않음)·R2(첫 조회 오류 뒤 재시도 때 버튼 포커스가 끊김)는 사용자 선택으로 고치지 않았다.
- QA가 완료 조건 2·3·4·6을 지정 날짜의 독립 사례로 재현하지 못해 blocked로 남겼다(유사 사례는 기대대로, 같은 규칙은 서버 e2e 통과). 정정 뒤 캐시 경로·키보드·화면 낭독기는 브라우저로 확인하지 않았다.
- 1차 QA 환경 준비 때 `db:migrate`가 개발 DB `o2o`에 한 번 실행됐다(seed·초기화는 없음).

## 바뀐 파일
- `client/src/features/sales/`, `client/src/routes/_app.sales.tsx`·`_app.tsx`(메뉴), `client/src/features/reservations/reservations.api.ts`
- `server/src/sales/`, `server/src/app.module.ts`, `server/test/sales.e2e-spec.ts`
- `shared/contracts/sales/`, `shared/contracts/index.ts`, `shared/date/kst.ts`
- `docs/v1-spec.md`

<!-- c2h:stats {"rounds":3,"max":3,"qa":true,"basis":"reviewed","checks":["designer","qa"],"at":"2026-12-09T05:38:50.040Z","team":{"planner":{"agent":"claude","model":"claude-fable-5-2","effort":"medium"},"executor":{"agent":"claude","model":"claude-opus-5-5","effort":"high"},"reviewer":{"agent":"pi","model":"openai/gpt-6.2-sol","effort":"medium"},"designer":{"agent":"claude","model":"claude-fable-5-2","effort":"medium"},"qa":{"agent":"pi","model":"openai/gpt-6.1-terra","effort":"medium"},"refactor":{"agent":"pi","model":"openai/gpt-6.2-sol","effort":"medium"}}} -->

<!-- c2h:sealed 20261209T053850040000Z-ebef835ddeaf -->
