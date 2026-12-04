import { defineConfig } from 'vite-plus';

export default defineConfig({
  // @/*·@db/* 경로 별칭(tsconfig paths)을 테스트에서도 푼다
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    projects: [
      {
        test: {
          name: 'unit',
          include: ['**/*.spec.ts'],
        },
      },
      {
        test: {
          name: 'e2e',
          include: ['**/*.e2e-spec.ts'],
          // 파일마다 같은 테스트 DB에 마이그레이션한다. 동시에 돌면 새 마이그레이션을 두 번 적용하려다 실패한다
          fileParallelism: false,
        },
      },
    ],
  },
});
