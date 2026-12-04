import { z } from "zod";

import { pathIdSchema } from "../id.schema.ts";

// 예약을 맡는 담당자. 그만둔 담당자는 지우지 않고 active=false로 숨긴다.
// isDefault는 처음부터 있는 사장님이다. 이름은 바꿀 수 있고 쓰지 않음으로 바꿀 수 없다.
export const staffMemberSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  active: z.boolean(),
  isDefault: z.boolean(),
});

// 클라이언트가 parse한 값을 서버가 다시 parse한다. transform은 두 번 적용해도 결과가 같아야 한다.
// 같은 이름은 앞뒤 공백을 뺀 뒤 글자가 정확히 같은 것이다(쓰지 않는 담당자 포함, 서버가 409로 거절).
export const staffInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "담당자 이름을 입력해주세요.")
    .max(20, "담당자 이름은 20자 이하로 입력해주세요."),
});

export const staffUpdateInputSchema = staffInputSchema.extend(pathIdSchema.shape);

// 쓰지 않음(false)·다시 쓰기(true). 이름 수정과 다른 요청이라 두 409(같은 이름·기본 담당자)가 섞이지 않는다
export const staffActiveInputSchema = pathIdSchema.extend({ active: z.boolean() });

export type StaffMember = z.output<typeof staffMemberSchema>;
export type StaffInput = z.output<typeof staffInputSchema>;
export type StaffUpdateInput = z.output<typeof staffUpdateInputSchema>;
export type StaffActiveInput = z.output<typeof staffActiveInputSchema>;
