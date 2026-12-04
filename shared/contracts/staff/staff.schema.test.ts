import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { staffInputSchema } from "./staff.schema.ts";

describe("담당자 입력", () => {
  it("이름 앞뒤 공백을 지우고, 다시 넣어도 같은 값이 나온다", () => {
    const once = staffInputSchema.parse({ name: "  지수 " });

    expect(once).toEqual({ name: "지수" });
    expect(staffInputSchema.parse(once)).toEqual(once);
  });

  it("공백을 뺀 20자까지 받는다", () => {
    const name = "가".repeat(20);

    expect(staffInputSchema.parse({ name: ` ${name} ` })).toEqual({ name });
  });

  it.each([
    { name: "", message: "담당자 이름을 입력해주세요." },
    { name: "   ", message: "담당자 이름을 입력해주세요." },
    { name: "가".repeat(21), message: "담당자 이름은 20자 이하로 입력해주세요." },
  ])("이름 '$name' → $message", ({ name, message }) => {
    const { error } = staffInputSchema.safeParse({ name });

    expect(error && z.flattenError(error).fieldErrors).toEqual({ name: [message] });
  });
});
