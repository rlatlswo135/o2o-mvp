import type {
  StaffActiveInput,
  StaffInput,
  StaffMember,
  StaffUpdateInput,
} from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';

import type {
  Created,
  Duplicate,
  NotFound,
  ServiceResult,
  Updated,
} from '@/shared/service-result.js';

import { StaffRepository } from './staff.repository.js';

// 서비스는 HTTP와 oRPC를 모른다. 결과만 돌려주고, 응답 코드로 바꾸는 일은 컨트롤러가 한다.
export type CreateStaffResult = Created<{ member: StaffMember }> | Duplicate;
export type UpdateStaffResult = Updated<{ member: StaffMember }> | NotFound | Duplicate;
/** 기본 담당자는 쓰지 않음으로 바꿀 수 없다. */
export type DefaultStaff = ServiceResult<'default_staff'>;
export type SetStaffActiveResult = Updated<{ member: StaffMember }> | NotFound | DefaultStaff;

@Injectable()
export class StaffService {
  constructor(private readonly staff: StaffRepository) {}

  getStaff() {
    return this.staff.findAll();
  }

  async createStaff(input: StaffInput): Promise<CreateStaffResult> {
    const member = await this.staff.insert(input);
    return member ? { kind: 'created', member } : { kind: 'duplicate' };
  }

  async updateStaff(input: StaffUpdateInput): Promise<UpdateStaffResult> {
    const result = await this.staff.updateName(input);
    if (result === 'duplicate') return { kind: 'duplicate' };
    return result ? { kind: 'updated', member: result } : { kind: 'not_found' };
  }

  async setStaffActive(input: StaffActiveInput): Promise<SetStaffActiveResult> {
    const member = await this.staff.updateActive(input);
    if (member) return { kind: 'updated', member };
    // 바뀐 행이 없다: 없는 id이거나, 쓰지 않음으로 바꾸려 한 기본 담당자다
    return (await this.staff.findById(input.id))
      ? { kind: 'default_staff' }
      : { kind: 'not_found' };
  }
}
