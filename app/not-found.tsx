import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <SurfaceCard elevation="raised" padding="lg" className="max-w-md w-full">
        <div className="flex items-center gap-2 text-warning">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <span className="font-mono text-[12px] font-semibold">
            404 · Route unavailable
          </span>
        </div>
        <h1 className="mt-3 text-[20px] font-semibold tracking-tight text-foreground">
          Operational route not yet active
        </h1>
        <p className="mt-1.5 text-[13px] text-text-secondary leading-relaxed">
          This route is not active in the current GAJASENTINEL workspace. Return
          to sign in to access your authorised dashboard.
        </p>
        <div className="mt-5">
          <Link
            href="/login"
            className="gs-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to Sign In
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}
