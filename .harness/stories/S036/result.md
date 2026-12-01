# S036 — 고객 화면과 공통 틀을 새 디자인(indigo + paper)으로 바꾸고 색을 포인트·바탕 두 축으로 나눴다

## 한 일
- 고객 화면을 새 방향으로 재편성했다: 머리말(제목·건수·설명·페이지 크기·등록)이 목록 머리 한 줄, 카드·아바타 없는 표, 가운데 대화상자(720px 미만은 아래 시트), 왼쪽 정렬 로딩·빈·오류 상태, 왼쪽 상태색 띠 토스트. 등록·수정·중복 전화번호·조회 실패 뒤 다시 시도 동작은 그대로다.
- 공통 틀(AppShell)을 1024px 이상 왼쪽 세로 메뉴, 미만 위쪽 머리 + 가로 탭으로 바꿨다. 공용 컨트롤(버튼 32/40px, 입력 40/44px, 모서리 4px, 2px 포인트 색 포커스)과 나머지 공용 UI가 같은 단계를 따른다. 시술·예약·로그인은 구성은 그대로 두고 새 토큰을 따른다.
- 색 토큰을 포인트 축(6개: indigo·teal·terracotta·plum·forest·graphite)과 바탕 축(3개: paper·cream·mist)으로 나눴다. 개발 서버에서만 `?accent=<id>&base=<id>`로 조합을 바꿔 볼 수 있다(운영 빌드는 무시). 모든 조합의 글자 대비는 4.5:1 이상(최저 4.89)이다.

## 결정과 한계
- 대화상자가 열린 동안 뜨는 토스트가 오버레이 아래에 흐리게 깔린다(재디자인 전부터 같음). 공용 Toaster를 최상위 층으로 옮겨야 해서 후속 과제로 남겼다. Input 오류·비활성 스타일 중복 정리 제안은 `refactor-1` 자문으로만 남았다.
- 검증은 헤드리스 Chrome(모바일 에뮬레이션 포함)으로 했다. 실제 휴대폰·Safari와 화면 위 대비 측정은 하지 않았다. API 서버는 `nest start`가 예약 모듈의 기존 타입 오류로 멈춰 이미 빌드된 `dist`로 띄웠다(이 스토리 범위 밖, 미수정).

## 바뀐 파일
- `client/src/shared/ui/`(theme.stylex.ts·breakpoints.stylex.ts와 공용 컴포넌트), `client/src/apply-document-theme.ts`, `client/src/_dev/dev-theme.ts`, `client/src/routes/_app.tsx`, `client/src/features/customers/`

<!-- c2h:stats {"rounds":2,"max":3,"qa":false,"basis":"reviewed","checks":["reviewer","designer"]} -->

<!-- c2h:sealed 20261126T055905407000Z-dda00b1093e2 -->
