import type { Customer, CustomerInput, CustomerUpdateInput } from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';

import type { Created, Deleted, Duplicate, NotFound, Updated } from '@/shared/service-result.js';

import { CustomersRepository } from './customers.repository.js';

// 서비스는 HTTP와 oRPC를 모른다. 결과만 돌려주고, 응답 코드로 바꾸는 일은 컨트롤러가 한다.
export type CreateCustomerResult = Created<{ customer: Customer }> | Duplicate;
export type DeleteCustomerResult = Deleted | NotFound;
export type UpdateCustomerResult = Updated<{ customer: Customer }> | NotFound | Duplicate;

@Injectable()
export class CustomersService {
  constructor(private readonly customers: CustomersRepository) {}

  getCustomers() {
    return this.customers.findAll();
  }

  getCustomerById(id: number) {
    return this.customers.findById(id);
  }

  async createCustomer(input: CustomerInput): Promise<CreateCustomerResult> {
    const customer = await this.customers.insert(input);
    return customer ? { kind: 'created', customer } : { kind: 'duplicate' };
  }

  async deleteCustomer(id: number): Promise<DeleteCustomerResult> {
    const deleted = await this.customers.delete(id);
    return deleted ? { kind: 'deleted' } : { kind: 'not_found' };
  }

  async updateCustomer(input: CustomerUpdateInput): Promise<UpdateCustomerResult> {
    const result = await this.customers.update(input);
    if (result === 'duplicate') return { kind: 'duplicate' };
    return result ? { kind: 'updated', customer: result } : { kind: 'not_found' };
  }
}
