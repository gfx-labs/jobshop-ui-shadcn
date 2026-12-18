import { Code } from "@connectrpc/connect";
import { describe, expect, it, vi } from "vitest";
import { ApiError, canWrite, createDeskClient, isProjectLimited } from "./client";

function connectJSONResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createDeskClient (ConnectRPC)", () => {
  it("routes ConnectRPC calls under a subpath baseURL and sends CSRF header", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        connectJSONResponse({
          user: "alice",
          role: "operator",
          chatPools: ["operator", "retail-chat"],
          apiVersion: "jobshop.desk.v1",
        }),
      )
      .mockResolvedValueOnce(connectJSONResponse({ session: "s1", messageId: "m1" }));

    const client = createDeskClient({
      baseURL: "https://desk.example.com/prefix/jobshop/",
      useBinaryFormat: false,
      fetch: fetchMock,
    });

    const who = await client.whoami();
    expect(who).toEqual({
      user: "alice",
      role: "operator",
      chat_pools: ["operator", "retail-chat"],
      api_version: "jobshop.desk.v1",
    });

    const [whoUrl, whoInit] = fetchMock.mock.calls[0];
    expect(String(whoUrl)).toBe(
      "https://desk.example.com/prefix/jobshop/jobshop.desk.v1.DeskService/GetWhoami",
    );
    expect(whoInit?.method).toBe("POST");
    expect(new Headers(whoInit?.headers).get("X-Jobshop-Desk")).toBe("1");

    const sent = await client.sendChat({ session: "s1", text: "hello", no_reply: true });
    expect(sent).toEqual({ session: "s1", message: { id: "m1" }, started: false });
    const [sendUrl, sendInit] = fetchMock.mock.calls[1];
    expect(String(sendUrl)).toBe(
      "https://desk.example.com/prefix/jobshop/jobshop.desk.v1.DeskService/SendChat",
    );
    expect(new Headers(sendInit?.headers).get("X-Jobshop-Desk")).toBe("1");
  });

  it("rejects non-HTTP baseURLs and path traversal outside baseURL", () => {
    expect(() => createDeskClient({ baseURL: "javascript:alert(1)" })).toThrow(TypeError);

    const client = createDeskClient({
      baseURL: "https://desk.example.com/sub/",
      fetch: vi.fn<typeof fetch>(),
    });
    expect(() => client.url("../../escape")).toThrow(TypeError);
  });

  it("maps ConnectRPC errors to ApiError", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        connectJSONResponse({ code: "permission_denied", message: "forbidden" }, 403),
      );

    const client = createDeskClient({
      baseURL: "http://127.0.0.1:7480/",
      useBinaryFormat: false,
      fetch: fetchMock,
    });

    await expect(client.overview()).rejects.toMatchObject({
      name: "ApiError",
      status: Code.PermissionDenied,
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
