"use client";

// Cloudflare Turnstile (isteğe bağlı). Jeton tek kullanımlıktır: her form yanıtından sonra yenilenir.

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { CAPTCHA_FIELD } from "@/lib/password";

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** resetOn: useActionState durumu; değiştiğinde yeni jeton alınır. */
export function Turnstile({ resetOn }: { resetOn: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState("");

  useEffect(() => {
    if (!ready || !box.current || !window.turnstile) return;
    const id = window.turnstile.render(box.current, {
      sitekey: SITE_KEY,
      callback: setToken,
      "expired-callback": () => setToken(""),
      "error-callback": () => setToken(""),
    });
    widget.current = id;
    return () => {
      widget.current = null;
      window.turnstile?.remove(id);
    };
  }, [ready]);

  useEffect(() => {
    if (!widget.current) return;
    setToken("");
    window.turnstile?.reset(widget.current);
  }, [resetOn]);

  if (!SITE_KEY) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setReady(true)} />
      <div ref={box} />
      <input type="hidden" name={CAPTCHA_FIELD} value={token} />
    </>
  );
}
