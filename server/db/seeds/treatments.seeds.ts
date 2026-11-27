import type { treatments } from '../schemas/treatments.schema.ts';

// 시술은 생성하지 않고 고정한다. 소요시간 합과 종료 시각을 화면에서 눈으로 계산해 확인할 수 있어야 해서다.
// 이름·소요시간(분)·가격(원)의 짝이 그대로여야 하므로 drizzle-seed처럼 열마다 따로 뽑지 않는다.
export const treatmentRows: (typeof treatments.$inferInsert)[] = [
  { name: '커트', duration: 30, price: 20_000 },
  { name: '펌', duration: 120, price: 80_000 },
  { name: '염색', duration: 90, price: 70_000 },
  { name: '클리닉', duration: 60, price: 50_000 },
];
