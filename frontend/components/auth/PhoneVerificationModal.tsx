"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

interface PhoneVerificationModalProps {
  phoneNumber: string;
  onClose: () => void;
  /** The number is now verified and saved on the account. */
  onVerified: () => void;
}

/** Sends a code to the number over WhatsApp as soon as it opens, and checks it. */
export default function PhoneVerificationModal({ phoneNumber, onClose, onVerified }: PhoneVerificationModalProps) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const started = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // State changes only once the reply arrives, never synchronously inside the effect below
  const request = useCallback(
    () =>
      api.sendPhoneCode(phoneNumber).then((res) => {
        setBusy(false);
        if (!res.success || !res.data) {
          setError(res.message || "We couldn't send the code. Please try again.");
          return;
        }
        setSentTo(res.data.phone);
        setCooldown(res.data.resendInSeconds);
        setCode("");
      }),
    [phoneNumber],
  );

  const send = () => {
    setBusy(true);
    setError("");
    void request();
  };

  // Send the first code as soon as the modal opens (busy starts true for this)
  useEffect(() => {
    if (started.current) return; // React runs effects twice in development
    started.current = true;
    void request();
  }, [request]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (sentTo && !busy) input.current?.focus();
  }, [sentTo, busy]);

  const verify = async (value: string) => {
    setBusy(true);
    setError("");
    const res = await api.verifyPhone(phoneNumber, value);
    setBusy(false);
    if (!res.success) {
      setError(res.message || "We couldn't check the code. Please try again.");
      setCode("");
      return;
    }
    toast.success("Phone number verified");
    onVerified();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-phone-title"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (code.length === 6 && !busy) void verify(code);
        }}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="h-11 w-11 rounded-full bg-green-100 text-green-700 flex items-center justify-center shrink-0">
            <MessageCircle className="h-5 w-5" />
          </span>
          <button type="button" onClick={onClose} aria-label="Close" autoFocus className="p-2 -m-2 text-slate-400 hover:text-slate-600 rounded-full">
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 id="verify-phone-title" className="mt-4 text-lg font-bold text-slate-900">
          {sentTo ? "Check your WhatsApp" : "Verify your phone number"}
        </h2>

        {sentTo ? (
          <>
            <p className="mt-1 text-sm text-slate-600">
              We sent a 6-digit code to <strong className="text-slate-900 whitespace-nowrap">{sentTo}</strong>. It works for 10 minutes.
            </p>
            <label htmlFor="phone-code" className="sr-only">6-digit code</label>
            <input
              id="phone-code"
              ref={input}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              value={code}
              disabled={busy}
              aria-invalid={!!error}
              aria-describedby={error ? "phone-code-error" : undefined}
              onChange={(e) => {
                const value = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(value);
                if (value.length === 6 && value !== code) void verify(value);
              }}
              className="mt-5 w-full h-14 rounded-xl border-2 border-slate-200 text-center text-2xl font-bold tracking-[0.5em] indent-[0.5em] text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 aria-[invalid=true]:border-red-400 disabled:opacity-60"
            />
          </>
        ) : busy ? (
          <p role="status" className="mt-1 text-sm text-slate-600">Sending a WhatsApp code to {phoneNumber}…</p>
        ) : null}

        {error && <p id="phone-code-error" role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}

        <button
          type={sentTo ? "submit" : "button"}
          onClick={sentTo ? undefined : send}
          disabled={busy || (!!sentTo && code.length < 6)}
          className="mt-5 w-full bg-blue-600 text-white font-semibold py-3 rounded-xl hover:bg-blue-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {sentTo ? "Verify number" : busy ? "Sending" : "Try again"}
        </button>

        {sentTo && (
          <div className="mt-4 text-sm text-slate-500 text-center space-y-1">
            <p>
              No code?{" "}
              {cooldown > 0 ? (
                <span>Send again in {cooldown}s</span>
              ) : (
                <button type="button" onClick={send} disabled={busy} className="font-medium text-blue-600 hover:underline disabled:opacity-50">
                  Send again
                </button>
              )}
            </p>
            <p>
              The number must be on WhatsApp.{" "}
              <button type="button" onClick={onClose} className="font-medium text-blue-600 hover:underline">Use a different number</button>
            </p>
          </div>
        )}
      </form>
    </div>
  );
}
