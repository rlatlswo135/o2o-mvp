import { Controller } from '@nestjs/common';
import { contract } from '@o2o/shared/contracts';
import { Implement } from '@orpc/nest';
import { implement } from '@orpc/server';

import { StaffService } from './staff.service.js';

// 경로, 입력 검증, 응답 모양, 오류 종류는 @o2o/shared/contracts의 contract가 정한다.
// 컨트롤러는 서비스 결과를 계약의 오류로 바꾸는 일만 한다.
@Controller()
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Implement(contract.staff)
  staff() {
    return {
      list: implement(contract.staff.list).handler(() => this.staffService.getStaff()),
      create: implement(contract.staff.create).handler(async ({ input, errors }) => {
        const result = await this.staffService.createStaff(input);
        if (result.kind === 'duplicate') throw errors.CONFLICT();
        return result.member;
      }),
      update: implement(contract.staff.update).handler(async ({ input, errors }) => {
        const result = await this.staffService.updateStaff(input);
        if (result.kind === 'not_found') throw errors.NOT_FOUND();
        if (result.kind === 'duplicate') throw errors.CONFLICT();
        return result.member;
      }),
      setActive: implement(contract.staff.setActive).handler(async ({ input, errors }) => {
        const result = await this.staffService.setStaffActive(input);
        if (result.kind === 'not_found') throw errors.NOT_FOUND();
        if (result.kind === 'default_staff') throw errors.CONFLICT();
        return result.member;
      }),
    };
  }
}
