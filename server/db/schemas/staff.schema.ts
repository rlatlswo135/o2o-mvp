import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';

// 예약을 맡는 사람. 로그인 계정과 다른 개념이고 사장님도 담당자다(docs/v1-spec.md 1절).
// 그만둔 담당자는 지우지 않고 active=false로 숨긴다. 예약은 담당자를 예약 당시 값으로 담으므로 외래 키가 없다.
// 기본 담당자(사장님)는 이름을 바꿀 수 있어 이름이 아니라 is_default로 가린다. 마이그레이션이 한 명 넣고 시드가 다시 넣는다.
export const staff = pgTable(
  'staff',
  {
    id: integer().generatedAlwaysAsIdentity().primaryKey(),
    // 앞뒤 공백을 뺀 이름(@o2o/shared/contracts의 staffInputSchema). 쓰지 않는 담당자와도 겹칠 수 없다
    name: text().notNull().unique(),
    active: boolean().notNull().default(true),
    isDefault: boolean().notNull().default(false),
  },
  (table) => [
    check('staff_name_not_blank', sql`btrim(${table.name}) <> ''`),
    // 기본 담당자는 쓰지 않음으로 바꿀 수 없다
    check('staff_default_active', sql`not ${table.isDefault} or ${table.active}`),
    // 기본 담당자는 한 명뿐이다
    uniqueIndex('staff_single_default')
      .on(table.isDefault)
      .where(sql`${table.isDefault}`),
  ],
);
