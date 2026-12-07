# S042 — 담당자 화면에서 직원을 등록·관리하고, 예약마다 담당자가 붙으며 1인샵은 고르지 않아도 사장님으로 잡힌다

## 한 일
- 기본 담당자 `사장님`이 마이그레이션·시드로 항상 한 명 있다. 담당자 화면(메뉴 `시술` 다음)에서 이름 하나로 등록·수정하고, 같은 이름은 이름 칸 오류로 거절한다. 쓰지 않음·다시 쓰기는 행 버튼에서 바로 바꾼다(기본 담당자는 바꿀 수 없다). 목록은 페이지를 나누지 않는 공용 표(`paginate` 옵션 추가)다.
- 예약은 담당자를 예약 당시 id·이름으로 저장한다. 기존 예약은 마이그레이션에서 모두 사장님으로 채웠다. 없거나 쓰지 않는 담당자를 새로 고르면 422로 거절한다. 담당자 이름이 바뀌어도 과거 예약은 당시 이름을 둔다.
- 예약 폼의 담당자 칸은 쓰는 담당자가 둘 이상이거나 저장된 담당자가 다를 때만 보인다. 그 밖에는 그 한 명으로 저장한다. 폼을 연 사이 고른 담당자를 쓸 수 없게 되면 칸을 남겨 다시 고르게 한다.
- 예약 목록은 담당자가 두 명 이상일 때만 `고객` 다음 열과 좁은 화면의 ` · 담당 이름`을 보인다. 담당자 조회에 실패하면 숨긴다.

## 결정과 한계
- 브라우저 완료 조건 12개는 미실행이다. QA용 독립 DB가 없어 첫 검토가 모두 blocked였고, 재검토는 사용자가 QA를 빼기로 골랐다. designer가 가짜 API로 화면을 확인했고, 마이그레이션(조건 11)은 executor가 개발 DB에서 확인했다.
- R4는 사용자가 다음 스토리로 미뤘다. 등록 중 한 명만 남은 뒤 자리 표시를 다시 고르면, 미선택으로 보이지만 남은 한 명으로 저장되는 문제다. 담당자 선택 상태 전체 정리는 다음 스토리에서 다룬다.
- e2e는 파일들이 같은 테스트 DB에 마이그레이션하므로 파일 단위 직렬(`fileParallelism: false`)로 돈다.

## 바뀐 파일
- `shared/contracts/staff/`, `shared/contracts/reservation/reservations.schema.ts`
- `server/src/staff/`, `server/src/reservations/`, `server/db/schemas/`, `server/db/seeds/`, `server/db/migrations/`(5개), `server/test/staff.e2e-spec.ts`, `server/vite.config.ts`
- `client/src/features/staff/`, `client/src/features/reservations/`, `client/src/shared/ui/data-table/`, `client/src/routes/_app.staff.tsx`·`_app.tsx`

<!-- c2h:stats {"rounds":3,"max":3,"qa":false,"basis":"reviewed","checks":["reviewer","designer"]} -->

<!-- c2h:sealed 20261207T023044748000Z-285f240c4b4a -->
