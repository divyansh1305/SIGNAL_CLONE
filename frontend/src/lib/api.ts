// Thin wrapper around fetch for the REST API.
import type {
  GifResult,
  Story,
  StoryGroup,
  JoinPreview,
  Attachment,
  Contact,
  Conversation,
  MediaItem,
  Me,
  Message,
  MessageInfo,
  User,
} from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
export const WS_URL = API_URL.replace(/^http/, "ws") + "/ws";

const TOKEN_KEY = "signal-clone-token";

export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";

  const res = await fetch(API_URL + path, { ...init, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = typeof data.detail === "string" ? data.detail : detail;
    } catch {}
    throw new ApiError(res.status, detail || "Something went wrong");
  }
  return res.json();
}

const json = (body: unknown) => JSON.stringify(body);

export const fileUrl = (url: string) => (url.startsWith("http") ? url : API_URL + url);

export const api = {
  // auth & profile
  requestCode: (phone: string) =>
    request<{ phone: string; registered: boolean; dev_code: string }>("/api/auth/request-code", {
      method: "POST",
      body: json({ phone }),
    }),
  verify: (phone: string, code: string) =>
    request<{ token: string; user: Me; needs_profile: boolean }>("/api/auth/verify", {
      method: "POST",
      body: json({ phone, code, device_name: deviceName() }),
    }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  me: () => request<Me>("/api/me"),
  updateMe: (
    data: Partial<
      Pick<
        Me,
        | "display_name"
        | "about"
        | "username"
        | "avatar_color"
        | "avatar_url"
        | "default_disappearing_seconds"
        | "phone_sharing"
        | "discoverable_by_phone"
        | "keep_muted_archived"
      >
    >,
  ) => request<Me>("/api/me", { method: "PATCH", body: json(data) }),
  setPin: (pin: string, alphanumeric: boolean) =>
    request<Me>("/api/me/pin", { method: "PUT", body: json({ pin, alphanumeric }) }),
  deleteAccount: (phone: string) => request("/api/me/delete", { method: "POST", body: json({ phone }) }),

  // contacts & blocking
  contacts: () => request<Contact[]>("/api/contacts"),
  addContact: (data: { phone?: string; username?: string; user_id?: number; nickname?: string }) =>
    request<Contact>("/api/contacts", { method: "POST", body: json(data) }),
  searchUsers: (q: string) => request<User[]>(`/api/users/search?q=${encodeURIComponent(q)}`),
  blocks: () => request<User[]>("/api/blocks"),
  block: (userId: number) => request(`/api/blocks/${userId}`, { method: "PUT" }),
  unblock: (userId: number) => request(`/api/blocks/${userId}`, { method: "DELETE" }),

  // conversations
  conversations: () => request<Conversation[]>("/api/conversations"),
  conversation: (id: number) => request<Conversation>(`/api/conversations/${id}`),
  openDirect: (user_id: number) =>
    request<Conversation>("/api/conversations/direct", { method: "POST", body: json({ user_id }) }),
  createGroup: (data: {
    name: string;
    member_ids: number[];
    avatar_url?: string | null;
    disappearing_seconds?: number;
  }) => request<Conversation>("/api/conversations/group", { method: "POST", body: json(data) }),
  updateConversation: (id: number, data: Record<string, unknown>) =>
    request<Conversation>(`/api/conversations/${id}`, { method: "PATCH", body: json(data) }),
  deleteChat: (id: number) => request(`/api/conversations/${id}`, { method: "DELETE" }),
  endGroup: (id: number) => request<Conversation>(`/api/conversations/${id}/end`, { method: "POST" }),
  addMembers: (id: number, user_ids: number[]) =>
    request<Conversation>(`/api/conversations/${id}/members`, { method: "POST", body: json({ user_ids }) }),
  removeMember: (id: number, userId: number) =>
    request(`/api/conversations/${id}/members/${userId}`, { method: "DELETE" }),
  setRole: (id: number, userId: number, role: "admin" | "member") =>
    request<Conversation>(`/api/conversations/${id}/members/${userId}`, { method: "PATCH", body: json({ role }) }),
  searchChat: (id: number, q: string) =>
    request<Message[]>(`/api/conversations/${id}/search?q=${encodeURIComponent(q)}`),
  media: (id: number) => request<MediaItem[]>(`/api/conversations/${id}/media`),

  // messages
  messages: (convId: number, before?: number) =>
    request<Message[]>(`/api/conversations/${convId}/messages${before ? `?before=${before}` : ""}`),
  send: (
    convId: number,
    data: {
      body: string;
      reply_to_id?: number | null;
      attachment_ids?: number[];
      client_id: string;
      link_preview?: Message["link_preview"];
      sticker?: string;
      shared_user_id?: number;
      view_once?: boolean;
      gif?: { url: string; width: number; height: number };
      story_reply_id?: number;
    },
  ) => request<Message>(`/api/conversations/${convId}/messages`, { method: "POST", body: json(data) }),
  setGroupLink: (convId: number, data: { enabled?: boolean; requires_approval?: boolean }) =>
    request<Conversation>(`/api/conversations/${convId}/link`, { method: "PUT", body: json(data) }),
  resetGroupLink: (convId: number) =>
    request<Conversation>(`/api/conversations/${convId}/link/reset`, { method: "POST" }),
  joinPreview: (token: string) => request<JoinPreview>(`/api/join/${encodeURIComponent(token)}`),
  joinGroup: (token: string) =>
    request<{ status: "joined" | "requested" | "member"; conversation_id: number }>(
      `/api/join/${encodeURIComponent(token)}`,
      { method: "POST" },
    ),
  cancelJoin: (token: string) => request(`/api/join/${encodeURIComponent(token)}`, { method: "DELETE" }),
  decideRequest: (convId: number, userId: number, decision: "approve" | "deny") =>
    request<Conversation>(`/api/conversations/${convId}/requests/${userId}/${decision}`, { method: "POST" }),
  stories: () => request<StoryGroup[]>("/api/stories"),
  postStory: (data: { kind: "text" | "image"; text: string; background: string; attachment_id?: number }) =>
    request<Story>("/api/stories", { method: "POST", body: json(data) }),
  deleteStory: (id: number) => request(`/api/stories/${id}`, { method: "DELETE" }),
  viewStory: (id: number) => request(`/api/stories/${id}/view`, { method: "POST" }),
  storyViews: (id: number) => request<{ user: User; viewed_at: string }[]>(`/api/stories/${id}/views`),
  devices: () =>
    request<{ id: number; device_name: string; created_at: string; last_active_at: string; current: boolean }[]>(
      "/api/devices",
    ),
  unlinkDevice: (id: number) => request(`/api/devices/${id}`, { method: "DELETE" }),
  linkStart: () =>
    request<{ code: string; secret: string; expires_at: string }>("/api/devices/link/start", {
      method: "POST",
      body: json({ device_name: deviceName() }),
    }),
  linkPoll: (secret: string) =>
    request<{ status: "pending" | "approved" | "expired"; token?: string; user?: Me }>(`/api/devices/link/${secret}`),
  devicePreview: (code: string) =>
    request<{ device_name: string }>(`/api/devices/link/preview/${encodeURIComponent(code)}`),
  linkApprove: (code: string) =>
    request<{ ok: boolean; device_name: string }>("/api/devices/link/approve", {
      method: "POST",
      body: json({ code }),
    }),
  gifs: (q: string) =>
    request<GifResult[]>(q.trim() ? `/api/gifs/search?q=${encodeURIComponent(q.trim())}` : "/api/gifs/trending"),
  createPoll: (
    convId: number,
    data: { question: string; options: string[]; allow_multiple: boolean; client_id: string },
  ) => request<Message>(`/api/conversations/${convId}/polls`, { method: "POST", body: json(data) }),
  vote: (pollId: number, optionIds: number[]) =>
    request<Message>(`/api/polls/${pollId}/vote`, { method: "PUT", body: json({ option_ids: optionIds }) }),
  endPoll: (pollId: number) => request<Message>(`/api/polls/${pollId}/end`, { method: "POST" }),
  openViewOnce: (msgId: number) =>
    request<{ attachments: Attachment[] }>(`/api/messages/${msgId}/view-once`, { method: "POST" }),
  linkPreview: (url: string) =>
    request<NonNullable<Message["link_preview"]>>(`/api/link-preview?url=${encodeURIComponent(url)}`),
  edit: (id: number, body: string) =>
    request<Message>(`/api/messages/${id}`, { method: "PATCH", body: json({ body }) }),
  remove: (id: number, scope: "me" | "everyone") => request(`/api/messages/${id}?scope=${scope}`, { method: "DELETE" }),
  react: (id: number, emoji: string) =>
    request(`/api/messages/${id}/reaction`, { method: "PUT", body: json({ emoji }) }),
  unreact: (id: number) => request(`/api/messages/${id}/reaction`, { method: "DELETE" }),
  pin: (id: number) => request(`/api/messages/${id}/pin`, { method: "PUT" }),
  unpin: (id: number) => request(`/api/messages/${id}/pin`, { method: "DELETE" }),
  forward: (id: number, conversation_ids: number[], note: string) =>
    request(`/api/messages/${id}/forward`, { method: "POST", body: json({ conversation_ids, note }) }),
  info: (id: number) => request<MessageInfo>(`/api/messages/${id}/info`),
  markRead: (convId: number, up_to_message_id: number) =>
    request(`/api/conversations/${convId}/read`, { method: "POST", body: json({ up_to_message_id }) }),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<Attachment>("/api/attachments", { method: "POST", body: fd });
  },
};

/** A readable name for this browser, e.g. "Chrome on macOS", shown in Linked devices. */
export function deviceName(): string {
  if (typeof navigator === "undefined") return "Web browser";
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "web";
  return `${browser} on ${os}`;
}
