"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Eye, EyeOff, LinkOff, RefreshCw, ShieldCheck } from "lucide-react";
import { CanvasReviewSheet } from "@/components/canvas/CanvasReviewSheet";
import { useCanvasReview } from "@/components/canvas/useCanvasReview";
import { useData } from "@/data/provider";
import { useSemester } from "@/hooks/useSemester";
import { IGNORE_COURSE, useCanvasSync } from "@/hooks/useCanvasSync";
import { matchCourseToModule } from "@/lib/canvasSync";
import type { CanvasCourseDTO, ID } from "@/lib/types";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Select,
  useToast,
} from "@/components/ui";
import { Notice, SettingsSection } from "./SettingsSection";

const DEFAULT_CANVAS_URL = "https://canvas.nus.edu.sg";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessageFrom(raw: unknown, fallback: string): string {
  if (isRecord(raw) && typeof raw.message === "string" && raw.message.trim()) {
    return raw.message;
  }
  return fallback;
}

function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Never";
  return format(date, "d MMM yyyy, HH:mm");
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 ring-1 ring-hairline px-3 py-2.5">
      <p className="label-mono">{label}</p>
      <p className="num mt-1 truncate text-[13px] font-medium text-text">
        {value}
      </p>
    </div>
  );
}

export function CanvasPanel() {
  const data = useData();
  const { semester, modules, tasks } = useSemester();
  const canvas = data.settings.canvas;
  const { sync, syncing, lastError, lastResult } = useCanvasSync();
  const { toast } = useToast();

  const [baseUrl, setBaseUrl] = useState(
    () => canvas.baseUrl || DEFAULT_CANVAS_URL,
  );
  const [token, setToken] = useState(() => canvas.token ?? "");
  const [showToken, setShowToken] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedName, setVerifiedName] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const includeEvents = canvas.includeEvents ?? true;
  const courseMap = canvas.courseMap ?? {};
  const lastSyncAt = canvas.lastSyncAt ?? null;
  const hasSavedToken = Boolean(canvas.token);
  const trimmedToken = token.trim();
  const trimmedBaseUrl = baseUrl.trim() || DEFAULT_CANVAS_URL;
  const canvasTaskCount = tasks.filter((task) => task.source === "canvas").length;

  async function handleVerify() {
    if (!trimmedToken) {
      setVerifyError("Enter your Canvas base URL and personal access token.");
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    setVerifiedName(null);
    try {
      const res = await fetch("/api/canvas/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: trimmedBaseUrl, token: trimmedToken }),
      });
      const raw: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          errorMessageFrom(raw, `Verification failed (${res.status}).`),
        );
      }
      const name =
        isRecord(raw) &&
        isRecord(raw.user) &&
        typeof raw.user.name === "string"
          ? raw.user.name
          : "";
      await data.updateSettings({
        canvas: { baseUrl: trimmedBaseUrl, token: trimmedToken },
      });
      setVerifiedName(name || "Canvas");
      toast({
        title: "Canvas connected",
        description: name ? `Verified as ${name}.` : "Token verified.",
      });
    } catch (err) {
      setVerifyError(
        err instanceof Error && err.message
          ? err.message
          : "Could not verify Canvas. Check the URL and token.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleSync() {
    if (!trimmedToken) {
      setVerifyError("Add and verify a Canvas access token first.");
      return;
    }
    if (!semester) {
      setVerifyError("Create a semester before syncing Canvas.");
      return;
    }
    setVerifyError(null);
    try {
      await data.updateSettings({
        canvas: {
          baseUrl: trimmedBaseUrl,
          token: trimmedToken,
          includeEvents,
        },
      });
    } catch (err) {
      toast({
        title: "Could not save Canvas settings",
        description:
          err instanceof Error && err.message ? err.message : "Please try again.",
      });
      return;
    }
    const result = await sync({
      baseUrl: trimmedBaseUrl,
      token: trimmedToken,
      includeEvents,
    });
    if (result) {
      toast({
        title: "Canvas synced",
        description: `${result.review} to review · ${result.updated} updated`,
      });
    }
  }

  function handleToggleEvents(next: boolean) {
    data
      .updateSettings({ canvas: { includeEvents: next } })
      .catch((error: unknown) => {
        toast({
          title: "Could not update Canvas options",
          description:
            error instanceof Error && error.message
              ? error.message
              : "Please try again.",
        });
      });
  }

  function handleCourseChange(courseId: number, value: string) {
    const nextMap: Record<string, ID> = { ...courseMap };
    const key = String(courseId);
    // "" is kept: it stops the next sync from linking the course again.
    nextMap[key] = value;
    data
      .updateSettings({ canvas: { courseMap: nextMap } })
      .catch((error: unknown) => {
        toast({
          title: "Could not update course mapping",
          description:
            error instanceof Error && error.message
              ? error.message
              : "Please try again.",
        });
      });
  }

  async function handleDisconnect() {
    try {
      await data.updateSettings({
        canvas: { token: null, lastSyncAt: null },
      });
      setToken("");
      setVerifiedName(null);
      setVerifyError(null);
      toast({
        title: "Canvas disconnected",
        description: "Your access token was removed.",
      });
    } catch (error) {
      toast({
        title: "Could not disconnect Canvas",
        description:
          error instanceof Error && error.message ? error.message : "Please try again.",
      });
    }
  }

  function resolveCourseValue(course: CanvasCourseDTO): string {
    const override = courseMap[String(course.id)];
    if (override === IGNORE_COURSE || override === "") return override;
    if (override && modules.some((m) => m.id === override)) return override;
    const auto = matchCourseToModule(course, modules, undefined);
    return auto ?? "";
  }

  const courses = lastResult?.courses ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Canvas base URL"
          htmlFor="canvas-base-url"
          hint="Usually https://canvas.nus.edu.sg."
        >
          <Input
            id="canvas-base-url"
            type="url"
            value={baseUrl}
            placeholder={DEFAULT_CANVAS_URL}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setBaseUrl(e.target.value)}
            className="font-mono"
          />
        </Field>

        <Field label="Personal access token" htmlFor="canvas-token">
          <div className="relative">
            <Input
              id="canvas-token"
              type={showToken ? "text" : "password"}
              value={token}
              placeholder="Paste your access token"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setToken(e.target.value)}
              className="pr-12 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowToken((value) => !value)}
              aria-label={showToken ? "Hide token" : "Show token"}
              aria-pressed={showToken}
              className="pressable absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-text-muted transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              {showToken ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </Field>
      </div>

      <p className="text-xs leading-relaxed text-text-muted">
        {"Canvas → Account → Settings → + New Access Token. The token is stored in your account and only sent to this app's server to talk to Canvas."}
      </p>

      <div className="flex items-center gap-3 rounded-xl bg-surface-2 ring-1 ring-hairline px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium text-text">Include calendar events</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            Also import Canvas events, not just assignments.
          </p>
        </div>
        <Checkbox
          checked={includeEvents}
          onChange={handleToggleEvents}
          ariaLabel="Include Canvas calendar events"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          leftIcon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          loading={verifying}
          disabled={!trimmedToken}
          onClick={handleVerify}
        >
          Verify
        </Button>
        <Button
          variant="primary"
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          loading={syncing}
          disabled={!trimmedToken || !semester}
          onClick={handleSync}
        >
          Sync now
        </Button>
        {hasSavedToken && (
          <Button
            variant="secondary"
            leftIcon={<LinkOff className="h-4 w-4" aria-hidden="true" />}
            onClick={handleDisconnect}
          >
            Disconnect
          </Button>
        )}
      </div>

      {verifyError && <Notice tone="danger">{verifyError}</Notice>}
      {verifiedName && !verifyError && (
        <Notice tone="success">
          Verified as {verifiedName}. Canvas is ready to sync.
        </Notice>
      )}
      {lastError && <Notice tone="danger">{lastError}</Notice>}
      {lastResult && !lastError && (
        <Notice tone="success">
          Synced: {lastResult.review} to review, {lastResult.updated} updated.
        </Notice>
      )}

      <div className="grid gap-2 sm:grid-cols-3">
        <StatTile label="Last synced" value={formatSyncTime(lastSyncAt)} />
        <StatTile
          label="Last sync"
          value={
            lastResult
              ? `${lastResult.review} to review · ${lastResult.updated} updated`
              : "—"
          }
        />
        <StatTile
          label="Canvas tasks"
          value={`${canvasTaskCount} in this semester`}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <div>
          <h3 className="font-display text-[15px] text-text">Course mapping</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
            Courses are auto-matched to modules by code. Ignore a course to skip
            its assignments and events. Changes apply on the next sync.
          </p>
        </div>

        {courses.length === 0 ? (
          <p className="rounded-xl bg-surface-2 ring-1 ring-hairline px-3.5 py-3 text-[13px] text-text-muted">
            Run a sync to see your Canvas courses and map them to modules.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl bg-surface-2 ring-1 ring-hairline ring-1 ring-hairline">
            <div className="hidden grid-cols-[minmax(0,1fr)_12rem] gap-3 border-b-[0.5px] border-hairline px-3.5 py-2 sm:grid">
              <span className="label-mono">Canvas course</span>
              <span className="label-mono">Module</span>
            </div>
            <ul className="divide-hairline">
              {courses.map((course) => {
                const value = resolveCourseValue(course);
                return (
                  <li
                    key={course.id}
                    className="grid grid-cols-1 gap-2 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center sm:gap-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-text">
                        {course.name}
                      </p>
                      <p className="num mt-0.5 truncate text-xs text-text-muted">
                        {[course.courseCode, `Course ${course.id}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <Select
                      value={value}
                      onChange={(next) => handleCourseChange(course.id, next)}
                      options={[
                        { value: "", label: "Not linked" },
                        ...modules.map((mod) => ({
                          value: mod.id,
                          label: `${mod.code} — ${mod.name}`,
                        })),
                        { value: IGNORE_COURSE, label: "Ignore course" },
                      ]}
                      ariaLabel={`Module for ${course.name}`}
                      searchable
                      className="text-[13px]"
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export function CanvasSection() {
  const { total } = useCanvasReview();
  const [reviewOpen, setReviewOpen] = useState(false);

  return (
    <SettingsSection
      id="canvas"
      title="Canvas"
      description="Sync assignments and events from Canvas LMS. New ones wait for your review."
      icon={RefreshCw}
    >
      {total > 0 && (
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <p className="text-[15px] font-medium text-text">
            {total} item{total === 1 ? "" : "s"} to review
          </p>
          <Button size="sm" onClick={() => setReviewOpen(true)}>
            Review
          </Button>
        </div>
      )}
      <div className="px-4 py-4 sm:px-5">
        <CanvasPanel />
      </div>
      <CanvasReviewSheet open={reviewOpen} onClose={() => setReviewOpen(false)} />
    </SettingsSection>
  );
}

export default CanvasSection;
