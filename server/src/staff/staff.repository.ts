import type {
  StaffActiveInput,
  StaffInput,
  StaffMember,
  StaffUpdateInput,
} from '@o2o/shared/contracts';

import { staff } from '@db/schemas/staff.schema.js';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, not } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { Transaction } from '@/shared/transaction/transaction.service.js';

import { isUniqueViolation } from '@/shared/errors/postgres-error.js';

@Injectable()
export class StaffRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** 기본 담당자가 맨 위, 나머지는 등록 순. 쓰지 않는 담당자도 담는다. */
  findAll(): Promise<StaffMember[]> {
    return this.db.select().from(staff).orderBy(desc(staff.isDefault), asc(staff.id));
  }

  async findById(id: number, tx?: Transaction): Promise<StaffMember | undefined> {
    const [member] = await (tx ?? this.db).select().from(staff).where(eq(staff.id, id)).limit(1);
    return member;
  }

  /** 같은 이름(쓰지 않는 담당자 포함)이 이미 있으면 저장하지 않고 undefined를 돌려준다. */
  async insert(input: StaffInput): Promise<StaffMember | undefined> {
    const [member] = await this.db
      .insert(staff)
      .values(input)
      .onConflictDoNothing({ target: staff.name })
      .returning();
    return member;
  }

  /** 없는 id면 undefined, 다른 담당자가 이미 쓰는 이름이면 'duplicate'를 돌려준다. */
  async updateName({ id, name }: StaffUpdateInput): Promise<StaffMember | 'duplicate' | undefined> {
    try {
      const [member] = await this.db
        .update(staff)
        .set({ name })
        .where(eq(staff.id, id))
        .returning();
      return member;
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  /**
   * 쓰지 않음으로 바꿀 때는 기본 담당자를 조건에서 빼서, 기본 담당자면 바뀐 행이 없다.
   * 바뀐 행이 없으면 undefined를 돌려주고 없는 id인지 기본 담당자인지는 서비스가 가린다.
   */
  async updateActive({ id, active }: StaffActiveInput): Promise<StaffMember | undefined> {
    const target = active ? eq(staff.id, id) : and(eq(staff.id, id), not(staff.isDefault));
    const [member] = await this.db.update(staff).set({ active }).where(target).returning();
    return member;
  }
}
