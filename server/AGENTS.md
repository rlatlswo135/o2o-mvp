## 계약

- 경로·입력 검증·응답 모양·오류 종류는 `shared/contracts`(`@o2o/shared/contracts`)의 oRPC 계약이 정한다. 서버에서 같은 검증을 다시 쓰지 않는다.
- 계약을 바꾸면 client도 함께 바뀐다. 계약 변경은 스토리 범위에 명시된 경우에만 한다.

## DB

- 테이블은 `db/schemas/<도메인>.schema.ts`에 둔다. 경로 별칭은 `@db/*`(db), `@/*`(src)다.
- 스키마를 바꾸면 `pnpm db:generate`로 마이그레이션을 만든다. `db/migrations/`의 생성된 파일은 손으로 고치지 않는다.
  - 예외: 행을 넣거나 기존 행을 채우는 데이터 마이그레이션은 `pnpm db:generate --custom --name <이름>`으로 빈 파일을 만들어 SQL을 직접 쓴다. 자동 생성된 구조 마이그레이션은 여전히 고치지 않는다.
- 개발 DB는 `pnpm db:setup`(docker `o2o-dev-db` 기동·마이그레이션·시드)으로 준비한다.
