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

// 2026-12-07 10:00 한국 시간
const startAt = Date.UTC(2026, 11, 7, 1, 0);
const date = '2026-12-07';

async function createReservation() {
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
  const input = {
    customerId: customer!.id,
    treatmentIds: [treatment!.id],
    staffId: owner.id,
    startAt,
  };
  const { body: reservation } = await request(server).post('/reservations').send(input).expect(201);
  return { server, reservation, input };
}

const listOf = async (server: App, includeCancelled = false) =>
  (await request(server).get(`/reservations?date=${date}&includeCancelled=${includeCancelled}`))
    .body;

describe('결제 기록', () => {
  it('금액·수단을 기록하면 완료되고, 취소 포함이 아니어도 목록에 금액·수단과 함께 보인다', async () => {
    const { server, reservation } = await createReservation();
    expect(reservation).toMatchObject({ completedAt: null, payment: null });

    const before = Date.now();
    const { body: completed } = await request(server)
      .post(`/reservations/${reservation.id}/payment`)
      .send({ amount: 45000, method: 'cash' })
      .expect(200);
    expect(completed).toEqual({
      ...reservation,
      completedAt: expect.any(Number),
      payment: { amount: 45000, method: 'cash' },
    });
    expect(completed.completedAt).toBeGreaterThanOrEqual(before - 1000);

    expect(await listOf(server)).toEqual([completed]);
  });

  it('0원도 기록할 수 있다', async () => {
    const { server, reservation } = await createReservation();
    const { body } = await request(server)
      .post(`/reservations/${reservation.id}/payment`)
      .send({ amount: 0, method: 'transfer' })
      .expect(200);
    expect(body.payment).toEqual({ amount: 0, method: 'transfer' });
  });

  it('음수·소수 금액이나 없는 수단은 400이고 예약은 그대로 미완료다', async () => {
    const { server, reservation } = await createReservation();
    const url = `/reservations/${reservation.id}/payment`;
    await request(server).post(url).send({ amount: -1, method: 'cash' }).expect(400);
    await request(server).post(url).send({ amount: 100.5, method: 'cash' }).expect(400);
    await request(server).post(url).send({ amount: 1000, method: 'point' }).expect(400);
    await request(server).post(url).send({ amount: 1000 }).expect(400);

    expect(await listOf(server)).toEqual([reservation]);
  });

  it('없는 예약은 404다', async () => {
    const { server } = await createReservation();
    await request(server)
      .post('/reservations/999999/payment')
      .send({ amount: 1000, method: 'card' })
      .expect(404);
  });

  it('취소된 예약에 기록하면 409에 확인한 예약을 담고 결제는 남지 않는다', async () => {
    const { server, reservation } = await createReservation();
    const { body: cancelled } = await request(server)
      .post(`/reservations/${reservation.id}/cancel`)
      .send({ reason: null })
      .expect(200);

    const { body } = await request(server)
      .post(`/reservations/${reservation.id}/payment`)
      .send({ amount: 1000, method: 'card' })
      .expect(409);
    expect(body.data).toEqual({ reservation: cancelled });
    expect(await listOf(server, true)).toEqual([cancelled]);
  });
});

describe('완료된 예약', () => {
  it('수정·취소·다시 결제 기록은 409에 확인한 예약을 담고 예약·결제는 그대로다', async () => {
    const { server, reservation, input } = await createReservation();
    const { body: completed } = await request(server)
      .post(`/reservations/${reservation.id}/payment`)
      .send({ amount: 45000, method: 'cash' })
      .expect(200);

    const update = await request(server)
      .put(`/reservations/${reservation.id}`)
      .send({ ...input, startAt: startAt + 60 * 60 * 1000 })
      .expect(409);
    expect(update.body.data).toEqual({ reservation: completed });

    const cancel = await request(server)
      .post(`/reservations/${reservation.id}/cancel`)
      .send({ reason: '변심' })
      .expect(409);
    expect(cancel.body.data).toEqual({ reservation: completed });

    const again = await request(server)
      .post(`/reservations/${reservation.id}/payment`)
      .send({ amount: 1000, method: 'card' })
      .expect(409);
    expect(again.body.data).toEqual({ reservation: completed });

    expect(await listOf(server, true)).toEqual([completed]);
  });

  it('같은 예약에 결제 기록 두 요청이 겹치면 하나만 성공하고 결제는 처음 것 하나다', async () => {
    const { server, reservation } = await createReservation();
    const url = `/reservations/${reservation.id}/payment`;
    const responses = await Promise.all([
      request(server).post(url).send({ amount: 45000, method: 'cash' }),
      request(server).post(url).send({ amount: 50000, method: 'card' }),
    ]);
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);

    const winner = responses.find(({ status }) => status === 200)!.body;
    const loser = responses.find(({ status }) => status === 409)!.body;
    expect(loser.data).toEqual({ reservation: winner });
    expect(await listOf(server)).toEqual([winner]);
  });
});

