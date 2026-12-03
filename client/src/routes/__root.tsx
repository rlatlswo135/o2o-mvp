import type { QueryClient } from "@tanstack/react-query";

import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

import { DevStyleXInject } from "@/_dev/dev-stylex-inject";
import { TanStackRouterDevtools } from "@/_dev/tanstack-router-devtools";
import { applyDocumentTheme } from "@/features/settings/document-theme.ts";
import { loadStartupTheme } from "@/features/settings/settings.api.ts";
import { Toaster } from "@/shared/ui";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // 그린 뒤에 색이 바뀌지 않게 색을 정하고 나서 그린다(서버가 멈춰도 3초 한도).
  // 앱을 열 때 한 번만: 같은 주소를 다시 눌러도 다시 받지 않는다
  loader: async ({ context }) => applyDocumentTheme(await loadStartupTheme(context.queryClient)),
  shouldReload: false,
  component: () => (
    <>
      <DevStyleXInject />
      <Outlet />
      <Toaster />
      <TanStackRouterDevtools />
    </>
  ),
});
