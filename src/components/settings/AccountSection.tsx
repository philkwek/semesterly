"use client";

import { useState, type ReactNode } from "react";
import { HardDrive, LogOut, UserRound } from "lucide-react";
import { useAuth } from "@/data/provider";
import { Button, Skeleton, useToast } from "@/components/ui";
import { Notice, SettingsSection } from "./SettingsSection";

function initialsOf(name: string | null, email: string | null): string {
  const source = (name ?? email ?? "").trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 1).toUpperCase();
}

function Anchor({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-text">
      {children}
    </code>
  );
}

export function AccountSection() {
  const auth = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function handleSignIn() {
    setBusy(true);
    try {
      await auth.signInWithGoogle();
    } catch (error) {
      toast({
        title: "Sign in failed",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Could not sign in with Google. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await auth.signOut();
      toast({ title: "Signed out" });
    } catch (error) {
      toast({
        title: "Sign out failed",
        description:
          error instanceof Error && error.message
            ? error.message
            : "Could not sign out. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection
      id="account"
      title="Account"
      description="How your data is stored and synced."
      icon={UserRound}
    >
      {auth.mode === "local" ? (
        <>
          <div className="flex items-start gap-3 px-4 py-4 sm:px-5">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 ring-1 ring-hairline text-text-muted"
              aria-hidden="true"
            >
              <HardDrive className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-text">This browser only</p>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                {"Data is saved in this browser only. Add Firebase config to sync across your phone and laptop."}
              </p>
            </div>
          </div>
          <div className="px-4 py-4 sm:px-5">
            <Notice tone="info">
              Add the <Anchor>NEXT_PUBLIC_FIREBASE_*</Anchor> environment variables
              from <Anchor>README.md</Anchor> and restart the app to enable Google
              sign-in and cloud sync.
            </Notice>
          </div>
        </>
      ) : auth.loading ? (
        <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
          <Skeleton circle className="h-10 w-10" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-9 w-24" />
        </div>
      ) : auth.user ? (
        <div className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {auth.user.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element -- Google avatar URL, no image loader needed.
              <img
                src={auth.user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-full border-[0.5px] border-hairline object-cover"
              />
            ) : (
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[0.5px] border-hairline bg-surface-2 font-display text-sm text-text-muted"
                aria-hidden="true"
              >
                {initialsOf(auth.user.displayName, auth.user.email)}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium text-text">
                {auth.user.displayName || "Signed in"}
              </p>
              {auth.user.email && (
                <p className="truncate font-mono text-xs text-text-muted">
                  {auth.user.email}
                </p>
              )}
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
            loading={busy}
            onClick={handleSignOut}
          >
            Sign out
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
          <p className="text-[13px] leading-relaxed text-text-muted">
            Sign in to sync your semesters, modules, tasks and notes across devices.
          </p>
          <div>
            <Button
              variant="primary"
              leftIcon={<UserRound className="h-4 w-4" aria-hidden="true" />}
              loading={busy}
              onClick={handleSignIn}
            >
              Sign in with Google
            </Button>
          </div>
        </div>
      )}
    </SettingsSection>
  );
}

export default AccountSection;
