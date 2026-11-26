# S036 구현 기록

## 단위

| # | 볼 결정 | 제안 | 버린 대안과 이유 | 상태 | 커밋 |
| --- | --- | --- | --- | --- | --- |
| 1 | 두 축 토큰을 어떻게 나누고 선택지를 어디에 둘지 | `theme.stylex.ts`의 이름은 그대로 두고 값만 새 방향(indigo+paper)으로 바꾼다. 선택지는 같은 파일에 `accentThemes`(6)·`baseThemes`(3)를 id → `stylex.createTheme(colors, 그 축의 토큰만)` 맵으로 둔다. 버튼 높이는 `controls.buttonHeight`·`buttonHeightSmall`을 새로 두고, 높이 값은 1024px 미디어 조건으로 바뀐다 | `colors`를 두 개의 `defineVars`로 쪼개기: 36개 파일의 import가 바뀌고 design.md '토큰 대응'(이름 유지)과 어긋난다. 선택지를 별도 파일에 두기: 완료 조건 6의 색 값 검색은 `theme.stylex.ts`만 제외한다 | 승인 | 873e5d2 |
| 2 | 테마를 어디에 입히고 페이지 전체 바탕을 어떻게 칠할지, 개발용 주소 값을 어디서 읽을지 | `<html>`에 바탕 테마와 바탕·글자색 클래스를, `<body>`에 포인트 테마 클래스를 붙인다(대화상자·토스트·스크롤 끝까지 같은 조합을 따른다). `styles.css`에서 색 값을 지운다. 주소 값은 `src/_dev/`에서 앱 시작 때 `window.location.search`를 한 번 읽고 개발 서버(`import.meta.env.DEV`)에서만 쓴다. 모르는 id는 기본값이다 | 앱을 감싼 div에 테마 입히기: 스크롤 끝과 바깥 영역이 흰 띠로 남는다. 라우터 search params로 받기: 메뉴로 이동하면 값이 사라지고 화면마다 search 스키마가 다르다 | 승인 | 53f919b, 05b23e4 |
| 3 | 공통 틀의 모양과 다른 화면의 여백을 어디서 줄지 | AppShell을 1024px 이상에서는 왼쪽 세로 메뉴(208px), 미만에서는 위쪽 머리와 가로 탭으로 바꾼다. 브랜드 마크에서 반사광을 뺀다. 본문 영역은 여백이 없는 `surface`로 화면 끝까지 채운다. 시술·예약 페이지는 각자의 페이지 루트에 바깥 여백(24/16px)과 `bg` 바탕을 둔다 | AppShell이 화면별 여백 여부를 받기(prop·라우트 정보): 고객 화면 하나 때문에 틀이 화면을 알게 된다. 이후 S038~S040에서 다시 지울 분기다 | 승인 | 012233a |
| 4 | 공용 컨트롤의 크기·모서리·포커스 표현 | Button·Input·Field·Select·`control-styles`를 새 단계(버튼 32/40, 작은 버튼 28/36, 입력 40/44, 모서리 4px, 13·12·16px 글자, 2px 포인트 색 외곽선 포커스)로 맞춘다. 오류 입력은 오류색 2px 경계로 표시한다 | 대안 없음(기존 패턴) | 승인 | dfe5cf6 |
| 5 | 등록·수정 패널의 형태 | 공용 `Sheet`를 720px 이상에서는 가운데 창(폭 440px, 모서리 8px, 높이는 내용만큼), 미만에서는 아래 시트로 바꾼다. 동작(모달·포커스 가둠·복귀·저장 중 닫기 막음)은 그대로 둔다 | 대안 없음(사용자가 시안에서 가운데 창을 골랐다) | 승인 | 6174cc7 |
| 6 | 목록 공용 부품의 모양과 상태 표현 | DataTable·Table·Skeleton·EmptyState·ErrorState를 새 표(머리 32px, 행 40/48px, 카드·그림자 없음, 페이지 이동 28/36px 버튼)와 상태 모습으로 바꾼다. EmptyState의 포인트 색 장식, 안내 문구 앞의 `i` 원을 뺀다. 새로고침 실패는 `warning-soft` 한 줄이다 | 대안 없음(기존 패턴) | 승인 | bb1cd38 |
| 7 | 고객 화면의 머리말을 어디에 둘지 | 제목·건수·설명·페이지 크기를 `DataTable.Header` 안에 한 줄로 두고 등록 버튼은 `actions`로 넘긴다(머리말 막대가 곧 목록 머리다). 카드·`CUSTOMERS`·아바타·`+`를 빼고, 이름은 줄바꿈되며 수정 버튼을 밀어내지 않는다 | 제목을 페이지에 두고 건수·페이지 크기만 목록 머리에 두기: 디자인의 한 줄 막대(제목 옆 건수)를 만들려면 페이지가 목록 상태를 알아야 한다 | 승인 | 57af798 |
| 8 | 고객 폼 대화상자 안쪽 구성 | `customer-form.tsx`를 머리(제목 + 16px 선 SVG 닫기)·본문(본문만 스크롤)·발(취소 → 저장, 아래 보관 안내) 구성으로 바꾸고 안내 상자를 `surface-2`로 둔다 | 대안 없음(기존 패턴) | 승인 | 4064b1e |
| 9 | 토스트 모습 | `surface` 바탕, 왼쪽 안쪽 3px 상태색 띠, 모서리 8px, `shadow-2`, 폭 360px(720px 미만은 좌우 16px만 남긴 전체 폭)로 바꾼다. 위치·시간·닫는 방식은 그대로다. 상태 아이콘 원은 고정 색의 옅은 바탕으로 둔다 | 대안 없음(기존 패턴) | 승인 | 5177af9 |
| 10 | 고객 화면이 쓰지 않는 공용 UI와 다른 화면 | dialog·notice·choice·textarea·amount-field·badge·segmented-control의 구성은 그대로 두고, 토큰과 모서리·높이·글자 단계만 따르게 한다. 남은 직접 적힌 색 값(segmented-control 등)을 토큰으로 옮긴다. 시술·예약·로그인은 깨짐만 확인하고 고친다 | 대안 없음(design.md '구현자 전달사항') | 승인 | f8ea392 |

