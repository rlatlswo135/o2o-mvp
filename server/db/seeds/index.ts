import { reset, seed } from 'drizzle-seed';

import { db } from '../index.ts';
import * as schema from '../schemas/index.ts';
import { customerRefine } from './customers.seeds.ts';
import { treatmentRows } from './treatments.seeds.ts';

// 모든 테이블을 비운다. 예약·예약 시술은 비운 채로 둔다:
// 예약은 서버의 확인·계산(종료 시각·예약 당시 값)을 거쳐야 하므로 화면이나 API로 만든다.
await reset(db, schema);

// 고객만 drizzle-seed로 생성한다. 넘기지 않은 테이블은 생성하지 않는다.
await seed(db, { customers: schema.customers }).refine(customerRefine);

await db.insert(schema.treatments).values(treatmentRows);
