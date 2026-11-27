import { z } from "zod";

// 경로의 {id}. path 값은 문자열로 들어오므로 숫자로 변환한다.
// id 컬럼은 Postgres integer라서 그 범위를 넘는 값은 DB 오류(500) 대신 입력 오류(400)로 돌려준다.
export const pathIdSchema = z.object({
  id: z.coerce.number().int().positive().max(2_147_483_647),
});
