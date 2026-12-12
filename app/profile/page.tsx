import { Suspense } from "react";
import { ProfileShellRouter } from "@/components/profile/profile-shell-router";

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background p-6 text-[13px] text-text-secondary">
          Loading profile workspace...
        </div>
      }
    >
      <ProfileShellRouter />
    </Suspense>
  );
}
