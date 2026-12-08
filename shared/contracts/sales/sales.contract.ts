import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";

import { salesQuerySchema, salesSummarySchema } from "./sales.schema.ts";

// 날짜 형식이 틀렸거나 2000~2099년 밖이거나, 시작이 끝보다 늦거나, 366일을 넘는 기간은 계약 검증이 400으로 돌려준다
export const salesContract = {
  summary: oc
    .meta(openapi({ method: "GET", path: "/sales" }))
    .input(salesQuerySchema)
    .output(salesSummarySchema),
};
