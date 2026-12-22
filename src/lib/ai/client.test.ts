import { describe, expect, it, vi } from "vitest";
import {
  AiClientError,
  aiErrorMessage,
  aiPost,
  fetchAiStatus,
} from "./client";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function nonJsonResponse(status: number): Response {
  return {
    ok: false,
    status,
    json: async () => {
      throw new SyntaxError("Unexpected token < in JSON");
    },
  } as unknown as Response;
}

function mockFetch(impl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>): typeof fetch {
  return vi.fn(impl) as unknown as typeof fetch;
}

const getToken = async (): Promise<string | null> => "test-token";

describe("aiPost", () => {
  it("posts JSON with the bearer token and returns the parsed body", async () => {
    const fetchImpl = mockFetch(async () => jsonResponse({ result: { title: "Lab 1" } }));
    const response = await aiPost<{ text: string }, { result: { title: string } }>(
      "/api/ai/quickadd",
      { text: "lab 1 friday" },
      { getToken, fetchImpl },
    );

    expect(response).toEqual({ result: { title: "Lab 1" } });

    const calls = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toBe("/api/ai/quickadd");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer test-token",
    });
    expect(init.body).toBe(JSON.stringify({ text: "lab 1 friday" }));
  });

  it("maps an error JSON response to the error code and message", async () => {
    const fetchImpl = mockFetch(async () =>
      jsonResponse({ error: "too_large", message: "Outline is too long." }, 413),
    );

    const error = await aiPost("/api/ai/outline", {}, { getToken, fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(AiClientError);
    expect((error as AiClientError).code).toBe("too_large");
    expect((error as AiClientError).message).toBe("Outline is too long.");
  });

  it("maps a non-JSON 502 response to ai_unavailable", async () => {
    const fetchImpl = mockFetch(async () => nonJsonResponse(502));

    const error = await aiPost("/api/ai/quickadd", {}, { getToken, fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(AiClientError);
    expect((error as AiClientError).code).toBe("ai_unavailable");
  });

  it("maps unknown error codes to ai_unavailable", async () => {
    const fetchImpl = mockFetch(async () =>
      jsonResponse({ error: "weird_code", message: "nope" }, 500),
    );

    const error = await aiPost("/api/ai/quickadd", {}, { getToken, fetchImpl }).catch((e) => e);
    expect((error as AiClientError).code).toBe("ai_unavailable");
  });

  it("maps a rejected fetch to network", async () => {
    const fetchImpl = mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });

    const error = await aiPost("/api/ai/quickadd", {}, { getToken, fetchImpl }).catch((e) => e);
    expect(error).toBeInstanceOf(AiClientError);
    expect((error as AiClientError).code).toBe("network");
  });

  it("throws not_signed_in when the token getter returns null", async () => {
    const fetchImpl = mockFetch(async () => jsonResponse({}));
    const error = await aiPost("/api/ai/quickadd", {}, {
      getToken: async () => null,
      fetchImpl,
    }).catch((e) => e);

    expect(error).toBeInstanceOf(AiClientError);
    expect((error as AiClientError).code).toBe("not_signed_in");
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });

  it("rethrows AbortError untouched", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    const fetchImpl = mockFetch(async () => {
      throw abort;
    });

    const error = await aiPost("/api/ai/quickadd", {}, { getToken, fetchImpl }).catch((e) => e);
    expect(error).toBe(abort);
    expect(error).not.toBeInstanceOf(AiClientError);
  });
});

describe("fetchAiStatus", () => {
  it("returns true when the status endpoint reports available", async () => {
    const fetchImpl = mockFetch(async () => jsonResponse({ available: true }));
    expect(await fetchAiStatus({ getToken, fetchImpl })).toBe(true);

    const calls = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls;
    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toBe("/api/ai/status");
    expect(init.method).toBe("GET");
    expect(init.headers).toEqual({ Authorization: "Bearer test-token" });
  });

  it("returns false when the status endpoint reports unavailable", async () => {
    const fetchImpl = mockFetch(async () => jsonResponse({ available: false }));
    expect(await fetchAiStatus({ getToken, fetchImpl })).toBe(false);
  });

  it("returns false when the token is missing", async () => {
    const fetchImpl = mockFetch(async () => jsonResponse({ available: true }));
    expect(await fetchAiStatus({ getToken: async () => null, fetchImpl })).toBe(false);
  });

  it("returns null on 5xx or rejected fetch, and false on 4xx", async () => {
    const failingHttp = mockFetch(async () => jsonResponse({ available: true }, 500));
    expect(await fetchAiStatus({ getToken, fetchImpl: failingHttp })).toBeNull();

    const forbiddenHttp = mockFetch(async () => jsonResponse({ available: false }, 403));
    expect(await fetchAiStatus({ getToken, fetchImpl: forbiddenHttp })).toBe(false);

    const failingNetwork = mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await fetchAiStatus({ getToken, fetchImpl: failingNetwork })).toBeNull();
  });

  it("rethrows AbortError when aborted while reading body", async () => {
    const abortErr = Object.assign(new Error("Aborted"), { name: "AbortError" });
    const fetchImpl = mockFetch(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw abortErr;
      },
    }) as unknown as Response);
    await expect(aiPost("/api/ai/quickadd", { text: "hi" }, { getToken, fetchImpl })).rejects.toBe(
      abortErr,
    );
  });
});

describe("aiErrorMessage", () => {
  it("maps each code to friendly text", () => {
    expect(aiErrorMessage(new AiClientError("too_large"))).toBe(
      "That's too much text or too many pages for one import.",
    );
    expect(aiErrorMessage(new AiClientError("ai_unavailable"))).toBe(
      "AI is unavailable right now. You can still add things manually.",
    );
    expect(aiErrorMessage(new AiClientError("network"))).toBe(
      "AI is unavailable right now. You can still add things manually.",
    );
    expect(aiErrorMessage(new AiClientError("forbidden"))).toBe(
      "AI assist isn't enabled for your account.",
    );
    expect(aiErrorMessage(new AiClientError("unauthorized"))).toBe(
      "Sign in again to use AI assist.",
    );
    expect(aiErrorMessage(new AiClientError("not_signed_in"))).toBe(
      "Sign in again to use AI assist.",
    );
    expect(aiErrorMessage(new AiClientError("invalid_input"))).toBe(
      "Something went wrong with that request.",
    );
  });

  it("falls back to a generic message for unknown errors including prototype keys", () => {
    expect(aiErrorMessage(new Error("boom"))).toBe("Something went wrong. Please try again.");
    expect(aiErrorMessage("nope")).toBe("Something went wrong. Please try again.");
    expect(aiErrorMessage({ code: "toString" })).toBe("Something went wrong. Please try again.");
  });
});

describe("a failed token refresh", () => {
  const getToken = async (): Promise<string | null> => {
    throw new Error("refresh failed");
  };

  it("is unknown for the status check and a network error for a request", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    expect(await fetchAiStatus({ getToken, fetchImpl })).toBeNull();
    await expect(aiPost("/api/ai/quickadd", {}, { getToken, fetchImpl })).rejects.toMatchObject({
      code: "network",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