refactor 원칙(단위 2 회신 20261126T012309324000Z-d59f0623e0b3): 토큰·선택지는 `shared/ui`에 두고, 문서(html·body)에 테마를 입히는 책임은 앱 시작 코드(`src/apply-document-theme.ts`를 `main.tsx`에서 첫 렌더 전에 한 번 호출)에 둔다. 런타임 설정이 아직 없으므로 hook·구독을 미리 만들지 않는다. 같은 `colors` 그룹의 테마 둘을 한 `stylex.props` 호출에 넣지 않는다.

refactor 원칙(단위 3 회신 20261126T015426858000Z-ed97b1bf2b27): `shared/ui/breakpoints.stylex.ts`(`defineConsts`: `narrow` 719px 이하, `compact` 1023px 이하)를 두고, 수정하는 파일에서 같은 미디어 조건은 이것을 재사용한다. 이름만 같은 399px 별도 조건은 그대로 둔다. 손대지 않는 파일까지 한꺼번에 옮기지 않는다. AppShell은 공통 틀만, 화면 여백·바탕은 각 화면이 맡는다.

refactor 원칙(단위 7 회신 20261126T024457020000Z-f424ead20d5b, 변경 없음): 화면마다 위치·문구가 다르면 공용 부품(Count·PageSize 등)을 각 화면에서 조합한다. 실제 배치가 같아질 때 Header 기본 제공을 다시 판단한다. Pagination은 하단(Footer) 책임으로 둔다.

브라우저 검증(검증 계획 표의 시나리오)은 마지막 단위 뒤에 한 번에 실행하고, 각 단위에서는 타입 검사·관련 테스트·필요한 화면 확인만 한다.

## 구현 판단

