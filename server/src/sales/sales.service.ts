import type { SalesSummary, StaffMember } from '@o2o/shared/contracts';

import { Injectable } from '@nestjs/common';
import { kst } from '@o2o/shared/date';

import type { PaidReservation } from './sales.repository.js';

import { StaffRepository } from '../staff/staff.repository.js';
import { SalesRepository } from './sales.repository.js';

type Sum = { amount: number; count: number };

@Injectable()
export class SalesService {
  constructor(
    private readonly sales: SalesRepository,
    private readonly staff: StaffRepository,
  ) {}

  /** from·to는 계약이 확인한 한국 날짜(끝 포함)다. 날짜 줄도 예약 시작 시각의 한국 날짜로 묶는다. */
  async getSummary(from: string, to: string): Promise<SalesSummary> {
    const start = kst.parseDate(from)!.dayRange().from;
    const end = kst.parseDate(to)!.dayRange().to;
    const [paid, members] = await Promise.all([
      this.sales.findPaid(new Date(start), new Date(end)),
      this.staff.findAll(),
    ]);

    return summarizeSales(paid, members);
  }
}

function summarizeSales(paid: PaidReservation[], members: StaffMember[]): SalesSummary {
  return {
    total: summarizeTotalSales(paid),
    staff: summarizeSalesByStaff(paid, members),
    days: summarizeSalesByDay(paid),
  };
}

function summarizeTotalSales(paid: PaidReservation[]): Sum {
  return {
    amount: paid.reduce((total, { amount }) => total + amount, 0),
    count: paid.length,
  };
}

function summarizeSalesByStaff(
  paid: PaidReservation[],
  members: StaffMember[],
): SalesSummary['staff'] {
  const byStaff = new Map<number, Sum & { snapshotName: string }>();
  for (const { staffId, staffName, amount } of paid) {
    const sum = byStaff.get(staffId) ?? { amount: 0, count: 0, snapshotName: staffName };
    byStaff.set(staffId, add(sum, amount));
  }

  const staff: SalesSummary['staff'] = [];
  for (const { id, name, active } of members) {
    const sum = byStaff.get(id);
    if (!sum) continue;
    staff.push({ id, name, active, amount: sum.amount, count: sum.count });
    byStaff.delete(id);
  }
  // 목록에 없는 담당자도 전체 합계와 맞도록 예약 당시 이름으로 남긴다.
  for (const [id, { snapshotName, amount, count }] of byStaff) {
    staff.push({ id, name: snapshotName, active: false, amount, count });
  }

  return staff;
}

function summarizeSalesByDay(paid: PaidReservation[]): SalesSummary['days'] {
  const byDay = new Map<string, Sum>();
  for (const { startAt, amount } of paid) {
    const date = kst(startAt).date();
    byDay.set(date, add(byDay.get(date) ?? { amount: 0, count: 0 }, amount));
  }
  return [...byDay].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, sum]) => ({ date, ...sum }));
}

function add<T extends Sum>(sum: T, amount: number): T {
  sum.amount += amount;
  sum.count += 1;
  return sum;
}
