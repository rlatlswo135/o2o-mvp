# S036 — 새 디자인 방향과 고객 화면 재편성(테마 두 축 준비)

## 계획과 범위

### 사용자 요구와 가치
- 사용자 요청: 현재 디자인을 갈아엎는다. 먼저 구현된 customers 기준으로 재편성하고, 그 결과를 reservations 등 이후 화면에 쭉 적용한다.
- 디자인은 사용자가 테마를 설정할 수 있는 형태여야 한다. 포인트 색과 그 밖의 색(바탕)을 각각 바꿀 수 있어야 한다. 지금은 color-picker가 아니라 준비된 선택지를 고르는 방식이다.
- 이 스토리의 가치: 이후 모든 화면이 따를 새 디자인 기준이 고객 화면으로 확정되고, 색이 '포인트'와 '바탕' 두 축으로 갈려 있어 다음 스토리(S037)에서 설정 기능만 얹으면 된다.

### 기존 코드와 제약
- 색·모서리·그림자 토큰은 `client/src/shared/ui/theme.stylex.ts`의 `stylex.defineVars`(`colors`·`controls`·`radii`·`shadows`) 한 벌(코랄 살롱)이다. 36개 파일이 import한다. 테마를 바꾸는 장치는 없다.
- 테마 밖에 색 값이 직접 적힌 곳(이 스토리 대상): `client/src/styles.css`(body 배경·글자색), `client/src/features/customers/customer-list.tsx`(아바타 sand·sage), `client/src/shared/ui/`의 `table/table.tsx`·`skeleton/skeleton.tsx`·`input/input.tsx`·`error-state/error-state.tsx`·`field/field.tsx`·`segmented-control/segmented-control.tsx`, `client/src/shared/brand/brand.tsx`.
- 이 스토리 대상이 아닌 색 값: `client/src/features/auth/login-page.tsx`, `client/src/features/reservations/`의 `#fff` 3곳.
- 고객 화면 호출 경로: `client/src/routes/_app.customers.tsx` → `features/customers/customers-page.tsx` → `customer-list.tsx`(공용 `DataTable`) + `forms/`(`customer-form.tsx`를 `create-customer-form.tsx`·`edit-customer-form.tsx`가 감쌈, 공용 `Sheet`).
- 상단 메뉴는 `client/src/routes/_app.tsx`의 `AppShell`이고 고객·시술·예약이 함께 쓴다. 공용 UI(`client/src/shared/ui/*`, 진입점 `index.ts`)도 세 화면이 함께 쓴다. 따라서 고객 화면만 따로 바꿀 수 없다.
- 고객 데이터는 `id`·`name`·`phone`뿐이다(`shared/contracts/customer/customers.schema.ts`). 화면에 더 보여 줄 필드가 없다.
- 고객 동작 테스트는 `client/src/features/customers/customers.test.ts`(목록 조회·등록·수정·삭제·한 명 조회)에 있고 HTTP 경계에서 검증한다. 화면 모양에 의존하지 않는다.
- 제품 규칙(`docs/v1-spec.md` 2절·6절): 테마는 시각 표현만 바꾸고 기능·배치는 유지한다. 오류·경고·성공의 의미와 가독성은 테마와 별도로 유지한다. 모바일 약 375px에서 페이지 가로 넘침이 없어야 하고 표만 가로 스크롤을 허용한다.
- 클라이언트 규칙은 `client/AGENTS.md`를 따른다(StyleX, `routes → features → shared` 단방향, 파일 이름·타입 규칙).
- body 바탕·글자색은 일반 CSS(`client/src/styles.css`)에 있고, StyleX `defineVars`의 변수 이름은 해시라 일반 CSS에서 이름으로 참조하기 어렵다. 완료 조건 4(페이지 전체 바탕)와 6(`styles.css` 색 값 0건)을 함께 맞추는 방식은 executor가 정한다.
- 서버 CORS는 `http://localhost:3000` 출처만 허용한다(`server/src/main.ts`).
- 축에 걸친 기존 토큰: `focusRingSoft`(포인트 색 기반 rgba), `overlay`·`shadows`(글자색 기반 rgba), `onPrimary`(채움 위 글자색 하나뿐).
- 디자인 기준 파일: `.harness/design/base.css`만 있고 `.harness/design/DESIGN.md`는 없다. 이전 방향 기록·참고 이미지(`docs/design-refs/`)는 삭제된 상태다.
- 이 문서에서 `DESIGN.md`는 제품 방향 기록(`.harness/design/DESIGN.md`), `design.md`·`preview.html`은 이 스토리의 설계와 시안(`.harness/stories/S036/design.md`·`.harness/stories/S036/preview.html`)을 가리킨다.
- 시드는 고객뿐이다(`server/db/seeds/customers.seeds.ts`, 15명). 시술·예약 시드는 없다.
- `/login`(`client/src/features/auth/login-page.tsx`)에는 등록 패널이 없다.
- 미확인: `shared/ui`의 `dialog`·`notice`·`choice`·`select`·`textarea`·`amount-field`·`badge` 내부 구조와 시술·예약 화면의 세부 스타일은 읽지 않았다(직접 적힌 색 값이 없다는 것만 확인). 고객 화면은 이 중 일부를 쓰지 않는다.