- 검증 명령: `vp`가 PATH에 없어 `client/`에서 `pnpm exec vp …`로 실행한다. `vp check`는 건드리지 않은 생성 파일 `src/routeTree.gen.ts`의 포맷 문제로 실패하므로(이 스토리 전부터 있음), `vp check --no-fmt` + 바꾼 파일만 `vp check <경로>`로 포맷을 확인한다. 린트 경고 8건은 기존 테스트 파일의 것이다.
- 단위 1: 선택지 테마는 `createTheme`가 정적 값만 받으므로 조합마다 값을 풀어 적었다. 다른 토큰을 참조한 값은 선언된 요소에서 풀려 다른 축 클래스가 덮어도 따라오지 않으므로 같은 색을 쓰는 토큰(`primary`·`accent`·`accentText`·`focusRing`)마다 값을 적는다. 바탕 선택지는 `colors`·`shadows` 두 그룹의 테마를 한 쌍으로 둔다. 사용자 수정 요청으로 `radii` → `radius`(이름만, 19개 파일)로 바꾸고 바탕 선택지를 `{ colors, shadows }` 객체로 묶었다(`createTheme`는 변수에 바로 묶여야 해서 객체 안에서 직접 부를 수 없다).
- 단위 2: 테마 적용은 처음에 `shared/ui/document-theme`의 `DocumentTheme` 컴포넌트로 만들었고, refactor 회신으로 `src/apply-document-theme.ts`의 `applyInitialDocumentTheme`를 `main.tsx`에서 첫 렌더 전에 한 번 부르는 방식으로 바뀌었다(html에 바탕 테마 + 바탕·글자색, body에 포인트 테마; 기본값 상수 `DEFAULT_*` 제거). 회신 뒤 브라우저 재확인: 기본·`?accent=terracotta`·`?base=mist`·조합 후 메뉴 이동·모르는 id 모두 이전과 같은 색.
- 단위 3: 1024px 미만에서 메뉴 영역은 `grid`(브랜드·'로그인 연결 전' 첫 줄, 탭 둘째 줄), 이상에서는 `flex` 세로다. 본문 영역은 `flex` 세로이고 시술·예약 페이지 루트가 `flexGrow: 1`로 남는 높이를 `bg`로 채운다(짧은 화면에서 아래에 `surface` 띠가 보이지 않게). 시술·예약에 최대 폭은 두지 않았다(design.md가 여백만 권장, 구성 재편은 S038~S040). 고객 화면은 단위 7에서 머리말을 목록 머리로 옮길 때까지 여백 없이 보인다. 브랜드는 로그인 화면도 같은 컴포넌트라 함께 바뀐다. 같은 `colors` 그룹의 두 테마를 한 요소에 주면 `stylex.props`가 뒤의 것만 남기므로 요소를 나눴다. 주소 값은 `src/_dev/dev-theme.ts`가 시작 때 한 번 읽고 `import.meta.env.DEV`가 아니면 읽지 않는다(운영 빌드 산출물에 `"accent"` 조회 코드 없음 확인).
- 단위 4: 포커스는 design.md '포커스'(2px 포인트 색 외곽선, 2px 띄움)와 시안 `:focus-visible`대로 입력에도 외곽선만 쓰고, 기존 3px 옅은 고리는 뺐다(외곽선과 겹쳐 보인다). `focusRingSoft`·`dangerRingSoft` 토큰은 단위 1 결정대로 남긴다. 오류 입력은 시안 `.field.invalid`대로 1px 경계 + 안쪽 1px 오류색이다. 입력 경계 기본색은 `border-strong`(`colors.borderHover`)이고 hover 변화는 시안에 없어 뺐다. 보조 버튼 경계는 시안 `.btn`대로 `border`, 글자는 13px(보조 500·주 650). 저장 중 버튼은 변형 색을 유지한다(시안 `.btn.loading`은 주 버튼 예시뿐). Field는 design.md 항목 순서(입력 → 오류 → 도움말)로 DOM 순서만 바꾸고 `aria-describedby` 순서는 그대로 둔다. 오류 문구 앞 `!` 원은 시안 `.err`에 없어 뺐다(문구가 오류를 말한다). 필수 `*`는 오류색(design.md 'accent를 바꿔도 바뀌지 않는 것'). 읽기 전용 입력의 직접 적힌 `#fbf7f3`을 `neutralSurface`로 옮겼다. 입력 글자의 719px 16px 덮어쓰기는 `controls.fontSize`가 이미 16px라 지웠다.
- 단위 5: 가운데 창은 dialog의 `inset: 0` + `margin: auto` + `height: fit-content`로 둔다(브라우저 기본 모달 가운데 배치와 같은 방식이라 Drawer 구조를 바꾸지 않는다). 패널 최대 높이는 dialog와 같은 값(넓은 화면 `100dvh - 32px`, 좁은 화면 `92dvh`)으로 묶어 본문만 스크롤된다. 넓은 화면 열림 움직임은 오른쪽에서 밀기 대신 8px 떠오르기(160ms)로 바꾸고, 움직임 줄이기 설정이면 없다. 아래 시트의 손잡이는 시안에 없지만 design.md가 지우라고 하지 않아 좁은 화면에서만 그대로 둔다. Drawer 인라인 스타일(`maxHeight`·`maxWidth`·`height`·`marginRight`)은 기존 초기화가 이미 지운다.
- 단위 6: 표·뼈대·상태·띠·페이지 이동이 각자 좌우 24px(1024px 미만 16px)와 아래 선을 갖고 사이 간격 없이 쌓인다(시안 `.table`·`.sk-row`·`.state`·`.notice`·`.foot`). 머리 줄(`DataTable.Header`·`Count`·`PageSize`)과 목록 섹션 간격은 단위 7(머리말 막대)에서 바꾼다. 오류 상자의 딱지 `불러오기 실패`는 `ErrorState`의 선택 prop `label`로 두고 `RetryErrorState`가 넘긴다(다시 시도 문구처럼 재시도 부품이 이미 문구를 갖는다). 상태 문구(`다시 불러오는 중이에요.` 등)는 design.md대로 상자에서는 버튼 아래 12px로 보이고 띠에서는 지금처럼 숨긴다. `!` 원과 빈 목록 장식을 빼며 `error-state.test.tsx`의 기호 확인 두 줄을 딱지·숨긴 점 확인으로 바꿨다. 뼈대 로딩 문구는 화면에서 숨기고(design.md '화면 낭독용') 막대는 1.4s로 깜빡이며 움직임 줄이기면 멈춘다. 시술·예약은 카드 안쪽 여백과 표 칸 여백이 겹쳐 보이는데 단위 10에서 고친다.
- 단위 7: 제목 `고객`과 설명은 `CustomerList`가 `DataTable.Header` 안에 그린다(건수가 제목과 설명 사이라 페이지가 한 덩어리로 넘길 수 없다). 페이지 크기는 등록 버튼과 함께 `actions`에 넣어 오른쪽 끝에 둔다(두 항목에 각각 `margin-left: auto`를 주면 남는 폭이 둘로 나뉜다). 설명은 넓은 화면에서 남는 폭을 차지하며 말줄임, 1024px 미만에서는 둘째 줄 전체 폭으로 줄바꿈한다. 열 폭(전화번호 200px·관리 96px, 1024px 미만은 내용 폭)은 열 `meta.width` → `TableHeaderCell width`로 넘긴다. 페이지 크기 선택은 `Select`에 `size="small"`(28/36px)을 더했고, 글자는 13px이되 1024px 미만에서는 iOS 확대를 막으려 16px이다. 목록 섹션 간격은 0, 포커스 외곽선은 안쪽(-2px)이다. 구분점 `·`을 빼며 `data-table.test.tsx`의 확인 한 줄을 지웠다. 시술·예약도 같은 머리 막대를 쓰고 페이지 크기는 건수 옆에 남는다(단위 10에서 깨짐만 본다).
- 단위 8: 머리 여백·본문 여백·발 여백은 시안(`.dialog-head` 16/16/8/24, `.dialog-body` 12/24/24, `.dialog-foot` 16/24)대로 화면 폭과 관계없이 같고, 좁은 화면에서만 발 아래 여백이 안전 영역을 따른다. 닫기 버튼은 시안 `.icon-btn`대로 버튼 높이(32/40px) 정사각, 모서리 4px다. 버튼은 각각 감싸는 칸에 두어 넓은 화면은 오른쪽 정렬(취소 → 저장), 720px 미만은 반씩 나눈다(`Button`이 바깥 스타일을 받지 않는다). 안내 상자의 `i` 원과 `CUSTOMER`를 뺐다.
- 단위 9: flame-ui Toaster는 컨테이너를 가장자리에서 10px 띄우는 인라인 스타일을 넣고 소비자 style보다 뒤에 덮어써서 바꿀 수 없다. 그래서 카드에 오른쪽 6px 여백을 더해 시안처럼 16px로 맞추고, 720px 미만 폭은 `100vw - 32px`로 좌우 16px만 남긴다. 3px 띠는 시안 `.toast`처럼 그림자와 함께 안쪽 그림자로 그린다. 사용자 수정 요청으로 상태마다 반복하던 그림자 틀을 동적 스타일 `styles.stripe(color)` 하나와 상태 → 색 맵으로 바꿨다. 상태 아이콘 원은 design.md가 허용해 고정 색 옅은 바탕으로 두고 20px로 줄였다.
- 단위 10: 나머지 공용 UI 중 바꿀 것이 남은 곳만 고쳤다. segmented-control은 선택된 칸의 직접 적힌 그림자(rgba)를 `colors.border` 1px 고리로 바꿨다(base.css가 그림자를 대화상자·토스트에만 쓰고 `shadow-1`은 없음). 칸 높이는 `controls.height - 8px`로 묶음 전체가 입력 높이(40/44px)와 같고, 글자는 버튼과 같은 13px다. dialog는 제목 18→16px, 닫기 버튼을 `controls.buttonHeight`(32/40px)로, notice는 닫기 버튼을 `buttonHeightSmall`(28/36px)로 맞췄다. 닫기 글리프(×)는 구성 유지라 SVG로 바꾸지 않았다. choice 스위치 트랙은 `radius.pill`이 4px가 되면서 둥근 썸과 어긋나므로 10px(높이의 절반)로 고정했다. textarea·amount-field·badge·select는 이미 토큰만 쓰고 있어 그대로 둔다. 예약 화면의 `#fff`(고정 `danger` 원 위 글자)·로그인의 직접 색 값은 완료 조건 6 범위 밖이고 깨짐이 아니라 S038~S040에 남긴다. 다른 화면의 실제 모습은 마지막 브라우저 검증에서 본다.

