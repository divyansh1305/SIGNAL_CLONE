"use client";
// Opened by scanning a new device's QR code with a phone that's already signed in:
// remember the code and open Settings > Linked devices with it filled in.
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

export default function LinkRedirect() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  useEffect(() => {
    try {
      sessionStorage.setItem("link-code", code);
      sessionStorage.setItem("open-settings", "linked");
    } catch {}
    router.replace("/");
  }, [code, router]);
  return (
    <div className="splash">
      <div className="spinner" />
    </div>
  );
}
