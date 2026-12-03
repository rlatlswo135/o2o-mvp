import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/features/settings/settings-page.tsx";

// 테마 조회는 앱을 열 때 끝나므로 loader가 없다
export const Route = createFileRoute("/_app/settings")({ component: SettingsPage });
