import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { signInAction } from "@/app/actions/auth";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";

export const metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-7 shadow-card sm:p-8">
      <h1 className="font-display text-[24px] font-semibold tracking-tight text-ink">Welcome back</h1>
      <p className="mt-1.5 text-[13.5px] text-text-muted">Log in to your sales portfolio. Your admin creates accounts, so ask them if you need one.</p>

      {searchParams.error && (
        <div className="mt-5 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {searchParams.error}
        </div>
      )}

      <form action={signInAction} className="mt-6 space-y-4">
        <div><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" required className="mt-1.5 h-11" /></div>
        <div><Label htmlFor="password">Password</Label><div className="mt-1.5"><PasswordInput id="password" name="password" autoComplete="current-password" required className="h-11" /></div></div>
        <SubmitButton />
      </form>

      <p className="mt-6 text-center text-[12px] text-text-faint">
        By logging in, you agree to the <Link href="/terms" className="font-medium text-text-muted underline underline-offset-2 hover:text-text">Sales Agreement</Link>.
      </p>
    </div>
  );
}
