import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 text-center">
      <LogoMark className="h-11 w-11" />
      <h1 className="mt-6 font-display text-[26px] font-semibold tracking-tight text-ink">Page not found</h1>
      <p className="mt-2 max-w-sm text-[14px] text-text-muted">That link doesn&apos;t go anywhere. The lead may have been deleted, or the address is mistyped.</p>
      <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand px-5 text-[13.5px] font-medium text-white hover:bg-brand-dark">Go to my portfolio</Link>
    </div>
  );
}
