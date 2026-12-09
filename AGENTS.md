- client/ 작업 전 client/AGENTS.md를 읽는다.
- server/ 작업 전 server/AGENTS.md를 읽는다.
- 제품 범위와 업무 규칙은 docs/v1-spec.md에 있다.
- 패키지 매니저는 pnpm이다.

<!-- c2h:resume:start -->
사용자가 작업 진행·이어서 진행을 요청하면 FLOW.md(c2h doc flow)의 **재개**를 따라 현재 단계를 복원한다. 재개만으로 범위 확대·커밋·푸시를 승인하지 않는다. 하네스 산출물은 `.harness/` 아래에 저장하며 외부 스킬의 `specs/*`·공용 LATEST 경로는 따르지 않는다. 완료 스토리는 result.md만 남는다.
<!-- c2h:resume:end -->