- 검증 중 수정(36b87e5): 브라우저 확인에서 `?base=mist`일 때 대화상자·토스트·보조 글자가 기본(paper) 색이었다. `stylex.props(테마)`가 테마 클래스와 함께 `colors` 그룹 기본값 클래스(`:root, .x1crgg2i`)를 붙이므로, body에 둔 포인트 테마가 body 아래의 바탕 토큰을 모두 기본값으로 되돌렸다. 포인트 테마 클래스도 html에 바탕 테마와 함께 붙인다(두 테마는 서로 다른 토큰만 덮고, 테마 클래스는 두 번 겹친 선택자라 기본값 클래스보다 우선한다). 단위 2의 'body에 포인트 테마' 결정을 바꾼 것이며 사용자 확인 뒤 커밋했다. 기본값 클래스를 문자열에서 빼는 안은 StyleX 내부 이름에 기대므로 버렸다.
- 검증 환경: Chrome DevTools MCP가 이 세션에서 연결되지 않아, 설치된 Chrome을 headless로 띄우고 Node 내장 WebSocket으로 CDP를 직접 조종했다(`records/browser/scripts/`, 새 의존성 없음). API 서버는 `nest start`가 `server/src/reservations/`의 기존 타입 오류 18건(이 스토리와 무관, 미수정)으로 멈춰 이미 만들어진 `dist`를 `node --env-file=.env dist/src/main.js`로 띄웠다. 개발 DB는 초기화하지 않았다(시작 시 고객 17명 — 시드 15 + 이전 검증 2; 검증 중 고객 몇 명이 추가됐다).