### 범위 / 제외 범위
- 범위
  - 전면 리디자인: 디자이너가 고객 화면을 핵심 화면으로 새 제품 방향 시안을 내고 사용자가 고른다. `.harness/design/DESIGN.md`·`base.css`를 그 방향으로 정리한다.
  - 고객 화면(`/customers`: 머리말, 목록 표, 등록·수정 패널, 로딩·빈·오류 상태, 토스트)을 고른 방향으로 재편성한다.
  - 상단 메뉴(`AppShell`)와 고객 화면이 쓰는 공용 UI를 같은 방향으로 바꾼다.
  - 색 토큰을 포인트 축과 바탕 축으로 나누고, 각 축의 선택지 값을 정의한다. 포인트 선택지 4~6개, 바탕 선택지 3개(모두 밝은 바탕)이며 구체 색은 디자이너가 `design.md`에 확정한다.
  - 위 '이 스토리 대상' 파일의 직접 적힌 색 값을 토큰으로 옮긴다.
- 제외 범위
  - 테마를 고르는 화면·저장·서버 연동(S037). 이 스토리가 끝나도 사용자가 테마를 바꿀 방법은 없다.
  - 시술·예약·로그인 화면의 구성 재편성(S038~S040). 이 화면들은 공용 UI와 토큰이 바뀌는 만큼만 달라진다.
  - 어두운 바탕, color-picker, 글꼴 선택.
  - 서버·공유 계약 변경, 새 의존성 추가.
  - 고객 기능 변경(검색·삭제 버튼·새 필드 등). 지금 화면에 있는 기능만 유지한다.

### 계획에서 정한 것
- 상단 메뉴와 공용 UI까지 이 스토리에서 바꾼다. 이유: 고객 화면이 그 위에 올라가 있어 분리할 수 없다.
- 시술·예약·로그인 화면은 구성은 그대로 두되 깨지면 안 된다(완료 조건 5). 이유: 뒤 스토리 전까지도 쓸 수 있어야 한다.
- 오류·경고·성공 색은 두 축 어디에도 속하지 않고 모든 조합에서 같다. 이유: `docs/v1-spec.md` 6절.
- 기본 조합(아무것도 고르지 않은 상태)은 사용자가 고른 시안의 색이다. 이유: 설정 기능이 없는 동안 보이는 유일한 모습이다.
- 선택지 값은 이 스토리에서 모두 정의한다. 이유: 새 디자인이 모든 조합에서 읽히는지 지금 확인해야 S037이 설정 기능만 다루면 된다.
- 모든 포인트×바탕 조합에서 본문 글자와 바탕, 포인트 색 바탕 위 글자의 명도 대비는 4.5:1 이상이다. 이유: 선택지를 준 뒤 읽을 수 없는 조합이 나오면 안 된다.
- 조합 확인 수단은 개발 서버에서만 동작하는 주소 값이다: `/customers?accent=<포인트 id>&base=<바탕 id>`. id는 `design.md`의 선택지 id다. 앱의 어느 경로로 처음 열어도 읽고(`/treatments?accent=<id>`도 같다) 메뉴로 이동해도 조합을 유지한다. 메뉴 이동 뒤 주소에는 값이 남지 않아도 되고, 그 상태에서 새로고침하면 기본 조합이다. 운영 빌드에서는 이 값을 무시하고 기본 조합을 보여 준다. 한쪽만 주면 나머지는 기본값이고, 모르는 id는 기본값이다. 값 없이 새로고침하면 기본 조합이다. 화면에 전환 버튼을 넣지 않는다. 내부 구현은 executor가 정한다. 이유: 설정 화면은 S037이고, QA 계약이 구현 전에 조작 절차를 적을 수 있어야 한다.
- 조합 전체의 대비는 `design.md`의 대비 표로 확인하고, 브라우저 확인은 기본 조합과 대비가 가장 낮은 조합 두 개만 한다. 이유: 최대 18개 조합을 브라우저로 모두 도는 것은 과하다.
- 시술·예약 화면의 회귀 확인은 있는 데이터 그대로(시드가 없으면 빈 상태) 한다. 데이터를 새로 만들지 않는다. 이유: 목록 표는 고객 화면과 같은 공용 `DataTable`이라 행이 있는 모습은 고객 화면에서 확인된다.
- 화면 문구는 의미가 같으면 디자이너가 다듬을 수 있다. '로그인 연결 전' 표시는 유지한다. 이유: 인증이 아직 없다는 사실 표시다.
- 이전 디자인 기록(S030 결과·참고 이미지)은 복원하지 않는다. 이유: 버리기로 한 방향이다.

