import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";

import "./App.css";
import ToastProvider from "./components/common/ToastProvider";

const admin = window.location.pathname.startsWith("/admin");
const Entry = lazy(() => admin ? import("./routes/AdminRoutes.jsx") : import("./App.jsx"));


const savedTheme =
  localStorage.getItem(admin ? "planwise-admin-theme" : "planwise-theme") || "light";

if (savedTheme === "system") {

  const prefersDark = window.matchMedia(
    "(prefers-color-scheme: dark)"
  ).matches;

  document.documentElement.setAttribute(
    "data-theme",
    prefersDark ? "dark" : "light"
  );

} else {

  document.documentElement.setAttribute(
    "data-theme",
    savedTheme
  );

}


createRoot(document.getElementById("root")).render(

  <StrictMode>
    <Suspense fallback={<div role="status" style={{ padding: 20 }}>Loading PlanWise…</div>}>
      {admin ? <ToastProvider><Entry /></ToastProvider> : <Entry />}
    </Suspense>
  </StrictMode>

);