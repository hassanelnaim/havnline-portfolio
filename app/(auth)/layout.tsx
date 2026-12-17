import { Clock, PhoneCall, Trophy } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";

const POINTS = [
  { icon: Clock, title: "Call at the right time", text: "Every lead shows when the restaurant is slow, so owners have time to talk." },
  { icon: PhoneCall, title: "One tap to call", text: "Your own phone rings, then you're connected. Every call is tracked." },
  { icon: Trophy, title: "See your progress", text: "Ranks, milestones and commissions update as you close." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="relative hidden overflow-hidden bg-ink lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-brand/25 blur-[110px]" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-[380px] w-[380px] rounded-full bg-[#60A5FA]/10 blur-[100px]" />
        <div className="relative flex items-center gap-3">
          <LogoMark className="h-10 w-10" />
          <div>
            <div className="font-display text-[17px] font-semibold text-white">HavnLine</div>
            <div className="text-[12px] text-[#8A93A6]">Sales portfolio</div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h2 className="font-display text-[34px] font-semibold leading-[1.15] tracking-tight text-white">Call the right restaurant at the right time.</h2>
          <div className="mt-9 space-y-6">
            {POINTS.map((p) => (
              <div key={p.title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10"><p.icon className="h-[18px] w-[18px] text-[#93B4F5]" /></div>
                <div>
                  <div className="text-[14.5px] font-semibold text-white">{p.title}</div>
                  <div className="mt-0.5 text-[13.5px] leading-relaxed text-[#9AA3B5]">{p.text}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-[12px] text-[#6B7489]">© {new Date().getFullYear()} HavnLine</div>
      </div>

      <div className="flex flex-col items-center justify-center bg-paper px-6 py-12">
        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <LogoMark className="h-10 w-10" />
          <div>
            <div className="font-display text-[17px] font-semibold text-ink">HavnLine</div>
            <div className="text-[12px] text-text-faint">Sales portfolio</div>
          </div>
        </div>
        <div className="w-full max-w-[380px]">{children}</div>
      </div>
    </div>
  );
}
