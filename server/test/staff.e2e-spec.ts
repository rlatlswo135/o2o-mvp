import { INestApplication } from '@nestjs/common';
import { eq, not } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import request from 'supertest';
import { App } from 'supertest/types.js';

import { staff } from '../db/schemas/staff.schema.js';
import { prepareTestDatabase, startApp } from './test-app.js';

let app: INestApplication<App>;
let db: ReturnType<typeof drizzle>;

beforeAll(async () => {
  db = drizzle(await prepareTestDatabase());
  app = await startApp();
});

// 기본 담당자 행은 마이그레이션이 넣으므로 지우지 않고 이름·상태만 되돌린다
beforeEach(async () => {
  await db.delete(staff).where(not(staff.isDefault));
  await db.update(staff).set({ name: '사장님', active: true }).where(eq(staff.isDefault, true));
});

afterAll(async () => {
  await app?.close();
  await db?.$client.end();
});

describe('담당자', () => {
  it('조회하면 기본 담당자 사장님 한 명을 돌려준다', async () => {
    const { body } = await request(app.getHttpServer()).get('/staff').expect(200);
    expect(body).toEqual([
      { id: expect.any(Number), name: '사장님', active: true, isDefault: true },
    ]);
  });

  it('등록·이름 수정·쓰지 않음·다시 쓰기가 조회에 그대로 보인다', async () => {
    const server = app.getHttpServer();
    const { body: created } = await request(server)
      .post('/staff')
      .send({ name: '  지수  ' })
      .expect(201);
    expect(created).toEqual({
      id: expect.any(Number),
      name: '지수',
      active: true,
      isDefault: false,
    });

    await request(server)
      .put(`/staff/${created.id}`)
      .send({ name: '지수 실장' })
      .expect(200)
      .expect({ ...created, name: '지수 실장' });
    await request(server)
      .put(`/staff/${created.id}/active`)
      .send({ active: false })
      .expect(200)
      .expect({ ...created, name: '지수 실장', active: false });

    // 쓰지 않는 담당자도 목록에 남고, 기본 담당자가 맨 위다
    const { body: list } = await request(server).get('/staff').expect(200);
    expect(list.map((m: { name: string; active: boolean }) => [m.name, m.active])).toEqual([
      ['사장님', true],
      ['지수 실장', false],
    ]);

    await request(server)
      .put(`/staff/${created.id}/active`)
      .send({ active: true })
      .expect(200)
      .expect({ ...created, name: '지수 실장', active: true });
  });

  it('같은 이름은 쓰지 않는 담당자와 겹쳐도 등록·수정 모두 409다', async () => {
    const server = app.getHttpServer();
    const { body: jisu } = await request(server).post('/staff').send({ name: '지수' }).expect(201);
    const { body: minho } = await request(server).post('/staff').send({ name: '민호' }).expect(201);
    await request(server).put(`/staff/${jisu.id}/active`).send({ active: false }).expect(200);

    await request(server).post('/staff').send({ name: '지수' }).expect(409);
    await request(server).put(`/staff/${minho.id}`).send({ name: ' 지수 ' }).expect(409);
    await request(server)
      .get('/staff')
      .expect(200)
      .expect((res) => {
        expect(res.body.map((m: { name: string }) => m.name)).toEqual(['사장님', '지수', '민호']);
      });
  });

  it('같은 이름을 동시에 등록하면 하나만 저장된다', async () => {
    const server = app.getHttpServer();
    const responses = await Promise.all([
      request(server).post('/staff').send({ name: '지수' }),
      request(server).post('/staff').send({ name: ' 지수 ' }),
    ]);
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);

    const { body: list } = await request(server).get('/staff').expect(200);
    expect(list.map((m: { name: string }) => m.name)).toEqual(['사장님', '지수']);
  });

  it('빈 이름·21자 이름은 400이고 저장되지 않는다', async () => {
    const server = app.getHttpServer();
    await request(server).post('/staff').send({ name: '   ' }).expect(400);
    await request(server)
      .post('/staff')
      .send({ name: '가'.repeat(21) })
      .expect(400);
    const [owner] = (await request(server).get('/staff')).body;
    await request(server).put(`/staff/${owner.id}`).send({ name: '' }).expect(400);
    await request(server).get('/staff').expect(200).expect([owner]);
  });

  it('기본 담당자는 이름은 바꿀 수 있고 쓰지 않음으로 바꾸면 409이며 상태는 그대로다', async () => {
    const server = app.getHttpServer();
    const [owner] = (await request(server).get('/staff')).body;

    await request(server).put(`/staff/${owner.id}/active`).send({ active: false }).expect(409);
    await request(server)
      .put(`/staff/${owner.id}`)
      .send({ name: '원장님' })
      .expect(200)
      .expect({ ...owner, name: '원장님' });
    await request(server)
      .get('/staff')
      .expect(200)
      .expect([{ ...owner, name: '원장님' }]);
  });

  it('없는 id는 이름 수정·상태 바꾸기 모두 404다', async () => {
    const server = app.getHttpServer();
    await request(server).put('/staff/999999').send({ name: '없음' }).expect(404);
    await request(server).put('/staff/999999/active').send({ active: false }).expect(404);
    await request(server).put('/staff/999999/active').send({ active: true }).expect(404);
  });
});
