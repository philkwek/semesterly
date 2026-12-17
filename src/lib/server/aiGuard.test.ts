import { describe, expect, it, vi } from "vitest";
import {
  aiError,
  aiUnavailable,
  allowedUids,
  readJsonBody,
  requireAiUser,
} from "./aiGuard";

const ENV = {
  SOCLAAS_API_KEY: "test-key",
  AI_ALLOWED_UIDS: " uid-1 , , uid-2 ",
};

function requestWithAuth(auth?: string): Request {
  const headers: Record<string, string> = {};
  if (auth !== undefined) headers.authorization = auth;
  return new Request("http://localhost/api/ai/status", { headers });
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

describe("allowedUids", () => {
  it("splits, trims and drops empty entries", () => {
    expect([...allowedUids(ENV)]).toEqual(["uid-1", "uid-2"]);
    expect([...allowedUids({})]).toEqual([]);
  });
});

describe("requireAiUser", () => {
  it("returns 401 when the Authorization header is missing", async () => {
    const verify = vi.fn(async () => "uid-1");
    const result = await requireAiUser(requestWithAuth(), { verify, env: ENV });
    expect(result).toBeInstanceOf(Response);
    const res = result as Response;
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(res)).toMatchObject({ error: "unauthorized" });
    expect(verify).not.toHaveBeenCalled();
  });

  it("returns 401 when verify throws", async () => {
    const verify = vi.fn(async () => {
      throw new Error("bad token");
    });
    const result = await requireAiUser(requestWithAuth("Bearer tok"), { verify, env: ENV });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);
    expect(await bodyOf(result as Response)).toMatchObject({ error: "unauthorized" });
  });

  it("returns 403 when the uid is not allowlisted", async () => {
    const verify = vi.fn(async () => "uid-3");
    const result = await requireAiUser(requestWithAuth("Bearer tok"), { verify, env: ENV });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    expect(await bodyOf(result as Response)).toMatchObject({ error: "forbidden" });
  });

  it("returns 403 when AI is not configured", async () => {
    const verify = vi.fn(async () => "uid-1");
    const result = await requireAiUser(requestWithAuth("Bearer tok"), {
      verify,
      env: { AI_ALLOWED_UIDS: "uid-1" },
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(403);
    expect(await bodyOf(result as Response)).toMatchObject({ error: "forbidden" });
  });

  it("returns the uid for an allowlisted user with a valid token", async () => {
    const verify = vi.fn(async () => "uid-1");
    const result = await requireAiUser(requestWithAuth("Bearer tok-123"), { verify, env: ENV });
    expect(result).toEqual({ uid: "uid-1" });
    expect(verify).toHaveBeenCalledWith("tok-123");
  });
});

describe("readJsonBody", () => {
  it("returns the parsed body when within the limit", async () => {
    const request = new Request("http://localhost/api/ai", {
      method: "POST",
      body: JSON.stringify({ text: "hello" }),
    });
    const result = await readJsonBody(request, 100);
    expect(result).toEqual({ body: { text: "hello" } });
  });

  it("returns 413 when the body exceeds maxBytes", async () => {
    const request = new Request("http://localhost/api/ai", {
      method: "POST",
      body: JSON.stringify({ text: "hello" }),
    });
    const result = await readJsonBody(request, 5);
    expect(result).toBeInstanceOf(Response);
    const res = result as Response;
    expect(res.status).toBe(413);
    expect(await bodyOf(res)).toMatchObject({ error: "too_large" });
  });

  it("returns 400 for invalid JSON", async () => {
    const request = new Request("http://localhost/api/ai", {
      method: "POST",
      body: "{not json",
    });
    const result = await readJsonBody(request, 100);
    expect(result).toBeInstanceOf(Response);
    const res = result as Response;
    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toMatchObject({ error: "invalid_input" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("aiError / aiUnavailable", () => {
  it("returns the shared error shape with no-store", async () => {
    const response = aiError("invalid_input", "Bad input", 400);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({ error: "invalid_input", message: "Bad input" });
  });

  it("builds the 503 ai_unavailable response", async () => {
    const response = aiUnavailable();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await bodyOf(response)).toEqual({
      error: "ai_unavailable",
      message: "AI is unavailable right now. Try again later.",
    });
  });
});