### 의존 스토리 / 남은 결정
- 의존: 없음(기존 customers 화면·공용 UI 위에서 진행).
- 남은 결정: 없음. 시각 방향은 디자이너 시안에서 사용자가 고른다.

### 완료 조건
1. Given 시드 고객 15명이 있고 Given 화면 폭 1280px일 때 When `/customers`를 열면 Then 머리말·목록·등록 버튼·건수·페이지 크기·페이지 이동이 승인된 `design.md`·`preview.html`의 구성과 색으로 보인다.
2. Given 화면 폭 375px일 때 When `/customers`를 열고 등록 패널을 열었다 닫으면 Then 페이지 가로 스크롤이 생기지 않고(표 안쪽만 허용) 모든 버튼·입력을 누를 수 있다.
3. Given 새 디자인의 고객 화면에서 When 고객을 등록하고, 수정하고, 이미 있는 전화번호로 등록을 시도하고, 목록 조회가 실패한 뒤 다시 시도하면 Then 각각 재디자인 전과 같은 결과(목록 맨 위 추가·같은 자리 갱신·전화번호 입력의 중복 오류와 입력 유지·실패 안내 뒤 목록 표시)가 나오고, 패널을 닫으면 포커스가 누른 버튼으로 돌아온다.
4. Given 개발 서버의 `/customers`와 상단 메뉴에서 When 주소 값 `accent`로 포인트 선택지만 바꾸면 Then 포인트 역할 요소(디자이너가 `design.md`에 적은 목록)의 색만 바뀌고 바탕·글자·경계와 오류·경고·성공 색은 그대로다. When 주소 값 `base`로 바탕 선택지만 바꾸면 Then 페이지 바탕·패널·경계 계열만 바뀌고 포인트 색과 오류·경고·성공 색은 그대로다. 이때 내용 아래 빈 영역과 스크롤 끝까지 페이지 전체 바탕이 고른 바탕 색이고 이전 색이나 흰색 띠가 보이지 않는다. 등록·수정 패널과 그 뒤 오버레이, 토스트도 고른 조합을 따른다. 어느 쪽이든 요소의 위치와 크기는 달라지지 않는다.
5. Given 새 디자인이 기본 조합으로 적용된 뒤 When 1280px와 375px에서 `/treatments`·`/reservations`를 열어 등록 패널을 열고, `/login`을 열면 Then 화면 구성은 재디자인 전과 같고, 페이지 가로 넘침·겹친 요소·바탕과 구분되지 않는 글자가 없다.
6. Given 구현이 끝난 뒤 When `client/src/styles.css`·`client/src/routes/_app.tsx`·`client/src/features/customers/`·`client/src/shared/ui/`(`theme.stylex.ts`와 테스트 파일 제외)·`client/src/shared/brand/`에서 색 값(`#hex`·`rgb()`·`rgba()`·`hsl()`·`hsla()`·`oklch()`·색 이름 `white`·`black`)을 찾으면 Then 한 건도 없다.
7. Given `design.md`의 대비 표(모든 포인트×바탕 조합의 본문 글자/바탕, 보조 글자/바탕, 포인트 위 글자/포인트, 포인트 색 글자/그 글자가 놓이는 바탕, 그리고 바탕 선택지별 오류·경고·성공 글자/페이지 바탕·패널 바탕)가 있을 때 When 표의 값을 보면 Then 모든 칸이 4.5 이상이고, `theme.stylex.ts`의 선택지 값이 표의 색 값과 같다.

