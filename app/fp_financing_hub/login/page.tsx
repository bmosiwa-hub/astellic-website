import type { Metadata } from "next";
import { Suspense } from "react";
import LoginForm from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in | FP Financing Hub",
  robots: { index: false, follow: false },
};

export default function FpHubLoginPage() {
  return (
    <main className="min-h-screen bg-brand-light flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-md">
        <div className="mb-8">
          <p className="text-brand-gold text-xs font-bold uppercase tracking-[0.2em]">Astellic</p>
          <p className="text-2xl font-bold text-brand-navy mt-1">FP Financing Hub</p>
          <p className="text-sm text-brand-muted mt-1">Family Planning Financing Intelligence Platform</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
        <p className="text-xs text-brand-muted mt-6 leading-relaxed">
          Private consultancy workspace. Access is granted by an FP Hub Administrator; an Astelfin or HP-Hub account alone does not give access.
        </p>
      </div>
    </main>
  );
}
