import * as stylex from "@stylexjs/stylex";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { devTheme } from "./_dev/dev-theme";
import { getRouter } from "./router";
import {
  accentThemes,
  baseThemes,
  colors,
  DEFAULT_ACCENT_THEME,
  DEFAULT_BASE_THEME,
} from "./shared/ui/theme.stylex.ts";
import "./styles.css";

const app = document.getElementById("app");
if (!app) throw new Error("Missing #app mount element");

const styles = stylex.create({
  page: {
    backgroundColor: colors.canvas,
    color: colors.text,
  },
});

const base = baseThemes[devTheme.base ?? DEFAULT_BASE_THEME];
const accent = accentThemes[devTheme.accent ?? DEFAULT_ACCENT_THEME];
// 같은 colors 그룹인 두 테마를 한 stylex.props에 넘기면 한쪽이 사라진다.
const htmlTheme = stylex.props(base.colors, base.shadows, styles.page);
const bodyTheme = stylex.props(accent);
document.documentElement.classList.add(...(htmlTheme.className?.split(" ") ?? []));
document.body.classList.add(...(bodyTheme.className?.split(" ") ?? []));

createRoot(app).render(
  <StrictMode>
    <RouterProvider router={getRouter()} />
  </StrictMode>,
);
