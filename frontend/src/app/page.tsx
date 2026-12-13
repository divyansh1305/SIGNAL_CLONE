"use client";
// Entry page: shows a splash while the saved session loads, then the app (signed in) or registration.
import { AppProvider, useApp } from "@/store/AppStore";
import AppShell from "@/components/AppShell";
import Onboarding from "@/components/onboarding/Onboarding";
import { Toasts } from "@/components/ui";

function Root() {
  const { state } = useApp();
  if (state.status === "loading")
    return (
      <div className="splash">
        <div className="spinner" />
      </div>
    );
  return state.status === "ready" ? <AppShell /> : <Onboarding />;
}

export default function Page() {
  return (
    <AppProvider>
      <Root />
      <Toasts />
    </AppProvider>
  );
}
