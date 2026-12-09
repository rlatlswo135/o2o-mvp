# S053 — 입력 자리 표시 글자가 어느 바탕에서도 또렷하게 읽힌다

## 한 일
- 모든 입력 칸(Input·금액 입력·Textarea)의 자리 표시 글자를 옅은 비활성 색에서 보조 글자 색(`colors.textMuted`)으로 바꿨다. 입력 바탕 위 대비가 paper 6.82 · cream 6.79 · mist 6.70:1이 됐다(이전 3.2~3.4). 넣은 값은 본문 글자 색 그대로라 자리 표시보다 진하다.
- 쓸 수 없는(비활성) 칸의 자리 표시는 지금처럼 옅게 두었다(`controlStyles.disabled`에 한 줄). Firefox·Safari 기본 투명도를 없애려고 자리 표시에 `opacity: 1`을 줬다.
- `.harness/design/DESIGN.md` 역할 표와 `base.css` 주석에서 자리 표시를 보조 글자 줄로 옮겼다. `disabledText` 토큰 값은 바꾸지 않았다.

## 결정과 한계
- 비활성 칸은 값도 자리 표시도 옅게 유지(사용자 선택 A: 빈 받은 금액 칸의 "0"이 0원으로 읽히지 않게). 저장 중(읽기 전용) `Input`은 값과 자리 표시가 같은 색이 되는 것을 받아들였다.
- QA가 검증 환경(독립 DB·.env 없음, 포트 3000 사용 중) 때문에 완료 조건 1~4를 모두 blocked로 남겨, 세 바탕의 계산된 색·대비는 화면으로 재지 못했다. 사용자 완료 확인. 색 규칙은 reviewer·designer가 코드와 빌드 CSS로, designer가 로그인 화면(paper)으로 확인했다. Firefox·Safari 화면은 계획상 보지 않았다.

## 바뀐 파일
- `client/src/shared/ui/input/input.tsx`, `client/src/shared/ui/internal/control-styles.ts`
- `.harness/design/DESIGN.md`, `.harness/design/base.css`

<!-- c2h:stats {"rounds":1,"max":3,"qa":true,"basis":"reviewed","checks":["reviewer","designer","qa"],"at":"2026-12-09T09:21:58.561Z","team":{"planner":{"agent":"claude","model":"claude-fable-5-2","effort":"medium"},"executor":{"agent":"claude","model":"claude-opus-5-5","effort":"high"},"reviewer":{"agent":"pi","model":"openai/gpt-6.2-sol","effort":"medium"},"designer":{"agent":"claude","model":"claude-fable-5-2","effort":"medium"},"qa":{"agent":"pi","model":"openai/gpt-6.1-terra","effort":"medium"},"refactor":{"agent":"pi","model":"openai/gpt-6.2-sol","effort":"medium"}}} -->

<!-- c2h:sealed 20261209T092158561000Z-1a1d1469a475 -->
