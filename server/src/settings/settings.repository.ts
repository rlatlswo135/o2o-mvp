import type { ThemeSetting } from '@o2o/shared/contracts';

import { themeSettings } from '@db/schemas/theme-settings.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

@Injectable()
export class SettingsRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** 저장한 적이 없으면 undefined. 행은 하나뿐이다. */
  async findTheme(): Promise<ThemeSetting | undefined> {
    const [row] = await this.db
      .select({ accent: themeSettings.accent, base: themeSettings.base })
      .from(themeSettings);
    return row;
  }

  async upsertTheme(theme: ThemeSetting): Promise<ThemeSetting> {
    const [row] = await this.db
      .insert(themeSettings)
      .values({ id: 1, ...theme })
      .onConflictDoUpdate({ target: themeSettings.id, set: theme })
      .returning({ accent: themeSettings.accent, base: themeSettings.base });
    if (!row) throw new Error('테마를 저장했지만 저장한 행을 돌려받지 못했어요.');
    return row;
  }
}
