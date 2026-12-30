import { createInertiaApp } from "@ilha/inertia";

import "./app.css";
import { AuthLayout } from "./layouts/AuthLayout";

createInertiaApp({
  layout: () => AuthLayout,
  pages: "./pages",
  title: (title: string) => (title ? `${title} — elmofire` : "elmofire"),
});
