"use client";

import { useState } from "react";
import Link from "next/link";
import GoogleButton from "@/components/auth/GoogleButton";
import { CheckCircle2, Download, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { api } from "@/lib/api";

type DeletionStatus = { hasPassword: boolean; blockers: string[] };

/** Download everything we hold, or delete the account. */
export default function AccountData() {
  const [exporting, setExporting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<DeletionStatus | null>(null);

  const exportData = async () => {
    setExporting(true);
    const res = await api.exportMyData();
    setExporting(false);
    if (!res.success || !res.data) {
      toast.error(res.message || "Couldn't prepare your data");
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `my-data-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openDelete = async () => {
    setChecking(true);
    const res = await api.getDeletionStatus();
    setChecking(false);
    if (res.success && res.data) setStatus(res.data);
    else toast.error(res.message || "Couldn't check your account");
  };

  return (
    <>
      <section className="bg-white p-6 rounded-2xl border border-slate-200">
        <h2 className="text-lg font-semibold text-slate-900 mb-1">Your data</h2>
        <p className="text-sm text-slate-500 mb-4">
          Download a copy of what we hold about you: your profile, addresses, orders, reviews, notifications and, if you sell, your store.
        </p>
        <button
          type="button"
          onClick={exportData}
          disabled={exporting}
          className="bg-white border border-slate-300 text-slate-700 font-medium py-2 px-4 rounded-lg hover:bg-slate-50 transition inline-flex items-center gap-2 disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Download my data
        </button>
      </section>

      <section className="bg-white p-6 rounded-2xl border border-red-200">
        <h2 className="text-lg font-semibold text-slate-900 mb-1">Delete account</h2>
        <p className="text-sm text-slate-500 mb-4">Remove your account and personal details for good.</p>
        <button
          type="button"
          onClick={openDelete}
          disabled={checking}
          className="border border-red-300 text-red-600 font-medium py-2 px-4 rounded-lg hover:bg-red-50 transition inline-flex items-center gap-2 disabled:opacity-50"
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Delete my account
        </button>
      </section>

      {status && <DeleteDialog status={status} onClose={() => setStatus(null)} />}
    </>
  );
}

function DeleteDialog({ status, onClose }: { status: DeletionStatus; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const blocked = status.blockers.length > 0;

  const remove = async (proof: { password: string } | { googleCredential: string }) => {
    setError("");
    setDeleting(true);
    const res = await api.deleteAccount(proof);
    setDeleting(false);
    if (!res.success) {
      setError(res.message || "Couldn't delete your account");
      return;
    }
    try {
      // Cart, recently viewed and the rest kept in this browser
      localStorage.clear();
    } catch {
      /* storage is off, so there is nothing to clear */
    }
    setDeleted(true);
  };

  // A full page load, so nothing of the old account stays in memory.
  const leave = () => window.location.replace("/");
  const close = deleted ? leave : deleting ? undefined : onClose;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onClick={close}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Delete account"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && close?.()}
        onSubmit={(e) => {
          e.preventDefault();
          if (status.hasPassword && !blocked && !deleting && !deleted) remove({ password });
        }}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4 text-sm text-slate-600"
      >
        {deleted ? (
          <div className="text-center space-y-4">
            <CheckCircle2 className="h-12 w-12 text-green-600 mx-auto" />
            <h3 className="text-lg font-bold text-slate-900">Your account was deleted</h3>
            <p>You have been signed out.</p>
            <button type="button" autoFocus onClick={leave} className="px-4 py-2.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg">
              Go to the home page
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {blocked ? "Your account can't be deleted yet" : "Delete your account?"}
              </h3>
              <button type="button" onClick={close} aria-label="Close" autoFocus={blocked} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {blocked ? (
              <>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-900">
                  {status.blockers.map((b) => <li key={b}>{b}</li>)}
                </ul>
                <div className="flex justify-end">
                  <Link href="/account/orders" className="px-4 py-2.5 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg">
                    View my orders
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p>
                  <strong className="text-slate-900">Removed:</strong> your name, contact details, addresses, cart, wishlist and
                  notifications. If you have a store, it closes and its products leave the site.
                </p>
                <p>
                  <strong className="text-slate-900">Kept without your name:</strong> records of past orders and payments, your
                  reviews and answered questions.
                </p>
                <p className="font-medium text-red-600">This can&apos;t be undone.</p>

                {status.hasPassword ? (
                  <PasswordInput
                    label="Enter your password to confirm"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    autoFocus
                    error={error}
                  />
                ) : (
                  <div className="space-y-2">
                    {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? (
                      <>
                        <p>Sign in with Google once more. Your account is deleted as soon as you do:</p>
                        <GoogleButton
                          onSuccess={({ credential }) => credential && remove({ googleCredential: credential })}
                          onError={() => setError("Google sign-in was cancelled or failed.")}
                          text="continue_with"
                        />
                      </>
                    ) : (
                      <p className="text-red-600">Google sign-in isn&apos;t available. Contact support to delete your account.</p>
                    )}
                    {error && <p role="alert" className="text-xs font-medium text-red-500">{error}</p>}
                  </div>
                )}

                <div className="flex justify-end gap-3">
                  <button type="button" onClick={close} disabled={deleting} className="px-4 py-2.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50">
                    Keep my account
                  </button>
                  {status.hasPassword && (
                    <button type="submit" disabled={deleting} className="px-4 py-2.5 font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50 inline-flex items-center gap-2">
                      {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Delete account
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </form>
    </div>
  );
}