### Design
- 화면 작업: 있음 — 고객 화면·상단 메뉴·공용 UI의 시각 규칙이 전부 바뀐다
- QA: 생략 — 화면만 바뀌고 API와 동작은 그대로라 지금은 QA까지 필요 없다(사용자 선택)
- designer 선택 여부·담당: 선택됨. 과제 유형은 전면 리디자인(`scope: "product"`)이다.
- 유지할 것: 고객 화면의 기능과 콘텐츠(이름·전화번호 목록, 건수, 페이지 크기, 페이지 이동, 등록·수정 패널, 로딩·빈·오류·다시 시도, 토스트), 메뉴 항목(고객·시술·예약)과 '로그인 연결 전' 표시, 키보드 조작·포커스 표시·포커스 복귀·`aria` 속성, 375px 대응.
- 바꿀 것: 색·글자 단계·간격·모서리·그림자·영역 배치 등 시각 규칙 전부.
- 디자이너가 `design.md`에 확정할 것: 포인트 선택지 4~6개와 바탕 선택지 3개의 id와 색 값, 포인트 선택지별 그 위에 올라가는 글자색, 기본 조합, 포인트 역할 요소 목록, 축별 토큰 이름과 `base.css` 변수의 대응, 포커스 링·오버레이·그림자가 어느 축을 따르는지(또는 고정인지), 주 버튼 채움(지금의 `primary`, 글자색과 같은 어두운 색이며 기존 주석은 포인트 색을 버튼 채움에 쓰지 않는다고 적는다)이 포인트 축인지 고정인지, 모든 조합의 대비 표(본문 글자/바탕, 보조 글자/바탕, 포인트 위 글자/포인트, 포인트 색 글자/그 글자가 놓이는 페이지 바탕·패널 바탕·포인트 옅은 바탕. 글자가 없는 포인트 요소는 뺀다. 포인트 색 글자 행은 고객 화면만이 아니라 `client/src` 전체에서 글자색으로 쓰는 포인트 토큰을 모두 포함한다: 지금은 `accent`·`accentText`이고 시술·예약·로그인 화면도 쓴다)와 그중 대비가 가장 낮은 조합, 바탕 선택지별 오류·경고·성공 글자의 대비(페이지 바탕·패널 바탕 위).
- 시안 확인: `base.css`의 확인용 테마(어두움·loud) 대신 이 스토리의 포인트·바탕 선택지 조합으로 확인한다. 어두운 바탕은 범위가 아니다.
- 화면 구성 시안과 사용자가 고른 안: 디자이너 단계에서 정한다.

### 검증 계획

