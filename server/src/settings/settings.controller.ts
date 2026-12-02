import { Controller } from '@nestjs/common';
import { contract } from '@o2o/shared/contracts';
import { Implement } from '@orpc/nest';
import { implement } from '@orpc/server';

import { SettingsService } from './settings.service.js';

// 경로, 입력 검증, 응답 모양은 @o2o/shared/contracts의 contract가 정한다.
@Controller()
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Implement(contract.settings)
  settings() {
    return {
      getTheme: implement(contract.settings.getTheme).handler(() =>
        this.settingsService.getTheme(),
      ),
      saveTheme: implement(contract.settings.saveTheme).handler(({ input }) =>
        this.settingsService.saveTheme(input),
      ),
    };
  }
}
