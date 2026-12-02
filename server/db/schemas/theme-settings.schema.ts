import type { ThemeSetting } from '@o2o/shared/contracts';

import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, text } from 'drizzle-orm/pg-core';

// 앱 전체에 하나뿐인 설정이라 행도 하나다(id 1 고정). 색 id는 @o2o/shared/contracts의 themeSettingSchema가 거른다.
export const themeSettings = pgTable(
  'theme_settings',
  {
    id: smallint().primaryKey().default(1),
    accent: text().$type<ThemeSetting['accent']>().notNull(),
    base: text().$type<ThemeSetting['base']>().notNull(),
  },
  (table) => [check('theme_settings_single_row', sql`${table.id} = 1`)],
);
