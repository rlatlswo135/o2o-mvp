import { INestApplication } from '@nestjs/common';
import { eq, not } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';

import { customers } from '../db/schemas/customers.schema.js';
import { reservations } from '../db/schemas/reservations.schema.js';
import { staff } from '../db/schemas/staff.schema.js';
import { treatments } from '../db/schemas/treatments.schema.js';
import { prepareTestDatabase, startApp } from './test-app.js';

let app: INestApplication<App>;
let db: ReturnType<typeof drizzle>;

beforeAll(async () => {
  db = drizzle(await prepareTestDatabase());
  app = await startApp();
});

// staff.e2e-spec.ts와 같은 정리. 파일 단위로 직렬 실행된다
beforeEach(async () => {
  await db.delete(reservations);
  await db.delete(customers);
  await db.delete(treatments);
  await db.delete(staff).where(not(staff.isDefault));
  await db.update(staff).set({ name: '사장님', active: true }).where(eq(staff.isDefault, true));
});

afterAll(async () => {
  await app?.close();
  await db?.$client.end();
});

// 한국 시간 → epoch ms
const at = (month: number, day: number, hour: number, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour - 9, minute);

const december = { from: '2026-12-01', to: '2026-12-31' };
const november = { from: '2026-11-01', to: '2026-11-30' };

async function prepare() {
  const server = app.getHttpServer();
  const [customer] = await db
    .insert(customers)
    .values({ name: '정민서', phone: '01000000002' })
    .returning();
  const [treatment] = await db
    .insert(treatments)
    .values({ name: '젤 원컬러', duration: 60, price: 50000 })
    .returning();
  const [owner] = (await request(server).get('/staff').expect(200)).body;
  const { body: kim } = await request(server)
    .post('/staff')
    .send({ name: '김디자이너' })
    .expect(201);

  const reserve = async (staffId: number, startAt: number) =>
    (
      await request(server)
        .post('/reservations')
        .send({ customerId: customer!.id, treatmentIds: [treatment!.id], staffId, startAt })
        .expect(201)
    ).body;
  const pay = async (staffId: number, startAt: number, amount: number) => {
    const reservation = await reserve(staffId, startAt);
    return (
      await request(server)
        .post(`/reservations/${reservation.id}/payment`)
        .send({ amount, method: 'card' })
        .expect(200)
    ).body;
  };
  const sales = async (range: { from: string; to: string }) =>
    (await request(server).get('/sales').query(range).expect(200)).body;

  return { server, owner, kim, reserve, pay, sales };
}

