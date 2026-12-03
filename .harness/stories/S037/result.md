# S037 — 설정 화면에서 테마(포인트 6 · 바탕 3)를 골라 바로 미리 보고, 저장하면 모든 기기에서 그 색으로 열린다

## 한 일
- 메뉴에 `설정`을 더하고 설정 화면에 추천 조합 타일 6개(기본·따뜻한 살롱·숲·물빛·플럼·모노)와 `직접 고르기`(포인트 색·바탕 색 펼침 목록)를 두었다. 고르면 요청 없이 앱 전체 색이 바로 바뀌고, 저장하지 않고 떠나면 저장된 색으로 돌아간다.
- `저장`은 포인트 id + 바탕 id 한 쌍을 서버(`GET/PUT /settings/theme`, 한 행 고정 `theme_settings` 테이블)에 저장한다. 저장 중에는 색 선택이 막히고, 성공은 토스트, 실패는 그 자리 문구(떠난 뒤 실패는 토스트)로 알린다. 목록 밖 색 id는 서버가 400으로 거절한다.
- 앱을 열 때 루트 라우트 loader가 서버 색을 받아 입힌 뒤 그린다. 서버가 실패하거나 3초 안에 답하지 않으면 이 기기가 마지막으로 받은 색(없으면 기본 indigo + paper)으로 열고, 설정 화면은 `다시 시도`를 보인다. 개발용 `?accent=&base=` 주소 기능은 지웠다.

## 결정과 한계
- 사용자 선택: 테마는 앱 전체 한 행(`id=1`)이다. 유저별 저장은 인증이 생긴 뒤로 미룬다(그때는 서버 테이블 키·repository 조건만 바뀐다). 바탕 테마는 코드에서 `bg`(`bgThemes`)로 부르고, 앱 시작 색 정하기는 `main.tsx` 대신 루트 loader(`shouldReload: false`)에 두었다.
- 검증: executor 자동 테스트(클라이언트 206개, 테마 API 4개)와 designer의 실제 화면 확인(가짜 API, Chrome 1280px·360px). QA는 독립 비운영 DB·환경이 없어 완료 조건 15개를 브라우저로 확인하지 못했다(실제 서버 저장·다른 기기·서버 중지·3초 초과 화면은 미확인).
- 반영하지 않은 지적: 오프라인에서 `다시 시도`가 대기 상태일 때 진행 표시가 안 보이는 것(R6, 앱 전체 오프라인 처리로 별도 논의), 저장 뒤 포커스 위치·360px 목록 아래 여백(디자인 밖 취향). 루트 loader가 API·공용 UI를 불러 첫 번들이 한 파일(587kB)로 합쳐져 빌드 경고가 난다.

## 바뀐 파일
- `shared/contracts/settings/`, `server/src/settings/`, `server/db/schemas/theme-settings.schema.ts`와 마이그레이션, `server/test/settings.e2e-spec.ts`
- `client/src/features/settings/`, `client/src/routes/__root.tsx`·`_app.tsx`·`_app.settings.tsx`, `client/src/shared/ui/theme.stylex.ts`

<!-- c2h:stats {"rounds":2,"max":3,"qa":true,"basis":"reviewed","checks":["reviewer","designer","qa"]} -->

<!-- c2h:sealed 20261203T070431162000Z-725d6e5ecc11 -->
