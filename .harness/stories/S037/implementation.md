# S037 구현 기록

## 단위

| # | 볼 결정 | 제안 | 버린 대안과 이유 | 상태 | 커밋 |
| --- | --- | --- | --- | --- | --- |
| 1 | 계약·테이블 모양 | `shared/contracts/settings/`에 색 id 목록(`accentThemeIds`·`baseThemeIds`)·기본값·`themeSettingSchema`({accent, base} z.enum)와 계약 `settings.getTheme`(GET `/settings/theme`)·`settings.saveTheme`(PUT `/settings/theme`, 저장한 값을 돌려줌). 테이블 `theme_settings`는 한 행만(`id` 1 고정 + check), `accent`·`base` text. 마이그레이션 생성 | key-value `settings` 표(jsonb): 값 모양을 DB가 모름. DB에 색 id check 제약: 색을 늘릴 때마다 마이그레이션이 필요하고 계약이 이미 거절함. POST: 덮어쓰기라 PUT이 의미에 맞음 | 대기 | |
| 2 | 서버 조회 + 테스트 DB | `server/src/settings/`(controller·service·repository·module) 조회만. 저장한 적 없으면 service가 계약의 기본값을 돌려줌. `o2o_test` DB 생성, `server/test/settings.e2e-spec.ts` 첫 RED(404) → GREEN | 테이블에 기본 행을 마이그레이션으로 넣기: 시드가 표를 비우면 사라짐 | 대기 | |
| 3 | 서버 저장 | repository가 `id=1`로 upsert(on conflict update). 테스트: 저장 후 조회, 두 번 저장해도 한 행, `pink`는 400이고 값 불변 | 지우고 넣기: 트랜잭션이 필요하고 upsert 한 문장으로 충분 | 대기 | |
| 4 | 앱을 열 때 색 정하기(로직) | `features/settings/settings.api.ts`: `themeQueries.current()`의 조회 함수가 3초 한도(자체 AbortController)로 받고 성공하면 localStorage에 기억. `startupTheme(queryClient)`가 서버 값 / 실패·초과 때 기억(목록 밖이면 기본)을 돌려줌. 실패도 query 캐시에 오류로 남아 설정 화면이 그대로 읽음. 색 id 목록이 `theme.stylex.ts`와 어긋나면 타입 오류(설정 기능 쪽에 타입 일치 검사, shared/ui는 계약을 모름). 테스트 `settings.test.ts` | 기억 쓰기를 화면 쪽에: 서버에서 받은 경로(시작·다시 시도)가 둘이라 한 곳(조회 함수)에 둠. `theme.stylex.ts`에서 계약 타입 import: 공용 UI가 업무 계약에 의존하게 됨 | 대기 | |
| 5 | 앱 시작 배선·클래스 바꿔 끼우기 | `main.tsx`가 router의 queryClient로 4를 기다린 뒤 입히고 그림. `apply-document-theme.ts`를 `features/settings/document-theme.ts`로 옮겨 "더하기"를 "이전 테마 클래스 빼고 넣기"로. `_dev/dev-theme.ts` 삭제 | 루트 컴포넌트에서 기다리기: 그리기 전에 색이 정해져야 해서 main에서 함 | 대기 | |
| 6 | 메뉴·설정 화면 틀 | 메뉴 `설정`(예약 다음), `/settings` 라우트, 화면 머리말(목록 머리말 수치를 이 화면에 직접. `DataTable.PageHeader`는 표 컨텍스트 의존이라 못 씀), 조회 실패면 `RetryErrorState`. 조회는 화면 진입·포커스로 다시 하지 않음(`staleTime: Infinity` 등) | `PageHeader`를 표 밖에서도 쓰게 고치기: 공용 표 변경이라 범위 밖 | 대기 | |
| 7 | 추천 조합 타일·미리 보기 | 고른 색(초안)은 설정 화면 로컬 상태. 초안이 바뀌면 `<html>`에 입히고, 화면을 떠나면 저장된 색으로 되돌림(effect cleanup). 추천 조합 상수와 타일(네이티브 라디오)은 `features/settings/`에 | 초안을 전역/URL에: 이 화면만 쓰고 떠나면 버리는 값. 타일을 shared/ui로: 여기서만 씀 | 대기 | |
| 8 | 직접 고르기 펼침 목록 | 버튼 + 그 자리 라디오 목록(`features/settings/`). 고른 뒤에도 열림, 바깥 클릭·Esc·다른 펼침 버튼·Tab 이탈로 닫힘, Esc는 버튼으로 포커스 | 네이티브 `select`: 견본을 못 그림. 팝오버 라이브러리: 새 의존성 | 대기 | |
| 9 | 저장 | 컴포넌트 `useMutation` 옵션(떠나도 실행)에서 성공 시 캐시·기억 갱신 + 저장된 색 입히기, 실패는 그대로. 화면에 남아 있으면 `mutate` 콜백으로 토스트·오류 문구, 떠났으면 실패 토스트. 저장 중 타일·펼침 막기 | 저장 중 상태를 상위로 끌어올리기: `useIsMutating` 규칙이 있음 | 대기 | |

## 구현 판단

- 이 머신에서 `pnpm` 스크립트 안의 `node`가 PATH에 없어(volta 셰임이 빠짐) `pnpm db:generate`·`pnpm server build`가 `exec: node: not found`로 실패한다. 같은 명령을 `node node_modules/drizzle-kit/bin.cjs generate`, `node node_modules/@nestjs/cli/bin/nest.js build`, `PATH=~/.volta/bin:$PATH client/node_modules/.bin/vp check`로 직접 실행했다. 스크립트·환경 파일은 바꾸지 않았다.
- `server`의 `vp check` 경고 1건(`test/test-database.spec.ts:50` 조건부 expect)은 이 스토리 전부터 있던 것이다.
- 생성된 마이그레이션의 `snapshot.json`은 `vp check --fix`의 포맷만 적용했다(내용은 손대지 않음).

## 변경 파일

## 완료 조건별 결과

## 리뷰와 반영