describe('기간 매출', () => {
  it('결제를 기록한 예약만 전체·담당자별·날짜별로 더한다', async () => {
    const { server, owner, kim, reserve, pay, sales } = await prepare();
    await pay(owner.id, at(12, 7, 10), 45000);
    await pay(kim.id, at(12, 7, 14), 30000);
    await pay(owner.id, at(12, 9, 11), 50000);
    // 결제하지 않은 예약과 취소된 예약은 들지 않는다
    await reserve(owner.id, at(12, 7, 16));
    const cancelled = await reserve(kim.id, at(12, 9, 15));
    await request(server)
      .post(`/reservations/${cancelled.id}/cancel`)
      .send({ reason: null })
      .expect(200);

    expect(await sales(december)).toEqual({
      total: { amount: 125000, count: 3 },
      staff: [
        { id: owner.id, name: '사장님', active: true, amount: 95000, count: 2 },
        { id: kim.id, name: '김디자이너', active: true, amount: 30000, count: 1 },
      ],
      days: [
        { date: '2026-12-09', amount: 50000, count: 1 },
        { date: '2026-12-07', amount: 75000, count: 2 },
      ],
    });
  });

  it('결제가 없는 기간은 0원·0건과 빈 목록이다', async () => {
    const { owner, pay, sales } = await prepare();
    await pay(owner.id, at(12, 7, 10), 45000);

    expect(await sales(november)).toEqual({
      total: { amount: 0, count: 0 },
      staff: [],
      days: [],
    });
  });

  it('0원 결제도 건수에 센다', async () => {
    const { owner, pay, sales } = await prepare();
    await pay(owner.id, at(12, 7, 10), 0);

    expect((await sales(december)).total).toEqual({ amount: 0, count: 1 });
  });

  it('결제를 다음 날 기록해도 예약 날짜의 매출이다', async () => {
    const { owner, pay, sales } = await prepare();
    const paid = await pay(owner.id, at(12, 7, 10), 45000);
    // 테스트를 돌린 날짜와 상관없게 결제 기록 시각을 예약 다음 날로 고쳐 둔다
    await db
      .update(reservations)
      .set({ completedAt: new Date(at(12, 8, 11)) })
      .where(eq(reservations.id, paid.id));

    expect((await sales(december)).days).toEqual([{ date: '2026-12-07', amount: 45000, count: 1 }]);
  });

  it('달 경계와 날짜 줄은 한국 날짜로 자른다', async () => {
    const { owner, pay, sales } = await prepare();
    // 한국 11월 30일 23:30(UTC 14:30)과 12월 1일 00:00(UTC로는 11월 30일 15:00)
    await pay(owner.id, at(11, 30, 23, 30), 30000);
    await pay(owner.id, at(12, 1, 0), 50000);

    const novemberSales = await sales(november);
    expect(novemberSales.total).toEqual({ amount: 30000, count: 1 });
    expect(novemberSales.days).toEqual([{ date: '2026-11-30', amount: 30000, count: 1 }]);
    const decemberSales = await sales(december);
    expect(decemberSales.total).toEqual({ amount: 50000, count: 1 });
    expect(decemberSales.days).toEqual([{ date: '2026-12-01', amount: 50000, count: 1 }]);
    // 하루만 조회해도 같은 경계다
    expect((await sales({ from: '2026-12-01', to: '2026-12-01' })).total).toEqual({
      amount: 50000,
      count: 1,
    });
  });

  it('정정하면 원래 예약 날짜의 금액이 바뀐다', async () => {
    const { server, owner, pay, sales } = await prepare();
    const paid = await pay(owner.id, at(12, 7, 10), 50000);
    await request(server)
      .post(`/reservations/${paid.id}/payment/corrections`)
      .send({ attemptId: randomUUID(), expectedAmount: 50000, delta: -5000, reason: '할인 누락' })
      .expect(200);

    expect(await sales(december)).toEqual({
      total: { amount: 45000, count: 1 },
      staff: [{ id: owner.id, name: '사장님', active: true, amount: 45000, count: 1 }],
      days: [{ date: '2026-12-07', amount: 45000, count: 1 }],
    });
  });

  it('담당자 이름을 바꿔도 한 줄로 합쳐 지금 이름으로 보이고, 쓰지 않는 담당자도 보인다', async () => {
    const { server, kim, pay, sales } = await prepare();
    await pay(kim.id, at(12, 3, 10), 30000);
    await request(server).put(`/staff/${kim.id}`).send({ name: '김실장' }).expect(200);
    await pay(kim.id, at(12, 4, 10), 40000);
    await request(server).put(`/staff/${kim.id}/active`).send({ active: false }).expect(200);

    expect((await sales(december)).staff).toEqual([
      { id: kim.id, name: '김실장', active: false, amount: 70000, count: 2 },
    ]);
  });

  it('담당자는 담당자 목록 순서(기본 담당자 → 등록 순)다', async () => {
    const { server, owner, kim, pay, sales } = await prepare();
    const { body: lee } = await request(server).post('/staff').send({ name: '이원장' }).expect(201);
    await pay(lee.id, at(12, 2, 10), 10000);
    await pay(kim.id, at(12, 3, 10), 20000);
    await pay(owner.id, at(12, 4, 10), 30000);

    expect((await sales(december)).staff.map(({ id }: { id: number }) => id)).toEqual([
      owner.id,
      kim.id,
      lee.id,
    ]);
  });

  it('담당자 목록에 없는 담당자의 매출도 예약 당시 이름으로 맨 뒤에 보여 합계와 맞춘다', async () => {
    const { owner, pay, sales } = await prepare();
    const paid = await pay(owner.id, at(12, 7, 10), 45000);
    // 담당자는 지우지 않지만 외래 키가 없어 목록에 없는 id가 남을 수 있다
    await db
      .update(reservations)
      .set({ staffId: 999999, staffName: '예전 담당자' })
      .where(eq(reservations.id, paid.id));
    await pay(owner.id, at(12, 8, 10), 30000);

    expect((await sales(december)).staff).toEqual([
      { id: owner.id, name: '사장님', active: true, amount: 30000, count: 1 },
      { id: 999999, name: '예전 담당자', active: false, amount: 45000, count: 1 },
    ]);
  });
});

describe('기간 입력', () => {
  it('366일까지 받는다', async () => {
    const server = app.getHttpServer();
    await request(server).get('/sales').query({ from: '2024-01-01', to: '2024-12-31' }).expect(200);
  });

  it.each([
    { name: '없는 달', query: { from: '2026-13-01', to: '2026-13-31' } },
    { name: '형식이 다름', query: { from: 'abc', to: '2026-12-31' } },
    { name: '끝 날짜 없음', query: { from: '2026-12-01' } },
    { name: '기간 없음', query: {} },
    { name: '시작이 끝보다 늦음', query: { from: '2026-12-02', to: '2026-12-01' } },
    { name: '367일', query: { from: '2024-01-01', to: '2025-01-01' } },
    { name: '지원 범위 밖', query: { from: '1999-12-31', to: '2000-01-01' } },
  ])('$name은 400이다', async ({ query }) => {
    await request(app.getHttpServer()).get('/sales').query(query).expect(400);
  });
});