## 변경 파일

`client/src/` 기준(단위 1~10 + 검증 중 수정, `873e5d2~1..36b87e5`):

- 테마·적용: `shared/ui/theme.stylex.ts`, `shared/ui/breakpoints.stylex.ts`, `apply-document-theme.ts`, `_dev/dev-theme.ts`, `main.tsx`, `styles.css`
- 공통 틀·브랜드: `routes/_app.tsx`, `shared/brand/brand.tsx`
- 공용 UI: `button`, `input`, `field`, `select`, `internal/control-styles.ts`, `sheet`, `data-table`(`data-table.tsx`·`data-table.engine.ts`·`data-table.test.tsx`), `table`, `skeleton`, `empty-state`, `error-state`(`error-state.tsx`·`retry-error-state.tsx`·`error-state.test.tsx`), `toast`, `dialog`, `notice`, `choice`, `segmented-control`, `badge`
- 화면: `features/customers/customer-list.tsx`, `features/customers/customers-page.tsx`, `features/customers/forms/customer-form.tsx`, `features/treatments/treatments-page.tsx`, `features/reservations/reservations-page.tsx`, `features/auth/login-page.tsx`(`radii` → `radius` 이름만)

## 검증 결과

증거: `records/browser/*.png`(26장), 스크립트 `records/browser/scripts/`. 브라우저는 executor 검증이며 독립 QA가 아니다(story.md에서 QA 생략).

