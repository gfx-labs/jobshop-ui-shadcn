import { describe, expect, it, vi } from "vitest";
import { ApiError, canWrite, createDeskClient, isProjectLimited } from "./client";

function mockResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createDeskClient", () => {
  it("resolves API paths under a subpath baseURL and sends CSRF header on POST only", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockResponse({ user: "alice", role: "operator" }))
      .mockResolvedValueOnce(mockResponse({ session: "s1", message: { id: "m1" } }));

    const client = createDeskClient({
      baseURL: "https://desk.example.com/prefix/jobshop/",
      fetch: fetchMock,
    });

    const who = await client.whoami();
    expect(who).toEqual({ user: "alice", role: "operator" });

    const [getUrl, getInit] = fetchMock.mock.calls[0];
    expect(getUrl).toBe("https://desk.example.com/prefix/jobshop/api/whoami");
    expect(getInit?.method).toBe("GET");
    const getHeaders = getInit?.headers as Record<string, string> | undefined;
    expect(getHeaders?.["X-Jobshop-Desk"]).toBeUndefined();

    await client.sendChat({ session: "s1", text: "hello" });
    const [postUrl, postInit] = fetchMock.mock.calls[1];
    expect(postUrl).toBe("https://desk.example.com/prefix/jobshop/api/chat/send");
    expect(postInit?.method).toBe("POST");
    const postHeaders = postInit?.headers as Record<string, string> | undefined;
    expect(postHeaders?.["X-Jobshop-Desk"]).toBe("1");
    expect(postInit?.credentials).toBe("same-origin");
  });

  it("rejects non-HTTP baseURLs and path traversal outside baseURL", async () => {
    expect(() => createDeskClient({ baseURL: "javascript:alert(1)" })).toThrow(TypeError);

    const client = createDeskClient({
      baseURL: "https://desk.example.com/sub/",
      fetch: vi.fn<typeof fetch>(),
    });
    await expect(client.traceView("../../escape")).rejects.toThrow(TypeError);
  });

  it("throws ApiError with status and code on HTTP errors", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(mockResponse({ error: "forbidden", code: "permission_denied" }, 403));

    const client = createDeskClient({
      baseURL: "http://127.0.0.1:7480/",
      fetch: fetchMock,
    });

    await expect(client.overview()).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      code: "permission_denied",
      message: "forbidden",
    } satisfies Partial<ApiError>);
  });
});

describe("access helpers", () => {
  it("treats local unauthenticated sessions and non-viewer roles as writable", () => {
    expect(canWrite(null)).toBe(true);
    expect(canWrite({})).toBe(true);
    expect(canWrite({ user: "alice", role: "operator" })).toBe(true);
    expect(canWrite({ user: "alice", role: "admin" })).toBe(true);
    expect(canWrite({ user: "bob", role: "viewer" })).toBe(false);
  });

  it("detects project-limited users", () => {
    expect(isProjectLimited(null)).toBe(false);
    expect(isProjectLimited({ user: "alice", role: "operator" })).toBe(false);
    expect(isProjectLimited({ user: "alice", role: "operator", projects: ["retail"] })).toBe(true);
  });
});
