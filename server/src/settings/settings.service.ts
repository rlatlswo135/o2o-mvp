import type { ThemeSetting } from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';
import { defaultThemeSetting } from '@o2o/shared/contracts';

import { SettingsRepository } from './settings.repository.js';

@Injectable()
export class SettingsService {
  constructor(private readonly settings: SettingsRepository) {}

  // 화면이 '없음'을 따로 다루지 않게 저장한 적이 없으면 기본을 돌려준다
  async getTheme() {
    const theme = await this.settings.findTheme();
    return theme ?? defaultThemeSetting;
  }

  saveTheme(theme: ThemeSetting) {
    return this.settings.upsertTheme(theme);
  }
}
