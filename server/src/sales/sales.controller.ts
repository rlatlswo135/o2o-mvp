import { Controller } from '@nestjs/common';
import { contract } from '@o2o/shared/contracts';
import { Implement } from '@orpc/nest';
import { implement } from '@orpc/server';

import { SalesService } from './sales.service.js';

// 경로, 입력 검증, 응답 모양은 @o2o/shared/contracts의 contract가 정한다.
@Controller()
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Implement(contract.sales)
  sales() {
    return {
      summary: implement(contract.sales.summary).handler(({ input }) =>
        this.salesService.getSummary(input.from, input.to),
      ),
    };
  }
}