describe('결제 정정', () => {
  async function completeReservation(amount: number) {
    const created = await createReservation();
    const { body: completed } = await request(created.server)
      .post(`/reservations/${created.reservation.id}/payment`)
      .send({ amount, method: 'cash' })
      .expect(200);
    // 저장 시도 id는 따로 주지 않으면 요청마다 새로 만든다(화면의 새 저장)
    const correct = (body: object) =>
      request(created.server)
        .post(`/reservations/${completed.id}/payment/corrections`)
        .send({ attemptId: randomUUID(), ...body });
    const corrections = async () =>
      (
        await request(created.server)
          .get(`/reservations/${completed.id}/payment/corrections`)
          .expect(200)
      ).body;
    return { ...created, completed, correct, corrections };
  }

  it('증감액·사유로 고치면 지금 금액이 바뀌고 이력이 최근 것부터 쌓인다', async () => {
    const { server, completed, correct, corrections } = await completeReservation(45000);
    expect(await corrections()).toEqual([]);

    const { body: first } = await correct({
      expectedAmount: 45000,
      delta: 5000,
      reason: '  5천 원 덜 입력  ',
    }).expect(200);
    expect(first).toEqual({ ...completed, payment: { amount: 50000, method: 'cash' } });
    expect(await corrections()).toEqual([
      {
        id: expect.any(Number),
        correctedAt: expect.any(Number),
        delta: 5000,
        reason: '5천 원 덜 입력',
        amountAfter: 50000,
      },
    ]);

    const { body: second } = await correct({
      expectedAmount: 50000,
      delta: -10000,
      reason: '할인 누락',
    }).expect(200);
    expect(second.payment).toEqual({ amount: 40000, method: 'cash' });
    // 지금 금액 = 처음 금액 + 증감액 합, 정정 후 금액은 그때까지의 합이다
    const history = await corrections();
    expect(
      history.map(({ delta, amountAfter }: { delta: number; amountAfter: number }) => [
        delta,
        amountAfter,
      ]),
    ).toEqual([
      [-10000, 40000],
      [5000, 50000],
    ]);
    expect(history[0].correctedAt).toBeGreaterThanOrEqual(history[1].correctedAt);
    // 완료 시각·수단은 정정해도 그대로다
    expect(await listOf(server)).toEqual([second]);
    expect(second.completedAt).toBe(completed.completedAt);
  });

  it('증감액 0, 사유 없음, 정정 후 0원 미만은 400이고 금액·이력은 그대로다', async () => {
    const { server, completed, correct, corrections } = await completeReservation(50000);
    await correct({ expectedAmount: 50000, delta: 0, reason: '없음' }).expect(400);
    await correct({ expectedAmount: 50000, delta: 1000, reason: '   ' }).expect(400);
    await correct({ expectedAmount: 50000, delta: 1000 }).expect(400);
    await correct({ expectedAmount: 50000, delta: -60000, reason: '과다 차감' }).expect(400);
    await correct({ expectedAmount: 50000, delta: 1.5, reason: '소수' }).expect(400);

    expect(await listOf(server)).toEqual([completed]);
    expect(await corrections()).toEqual([]);
  });

  it('같은 기준 금액으로 두 번 정정하면 첫 번째만 반영되고 두 번째는 409에 확인한 예약을 담는다', async () => {
    const { correct, corrections } = await completeReservation(50000);
    const body = { expectedAmount: 50000, delta: 5000, reason: '추가 시술' };
    const { body: corrected } = await correct(body).expect(200);
    expect(corrected.payment.amount).toBe(55000);

    const { body: conflict } = await correct(body).expect(409);
    expect(conflict.data).toEqual({ reservation: corrected });
    expect(await corrections()).toHaveLength(1);
  });

  it('결과를 모른 채 같은 저장 시도를 다시 보내면 반영 없이 지금 예약을 돌려준다', async () => {
    const { correct, corrections } = await completeReservation(50000);
    const attempt = { attemptId: randomUUID(), delta: 5000, reason: '추가 시술' };
    const { body: first } = await correct({ ...attempt, expectedAmount: 50000 }).expect(200);
    expect(first.payment.amount).toBe(55000);

    // 다시 불러온 금액을 기준으로 다시 보내도 같은 시도라 두 번 반영되지 않는다
    const { body: again } = await correct({ ...attempt, expectedAmount: 55000 }).expect(200);
    expect(again).toEqual(first);
    expect(await corrections()).toHaveLength(1);
  });

  it('그사이 다른 정정으로 금액이 되돌아와도 같은 시도는 다시 반영되지 않는다', async () => {
    const { correct, corrections } = await completeReservation(50000);
    const attempt = { attemptId: randomUUID(), expectedAmount: 50000, delta: 5000, reason: '추가' };
    await correct(attempt).expect(200);
    const { body: back } = await correct({
      expectedAmount: 55000,
      delta: -5000,
      reason: '추가 취소',
    }).expect(200);
    expect(back.payment.amount).toBe(50000);

    const { body: resent } = await correct(attempt).expect(200);
    expect(resent).toEqual(back);
    expect(await corrections()).toHaveLength(2);
  });

  it('같은 기준 금액의 정정 두 요청이 겹쳐도 한 번만 반영된다', async () => {
    const { correct, corrections } = await completeReservation(50000);
    const body = { expectedAmount: 50000, delta: 5000, reason: '추가 시술' };
    const responses = await Promise.all([correct(body), correct(body)]);
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await corrections()).toHaveLength(1);
  });

  it('미완료·취소된 예약은 409, 없는 예약은 정정·이력 모두 404다', async () => {
    const { server, reservation } = await createReservation();
    const correct = (id: number) =>
      request(server)
        .post(`/reservations/${id}/payment/corrections`)
        .send({ attemptId: randomUUID(), expectedAmount: 0, delta: 1000, reason: '정정' });

    const open = await correct(reservation.id).expect(409);
    expect(open.body.data).toEqual({ reservation });

    const { body: cancelled } = await request(server)
      .post(`/reservations/${reservation.id}/cancel`)
      .send({ reason: null })
      .expect(200);
    const closed = await correct(reservation.id).expect(409);
    expect(closed.body.data).toEqual({ reservation: cancelled });
    await request(server)
      .get(`/reservations/${reservation.id}/payment/corrections`)
      .expect(200)
      .expect([]);

    await correct(999999).expect(404);
    await request(server).get('/reservations/999999/payment/corrections').expect(404);
  });
});
