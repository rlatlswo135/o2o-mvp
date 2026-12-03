import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { applyDocumentTheme } from "./features/settings/document-theme";
import { loadStartupTheme } from "./features/settings/settings.api";
import { getRouter } from "./router";
import "./styles.css";

const app = document.getElementById("app");
if (!app) throw new Error("Missing #app mount element");

const router = getRouter();

// 그린 뒤에 색이 바뀌지 않게 색을 정하고 나서 그린다(서버가 멈춰도 3초 한도)
applyDocumentTheme(await loadStartupTheme(router.options.context.queryClient));

createRoot(app).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
