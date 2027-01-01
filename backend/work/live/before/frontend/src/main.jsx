import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";

import "./App.css";
import "./darkContrast.css";
import ToastProvider from "./components/common/ToastProvider";

const admin = window.location.pathname.startsWith("/admin");
const Entry = lazy(() => admin ? import("./routes/AdminRoutes.jsx") : import("./App.jsx"));


createRoot(document.getElementById("root")).render(

  <StrictMode>
    <Suspense fallback={<div role="status" style={{ padding: 20 }}>Loading PlanWise…</div>}>
      {admin ? <ToastProvider><Entry /></ToastProvider> : <Entry />}
    </Suspense>
  </StrictMode>

);