| 완료 조건 · 시나리오 | 명령/절차 | 실제 결과 |
| --- | --- | --- |
| 1 고객 화면 1280px | `verify.mjs` 1: 열기 → 다음 페이지 → 20개씩 | PASS. 넘침 0, `1 / 2 → 2 / 2`, 20행. `01`·`02` |
| 2 375px 넘침·패널 | `verify.mjs` 2·3: 열기 → 등록 패널 열고 닫기 → 공백 없는 30자 이름 등록 | PASS. 넘침 0, 패널 컨트롤 모두 화면 안, 닫은 뒤 포커스 `고객 등록`, 긴 이름 행의 수정 버튼 left 310/right 359(폭 375). `03`~`05` |
| 3 등록·수정·중복·실패 복구 | `verify.mjs` 3~6 | PASS. 등록 → 맨 위 + 토스트 `고객을 등록했어요.` + 포커스 복귀 / 수정 → 같은 자리(3번째 행) 갱신 + 포커스가 그 행 수정 버튼 + 토스트 `고객 정보를 수정했어요.`(스크립트 문구 판정은 `고객을…`만 찾아 FAIL로 찍혔고 캡처 `06`으로 확인) / 중복 전화번호 → 패널 유지·이름·번호 유지·`aria-invalid=true`·`이미 등록된 전화번호예요.` → 번호 고쳐 저장 성공 / API 중지 → `고객 목록을 불러오지 못했어요` → API 기동 후 `다시 시도` → 목록. `07`~`09` |
| 4 두 축 | `verify.mjs` 7 | PASS. accent만: 브랜드 마크·현재 메뉴 띠/옅은 바탕·주 버튼만 바뀌고 바탕·글자·경계·위치·크기 그대로. base만: 페이지·본문·경계·글자 바뀌고 포인트 그대로, 위치·크기 그대로(메뉴 영역은 자기 바탕 없이 페이지 바탕을 보여 줘 스크립트의 `headerBg` 판정만 FAIL — html 바탕이 바뀐 것으로 확인). 2400px 높이에서도 전체가 mist 바탕(`12`). 최저1 `terracotta+mist`: 본문 `#14202a`·보조 `#4d5c69`·주 버튼 `#ad3f1b` 위 `#ffffff`, 대화상자 `#fbfcfd`·오버레이 `rgba(20,32,42,0.42)`, 저장 토스트 `#fbfcfd`, 메뉴로 시술 이동 뒤 유지, 값 없이 새로고침 → 기본, `?accent=none&base=nope` → 기본. 최저2 `terracotta+cream`: 본문 `#231c15`·주 버튼 `#ad3f1b`. `10`~`15` |
| 5 다른 화면 | `verify.mjs` 8: 1280·375에서 `/treatments`·`/reservations` 열고 등록 패널, `/login` | PASS. 넘침 0, 패널 컨트롤 모두 화면 안, 눈으로 겹침·안 읽히는 글자 없음. 로그인 왼쪽 그라데이션·막대는 이전 색 그대로(구성 유지, S038~S040). `20`~`22` |
| 운영 빌드는 주소 값 무시 | dev 서버 중지 → `vp run build` → `vp preview --port 3000` → `/customers?accent=terracotta&base=mist`(`prod.mjs`) | PASS. 페이지 `#f6f6f7`, 브랜드·현재 메뉴 띠 `#4b47d6`. `30` |
| 6 직접 적힌 색 값 | story.md의 grep 명령 | PASS. 0줄 |
| 7 대비 표와 구현 값 | `contrast.mjs`: design.md 선택지 표 ↔ `theme.stylex.ts` 대조, 대비 표 216칸 재계산 | PASS. 값 불일치 0, 표 불일치 0, 최저 4.89. 오류·경고·성공 글자/페이지·패널 18칸도 표와 같음(최저 5.51) |
| 회귀 | `client/`에서 `vp check --no-fmt`, `vp test run`, `vp run build` | PASS. 오류 0(기존 테스트 파일 경고 8), 23파일 194개 통과, 빌드 성공 |

