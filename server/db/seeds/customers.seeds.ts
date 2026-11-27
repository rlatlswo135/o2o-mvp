import type { FunctionsVersioning, InferCallbackType } from 'drizzle-seed';

import type { db } from '../index.ts';
import type { customers } from '../schemas/customers.schema.ts';

export const customerRefine = (
  f: FunctionsVersioning,
): InferCallbackType<typeof db, { customers: typeof customers }> => ({
  customers: {
    count: 15,
    columns: {
      name: f.fullName(),
      phone: f.phoneNumber({ template: '###########' }),
    },
  },
});
