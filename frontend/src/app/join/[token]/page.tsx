"use client";
// Group link: /join/<token>. Remember the token and open the app, which shows the
// "Join group?" sheet once you're signed in (after registering, if needed).
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

export default function JoinRedirect() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  useEffect(() => {
    try {
      sessionStorage.setItem("join-token", token);
    } catch {}
    router.replace("/");
  }, [token, router]);
  return (
    <div className="splash">
      <div className="spinner" />
    </div>
  );
}
