import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";

import {
  staffActiveInputSchema,
  staffInputSchema,
  staffMemberSchema,
  staffUpdateInputSchema,
} from "./staff.schema.ts";

// 오류 구분: 없는 담당자 404, 같은 이름(등록·이름 수정) 409, 기본 담당자를 쓰지 않음으로 바꾸기 409.
// 형식이 틀린 입력(빈 이름·21자)은 계약 검증이 400으로 돌려준다.
export const staffContract = {
  // 등록 순, 기본 담당자가 맨 위. 쓰지 않는 담당자도 담는다
  list: oc.meta(openapi({ method: "GET", path: "/staff" })).output(z.array(staffMemberSchema)),
  create: oc
    .meta(openapi({ method: "POST", path: "/staff", successStatus: 201 }))
    .input(staffInputSchema)
    .output(staffMemberSchema)
    .errors({ CONFLICT: {} }),
  update: oc
    .meta(openapi({ method: "PUT", path: "/staff/{id}" }))
    .input(staffUpdateInputSchema)
    .output(staffMemberSchema)
    .errors({ NOT_FOUND: {}, CONFLICT: {} }),
  setActive: oc
    .meta(openapi({ method: "PUT", path: "/staff/{id}/active" }))
    .input(staffActiveInputSchema)
    .output(staffMemberSchema)
    .errors({ NOT_FOUND: {}, CONFLICT: {} }),
};
