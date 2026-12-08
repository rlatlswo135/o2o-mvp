import { customersContract } from "./customer/customers.contract.ts";
import { reservationsContract } from "./reservation/reservations.contract.ts";
import { salesContract } from "./sales/sales.contract.ts";
import { settingsContract } from "./settings/settings.contract.ts";
import { staffContract } from "./staff/staff.contract.ts";
import { treatmentsContract } from "./treatment/treatments.contract.ts";

/** client와 server가 함께 쓰는 HTTP 계약. 도메인 계약을 여기서 모은다. */
export const contract = {
  customers: customersContract,
  treatments: treatmentsContract,
  staff: staffContract,
  reservations: reservationsContract,
  sales: salesContract,
  settings: settingsContract,
};

export * from "./customer/customers.schema.ts";
export * from "./reservation/reservations.schema.ts";
export * from "./sales/sales.schema.ts";
export * from "./settings/settings.schema.ts";
export * from "./staff/staff.schema.ts";
export * from "./treatment/treatments.schema.ts";
