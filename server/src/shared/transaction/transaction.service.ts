import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';

export type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

@Injectable()
export class TransactionService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  run<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }
}
