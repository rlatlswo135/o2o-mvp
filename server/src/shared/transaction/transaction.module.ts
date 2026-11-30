import { Module } from '@nestjs/common';

import { TransactionService } from './transaction.service.js';

/** 트랜잭션이 필요한 모듈이 imports에 적어서 TransactionService를 주입받는다. */
@Module({
  providers: [TransactionService],
  exports: [TransactionService],
})
export class TransactionModule {}
