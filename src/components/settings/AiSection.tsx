"use client";

import { Sparkles } from "lucide-react";
import { useData } from "@/data/provider";
import { useAiAvailable } from "@/hooks/useAiAvailable";
import { Switch, useToast } from "@/components/ui";
import { SettingsSection } from "./SettingsSection";

const AI_DISCLOSURE =
  "When on, AI sends data to NUS SoC's SoCLaaS AI gateway. This includes quick-add lines you ask it to parse, module outline text and PDF pages you import, and automation descriptions you enter. It also sends new Canvas announcements with that module's open task titles, types and due dates, new Canvas item titles and descriptions to summarise into notes, and the titles, types and due dates of new items and existing tasks they may duplicate. Your Canvas token and other data are never sent.";

export function AiSection() {
  const ai = useAiAvailable();
  const data = useData();
  const { toast } = useToast();
  const settings = data.settings;

  if (ai.loading || !ai.allowed) return null;

  function handleToggle(next: boolean) {
    data
      .updateSettings({ ai: { enabled: next } })
      .catch((error: unknown) => {
        toast({
          title: "Could not save AI setting",
          description:
            error instanceof Error && error.message
              ? error.message
              : "Please try again.",
        });
      });
  }

  return (
    <SettingsSection
      id="ai"
      title="AI assist"
      description="Optional AI help for quick add, module imports, automations, Canvas announcements, duplicate checks, and summaries of Canvas descriptions."
      icon={Sparkles}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-text">Enable AI assist</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            {AI_DISCLOSURE}
          </p>
        </div>
        <Switch
          checked={settings.ai.enabled}
          onChange={handleToggle}
          ariaLabel="Enable AI assist"
        />
      </div>
    </SettingsSection>
  );
}

export default AiSection;