미실행: 실제 휴대폰·Safari(헤드리스 Chrome 모바일 에뮬레이션만), 화면 위 대비 측정(색 값 계산만).

## 리뷰와 반영

종합 검토 1(요청 `20261126T053552878000Z-eb574103e711`): `records/review-1.md`, `records/design-review-1.md`, `records/refactor-1.md`.

| 지적 | 반영 | 근거 |
| --- | --- | --- |
| R1 숨긴 `고객 목록` h2가 `고객` h1보다 먼저 읽힘 | 반영 | 단위 7에서 h1을 목록 머리 안으로 옮기며 생긴 순서 역전이다(story.md 73줄 접근성 유지). `DataTable.Root`에 선택 prop `titleHeading`(기본 true)을 두고, false면 숨긴 h2 없이 섹션 `aria-label`로 이름을 준다. 고객 화면만 false. 시술·예약의 숨긴 h2·caption·페이지 이동 이름은 그대로다. 공용 계약을 바꿔 모든 화면에서 h2를 없애는 안은 다른 화면의 제목 탐색을 바꾸므로 버렸다 |
| R2 입력의 옅은 포커스 고리가 그려지지 않음 | 반영 안 함 | designer가 디자인 기준을 밝혔다: 승인 시안 `:focus-visible`은 2px 외곽선뿐이고 design.md 210줄은 토큰이 포인트 축을 따른다는 뜻이다. 지금 구현이 시안과 같다(단위 4 구현 판단) |
| D1 대화상자가 열린 동안 토스트가 오버레이 아래 | 반영 안 함(후속) | 재디자인 전부터 같은 층 순서다(이전 `toast.tsx`도 `zIndex: 10`). 모달 dialog는 최상위 층이라 z-index로 못 올리고, 공용 Toaster를 최상위 층(popover 등)으로 옮기는 구조 변경이 필요하다. designer도 구조 변경 크기면 후속으로 남겨도 된다고 했다. 결과 정리에 후속 과제로 남긴다 |
| D2 좁은 화면 시트의 손잡이 막대 | 반영 | design.md 92줄(머리는 제목 + 닫기), 끌기 동작이 없는 표시. `sheet.tsx`에서 막대를 지우고, 막대만 확인하던 `sheet.test.tsx`의 '손잡이 장식은 보조기기에서 숨긴다'를 함께 지웠다(승인 acceptance 테스트 아님) |
| D3 오류 상자의 `다시 시도`가 작은 버튼 | 반영 | design.md 76·77줄: 상자는 보통 크기, 새로고침 실패 줄만 작은 버튼. `RetryErrorState`가 `tone`이 warning(띠)일 때만 small |
| D4 페이지 이동 버튼 사이 간격 없음 | 반영 | preview.html 184줄 `.pager { gap: 4px }` |
| F1 Input 오류·비활성 스타일 중복(refactor 자문) | 반영 안 함 | 구조 제안은 자동 반영하지 않는다. 보관: `records/refactor-1.md` |

반영 검증: `vp check --no-fmt` 오류 0(기존 경고 8), `vp test run` 23파일 194개 통과(새 테스트 'titleHeading이 false면…' 1개 추가, 손잡이 테스트 1개 삭제), `vp run build` 성공. 브라우저(`scripts/fix1.mjs`): 고객 화면 첫 제목 `H1:고객`·숨긴 `고객 목록` h2 없음·섹션 이름 `고객 목록`, 시술 화면 `H1:시술`·`H2:시술 목록` 그대로, 페이지 이동 버튼 간격 4px, 375px 시트에 손잡이 없음, 오류 상자 `다시 시도` 32px, 다시 시도 후 목록 표시. 캡처 `40`~`42`.

수정 재리뷰 대상: reviewer(R1을 낸 역할, 공용 `DataTable` 공개 prop 추가), designer(D2~D4를 낸 역할, 화면에 보이는 변경). refactor는 반영한 지적이 없고 구조 변경이 prop 하나라 제외한다. QA 계약 없음. 재리뷰 동안 개발 서버(3000)와 API(5173, `dist`)를 켜 둔다.
