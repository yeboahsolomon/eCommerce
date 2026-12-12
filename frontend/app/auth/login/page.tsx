"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { AlertCircle, Clock, Loader2, Lock, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { GoogleLogin, CredentialResponse } from "@react-oauth/google";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Checkbox } from "@/components/ui/Checkbox";
import { useAuth } from "@/context/AuthContext";
import { getSafeRedirect } from "@/lib/auth-redirect";
import { SITE } from "@/lib/site";

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const GOOGLE_ENABLED = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

/** Short explanation of why the user is being asked to sign in. */
function ContextBanner({ redirect, reason }: { redirect: string; reason: string | null }) {
  if (reason === "expired") {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        <Clock className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Your session expired. Sign in again and we&apos;ll take you back to where you left off.</p>
      </div>
    );
  }
  if (redirect.startsWith("/checkout")) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
        <ShoppingCart className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Sign in to complete your order. Your cart is saved and you&apos;ll go straight back to checkout.</p>
      </div>
    );
  }
  if (redirect !== "/") {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Please sign in to continue.</p>
      </div>
    );
  }
  return null;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = getSafeRedirect(searchParams.get("redirect"));
  const reason = searchParams.get("reason");
  const { login, googleLogin, isAuthenticated, isLoading: authLoading } = useAuth();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Already signed in (e.g. opened /auth/login in a new tab) → continue
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.replace(redirectTo);
    }
  }, [authLoading, isAuthenticated, redirectTo, router]);

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });

  useEffect(() => {
    setFocus("email");
  }, [setFocus]);

  const registerHref = redirectTo !== "/" ? `/auth/register?redirect=${encodeURIComponent(redirectTo)}` : "/auth/register";

  async function onSubmit(data: LoginFormValues) {
    setIsSubmitting(true);
    setFormError(null);
    try {
      const response = await login(data.email, data.password, data.rememberMe);
      if (response.success && response.otpRequired) {
        // Platform administrators use the separate admin portal
        toast.info("Administrators sign in through the admin portal.");
        router.push("/admin/login");
        return;
      }
      if (response.success) {
        toast.success("Welcome back!");
        router.replace(redirectTo);
        return;
      }
      setFormError(response.message || "Incorrect email or password.");
    } catch {
      setFormError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function onGoogleSuccess(credentialResponse: CredentialResponse) {
    if (!credentialResponse.credential) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      const response = await googleLogin(credentialResponse.credential);
      if (response.success) {
        toast.success("Signed in with Google");
        router.replace(redirectTo);
      } else {
        setFormError(response.message || "Google sign-in failed. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="px-6 py-8 sm:px-10 sm:py-12">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h1>
        <p className="text-sm text-slate-500">Sign in to your {SITE.name} account</p>
      </div>

      <div className="space-y-5">
        <ContextBanner redirect={redirectTo} reason={reason} />

        {formError && (
          <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{formError}</p>
          </div>
        )}

        {GOOGLE_ENABLED && (
          <>
            <div className="flex justify-center">
              <GoogleLogin
                onSuccess={onGoogleSuccess}
                onError={() => setFormError("Google sign-in was cancelled or failed.")}
                text="continue_with"
                shape="pill"
                width="320"
              />
            </div>
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-3 text-slate-400">or sign in with email</span>
              </div>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            className="h-11"
            {...register("email")}
            error={errors.email?.message}
          />

          <div className="space-y-2">
            <PasswordInput
              label="Password"
              autoComplete="current-password"
              placeholder="Enter your password"
              className="h-11"
              {...register("password")}
              error={errors.password?.message}
            />
            <div className="flex items-center justify-between pt-1">
              <label htmlFor="rememberMe" className="flex cursor-pointer select-none items-center gap-2 text-sm text-slate-600">
                <Checkbox id="rememberMe" {...register("rememberMe")} />
                Keep me signed in
              </label>
              <Link href="/auth/forgot-password" className="text-sm font-medium text-blue-600 hover:underline">
                Forgot password?
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        <p className="text-center text-sm text-slate-500">
          New to {SITE.name}?{" "}
          <Link href={registerHref} className="font-semibold text-blue-600 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-96 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
