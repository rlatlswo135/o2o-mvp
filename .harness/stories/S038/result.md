# S038 — 목록 머리말을 큰 제목 한 줄로 보강하고 시술 화면을 고객 화면과 같은 구성으로 바꿨다

## 한 일
- 고객·시술 두 화면의 머리말을 공용 `DataTable.PageHeader` 한 곳에서 그린다: 높이 64px 한 줄, 제목 20px/650, 건수는 본문색·굵기 500으로 설명(보조색)과 구분, 페이지 크기 선택은 등록 버튼과 같은 높이(32px, 1024px 미만 40px). 1024px 미만에서는 설명이 둘째 줄로 내려간다.
- 시술 화면에서 영문 꼬리표·큰 제목·카드·따로 두던 바탕과 여백을 없애 고객 화면과 같은 본문 영역 구성으로 바꿨다. 등록 버튼 문구는 `시술 등록`이다. 표는 시술명 굵기 500, 소요시간·가격은 숫자 굵기 400에 오른쪽 정렬, 열 폭 120·160px다.
- 시술 등록 폼 틀을 고객 폼과 같게 했다(제목 16px, SVG 닫기, 오른쪽 정렬 `취소`·`시술 저장`, 720px 미만은 두 버튼이 반씩). 입력·제출·오류·폼 안 알림 동작은 그대로다.

## 결정과 한계
- 머리말은 공용 `Header`를 고치지 않고 `PageHeader`를 새로 두는 안을 사용자가 골랐다(버린 안: `Header` variant + 제목·설명 부품). 예약 화면은 기존 56px 머리 그대로이고 S039에서 이 머리말로 바꾼다.
- 검토 생략(사용자 선택): reviewer, designer, qa, refactor. 완료 조건 1~12는 브라우저 미확인이다. executor 검증(`vp check`·`vp test --run`·`vp run build` 통과, 예약 폴더 변경 없음)만 했다.

## 바뀐 파일
- `client/src/shared/ui/data-table/data-table.tsx`, `client/src/shared/ui/select/select.tsx`, `client/src/features/customers/customer-list.tsx`, `client/src/features/treatments/`

<!-- c2h:stats {"rounds":0,"max":3,"qa":false,"basis":"executor_verified","checks":[],"independent":false} -->

<!-- c2h:sealed 20261201T023417940000Z-29a7bab737bf -->
