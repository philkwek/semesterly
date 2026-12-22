"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useData } from "@/data/provider";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { SettingsNav } from "@/components/settings/SettingsNav";
import { AccountSection } from "@/components/settings/AccountSection";
import { SemesterSection } from "@/components/settings/SemesterSection";
import { NusmodsSection } from "@/components/settings/NusmodsSection";
import { CanvasSection } from "@/components/settings/CanvasSection";
import { AiSection } from "@/components/settings/AiSection";
import { CustomisationSection } from "@/components/settings/CustomisationSection";
import { NotificationsSection } from "@/components/settings/NotificationsSection";
import { DataSection } from "@/components/settings/DataSection";
import { SetupWizard } from "@/components/settings/SetupWizard";

function SettingsSkeleton() {
  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Semester, sync, notifications, customisation and backup."
      />
      <div className="mb-4 lg:hidden">
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
      <div className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8">
        <div
          className="hidden lg:flex lg:flex-col lg:gap-2"
          aria-hidden="true"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-full" />
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-8 sm:gap-10">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index}>
              <div className="flex flex-col gap-3">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}

function SettingsBody({ setupRequested }: { setupRequested: boolean }) {
  const data = useData();
  const [showWizard, setShowWizard] = useState<boolean>(
    () => setupRequested || data.semesters.length === 0,
  );

  const canDismiss = setupRequested && data.semesters.length > 0;

  // Content mounts after storage loads, so the browser's initial fragment scroll
  // can miss the anchored sections; scroll to the hash once they exist.
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const target = document.getElementById(hash);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Semester, sync, notifications, customisation and backup."
      />

      {showWizard && (
        <div className="mb-8">
          <SetupWizard
            onDismiss={canDismiss ? () => setShowWizard(false) : undefined}
          />
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block">
          <div className="sticky top-8">
            <SettingsNav />
          </div>
        </aside>
        <div className="flex min-w-0 flex-col gap-8 sm:gap-10">
          <AccountSection />
          <SemesterSection />
          <NusmodsSection />
          <CanvasSection />
          <AiSection />
          <CustomisationSection />
          <NotificationsSection />
          <DataSection />
        </div>
      </div>
    </>
  );
}

function SettingsContent() {
  const data = useData();
  const searchParams = useSearchParams();
  const setupRequested = searchParams.get("setup") === "1";

  if (!data.ready) return <SettingsSkeleton />;

  return <SettingsBody setupRequested={setupRequested} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
