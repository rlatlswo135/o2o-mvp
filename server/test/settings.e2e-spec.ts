import { INestApplication } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import request from 'supertest';
import { App } from 'supertest/types.js';

import { themeSettings } from '../db/schemas/theme-settings.schema.js';
import { prepareTestDatabase, startApp } from './test-app.js';

let app: INestApplication<App>;
let db: ReturnType<typeof drizzle>;

const countRows = () => db.$count(themeSettings);

beforeAll(async () => {
  db = drizzle(await prepareTestDatabase());
  // 되풀이 실행해도 같은 결과가 나오게 저장 전 상태로 시작한다
  await db.delete(themeSettings);
  app = await startApp();
});

afterAll(async () => {
  await app?.close();
  await db?.$client.end();
});

describe('테마 설정', () => {
  it('저장한 적이 없으면 기본(indigo + paper)을 돌려준다', async () => {
    await request(app.getHttpServer())
      .get('/settings/theme')
      .expect(200)
      .expect({ accent: 'indigo', base: 'paper' });
  });

  it('저장하면 저장한 값을 돌려주고 이후 조회도 그 값이다', async () => {
    await request(app.getHttpServer())
      .put('/settings/theme')
      .send({ accent: 'terracotta', base: 'mist' })
      .expect(200)
      .expect({ accent: 'terracotta', base: 'mist' });
    await request(app.getHttpServer())
      .get('/settings/theme')
      .expect(200)
      .expect({ accent: 'terracotta', base: 'mist' });
  });

  it('두 번 저장해도 설정은 하나이고 마지막 값이다', async () => {
    await request(app.getHttpServer())
      .put('/settings/theme')
      .send({ accent: 'plum', base: 'cream' })
      .expect(200);
    await request(app.getHttpServer())
      .put('/settings/theme')
      .send({ accent: 'forest', base: 'paper' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/settings/theme')
      .expect(200)
      .expect({ accent: 'forest', base: 'paper' });
    expect(await countRows()).toBe(1);
  });

  it('목록에 없는 색 id는 400으로 거절하고 저장된 값은 그대로다', async () => {
    await request(app.getHttpServer())
      .put('/settings/theme')
      .send({ accent: 'teal', base: 'cream' })
      .expect(200);

    await request(app.getHttpServer())
      .put('/settings/theme')
      .send({ accent: 'pink', base: 'mist' })
      .expect(400);
    await request(app.getHttpServer()).put('/settings/theme').send({ accent: 'plum' }).expect(400);

    await request(app.getHttpServer())
      .get('/settings/theme')
      .expect(200)
      .expect({ accent: 'teal', base: 'cream' });
  });
});