| 시나리오 | 사전 상태·데이터 | 행동 순서 | 관찰 가능한 기대 결과 | 실패·경계·복구 갈래 | 수준·담당·명령/절차 |
| --- | --- | --- | --- | --- | --- |
| 새 디자인의 고객 화면 | 시드 고객 15명 | 1280px·375px에서 `/customers` 열기, 페이지 크기 변경, 다음 페이지 이동 | 승인된 design·preview와 같은 구성·색, 375px에서 페이지 가로 넘침 없음 | 공백 없는 30자 이름으로 고객을 등록한 뒤 375px에서 그 행의 수정 버튼이 화면 안에 보임(이름 길이 제한이 없어 실제로 생길 수 있다) | executor 브라우저 · 화면 캡처 |
| 고객 등록·수정 유지 | 시드 고객 15명 | 등록 패널 열기 → 저장 → 수정 패널 열기 → 저장 → 닫기 | 목록 반영, 성공 토스트, 포커스 복귀 | 이미 있는 전화번호: 입력 유지 + 항목 오류, 고친 뒤 다시 저장 성공. 서버 중지 상태에서 목록 열기: 실패 안내 → 서버 기동 후 다시 시도로 목록 표시 | executor 브라우저 · 화면 캡처 |
| 두 축이 따로 바뀜 | 기본 조합 | `/customers?accent=<id>`로 포인트만 변경 → `/customers?base=<id>`로 바탕만 변경 → `design.md`가 적은 대비 최저 조합 열기 → 그 조합에서 등록 패널을 열어 저장하고 토스트 보기 → 메뉴로 시술 화면 이동 | 완료 조건 4와 같음. 대비 최저 조합에서 본문·보조 글자·포인트 위 글자가 `design.md` 대비 표의 색 값으로 보임. 패널·오버레이·토스트도 그 조합을 따름. 메뉴 이동 뒤에도 조합 유지 | 모르는 id(`?accent=none`)는 기본 조합. 메뉴 이동 뒤 주소에 값이 없는 상태에서 새로고침하면 기본 조합(저장은 S037) | executor 브라우저 · 화면 캡처 |
| 다른 화면이 깨지지 않음 | 있는 데이터 그대로(시술·예약 시드 없음 → 빈 상태) | 1280px·375px에서 `/treatments`·`/reservations` 열고 등록 패널 열기, `/login` 열기 | 구성 유지, 넘침·겹침·안 읽히는 글자 없음 | 없음 | executor 브라우저 · 화면 캡처 |
| 기존 동작 회귀 없음 | 없음 | 자동 테스트 실행 | 전부 통과 | 없음 | executor · `client/`에서 `vp check`, `vp test --run`, `vp run build` |
| 운영 빌드는 주소 값을 무시 | 빌드 결과 | 개발 서버를 끄고 `client/`에서 `vp run build` 뒤 `vp preview --port 3000`으로 `/customers?accent=<기본이 아닌 id>` 열기(서버가 3000번 출처만 허용한다) | 상단 메뉴 활성 항목·브랜드 마크가 기본 포인트 색이고 페이지 바탕이 기본 바탕 색 | 없음 | executor · 화면 캡처 1장 |
| 직접 적힌 색 값 없음 | 구현 완료 | 아래 색 값 검색 명령 실행 | 출력 0줄 | 없음 | executor · 아래 명령 |
| 대비 표와 구현 값 일치 | `design.md` 대비 표 | 표의 색 값과 `theme.stylex.ts` 선택지 값 대조 | 모든 칸 4.5 이상, 값 일치 | 없음 | executor · 조합별 색 값과 비율 대조 결과를 `implementation.md`에 남김 |

색 값 검색 명령(프로젝트 루트에서 실행):

```
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(|"(white|black)"|: *(white|black);' client/src/styles.css client/src/routes/_app.tsx client/src/features/customers client/src/shared/ui client/src/shared/brand | grep -v -e theme.stylex.ts -e '\.test\.'
```

- executor: 기존 테스트(`customers.test.ts`·`treatments.test.ts`·`shared/ui/*/*.test.tsx`)를 그대로 통과시킨다. 선택적 TDD 대상 없음(동작 변경이 없다).
- 추가 unit/컴포넌트 테스트: 없음. 시각 변경이다. 공용 UI의 마크업이 바뀌어 기존 컴포넌트 테스트가 깨지면 동작 기대는 유지한 채 테스트를 맞춘다.
- 브라우저 담당: executor(QA 생략). 위 표의 브라우저 시나리오를 실제 브라우저에서 1280px·375px로 수행하고 시나리오별 화면 캡처를 `implementation.md`에 남긴다. QA 계약은 만들지 않으며 결과는 독립 QA 통과가 아니라 executor 검증이다. 판정 기준은 `design.md`의 '포인트 역할 요소'·'대비 최저 조합' 절이다.
- 환경·데이터·mock: `server/`에서 `pnpm db:setup`(docker `o2o-dev-db` 기동·마이그레이션·시드, 고객 15명은 `server/db/seeds/customers.seeds.ts`), `pnpm start:dev`(포트 5173: `server/.env`에 PORT가 없어 `server/src/main.ts`의 기본값), `client/`에서 `pnpm start`(http://localhost:3000, `VITE_SERVER_URL=http://localhost:5173/`). 시술·예약 시드는 없다. 실패 주입은 서버 프로세스 중지로 한다.
- 사람 확인 필수 항목: 없음. 시각 방향은 디자이너 시안 선택에서 사용자가 직접 판단한다.
- 학습: 불필요 (클라이언트 시각 변경이며 서버 로직이 없다)
