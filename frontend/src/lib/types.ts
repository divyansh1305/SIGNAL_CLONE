// Shapes returned by the FastAPI backend (see backend/app/serializers.py).

export type User = {
  id: number;
  /** null when the person hides their number (Privacy > Phone number) */
  phone: string | null;
  deleted?: boolean;
  username: string | null;
  display_name: string;
  profile_name: string;
  about: string;
  avatar_color: string;
  avatar_url: string | null;
  nickname?: string | null;
  online: boolean;
  last_seen_at: string | null;
};

export type Me = User & {
  phone: string;
  default_disappearing_seconds: number;
  phone_sharing: "everyone" | "nobody";
  discoverable_by_phone: boolean;
  keep_muted_archived: boolean;
  has_pin: boolean;
};

export type Member = User & { role: "admin" | "member" };

export type MessageStatus = "sending" | "sent" | "delivered" | "read" | "failed";

export type Attachment = {
  id: number;
  file_name: string;
  mime_type: string;
  size: number;
  url: string;
};

export type Reaction = { emoji: string; user_id: number };

export type Message = {
  id: number;
  conversation_id: number;
  client_id: string | null;
  kind: "text" | "system";
  sender: User | null;
  body: string;
  deleted: boolean;
  forwarded: boolean;
  pinned_at: string | null;
  reply_to: {
    id: number;
    sender_id: number | null;
    sender_name: string;
    body: string;
    deleted: boolean;
    attachment: Attachment | null;
  } | null;
  attachments: Attachment[];
  reactions: Reaction[];
  created_at: string;
  edited_at: string | null;
  expires_at: string | null;
  status: MessageStatus | null;
  link_preview: { url: string; title: string | null; description: string | null; image: string | null } | null;
  /** "<pack>/<id>" of one of the app's own stickers */
  sticker: string | null;
  story_reply: {
    expired: boolean;
    author_id?: number;
    kind?: "text" | "image";
    text?: string;
    background?: string;
    attachment?: Attachment | null;
  } | null;
  /** GIF from GIPHY, shown as a looping video */
  gif: { url: string; width: number; height: number } | null;
  shared_contact: User | null;
  /** view-once media: opened = this viewer opened it (sender: everyone has) */
  view_once: { opened: boolean } | null;
  poll: Poll | null;
  /** client-only: local object URLs for attachments that are still uploading */
  localPreviews?: { name: string; type: string; url: string }[];
};

export type GifResult = { id: string; title: string; preview: string; url: string; width: number; height: number };

export type Poll = {
  id: number;
  question: string;
  allow_multiple: boolean;
  ended: boolean;
  total_voters: number;
  options: { id: number; text: string; votes: number; voter_ids: number[]; mine: boolean }[];
};

export type Permission = "all" | "admins";

export type Conversation = {
  id: number;
  type: "direct" | "group" | "note";
  name: string;
  description: string;
  avatar_color: string;
  avatar_url: string | null;
  other_user: User | null;
  members: Member[];
  my_role: "admin" | "member" | null;
  muted: boolean;
  muted_until: string | null;
  pinned: boolean;
  archived: boolean;
  marked_unread: boolean;
  blocked: boolean;
  ended: boolean;
  permissions: { add_members: Permission; edit_info: Permission; send_messages: Permission };
  pinned_message: Message | null;
  groups_in_common: { id: number; name: string; avatar_color: string; avatar_url: string | null }[];
  disappearing_seconds: number;
  unread_count: number;
  last_read_message_id: number;
  last_message: Message | null;
  last_activity_at: string;
  created_at: string;
  /** admins only: group link settings and pending join requests */
  group_link: { enabled: boolean; token: string | null; requires_approval: boolean; requests: User[] } | null;
};

export type Contact = { id: number; nickname: string | null; user: User };

export type MessageInfo = {
  message: Message;
  recipients: {
    user: User;
    status: "sent" | "delivered" | "read";
    delivered_at: string | null;
    read_at: string | null;
  }[];
};

export type MediaItem = Attachment & { message_id: number; created_at: string };

// Events pushed by the server over the WebSocket.
export type ServerEvent =
  | { type: "message:new" | "message:updated"; message: Message }
  | { type: "message:status"; conversation_id: number; message_id: number; status: MessageStatus }
  | { type: "message:expired"; conversation_id: number; message_id: number }
  | { type: "typing"; conversation_id: number; user_id: number; typing: boolean }
  | { type: "presence"; user_id: number; online: boolean; last_seen_at: string }
  | { type: "conversation:updated"; conversation: Conversation }
  | { type: "conversation:removed"; conversation_id: number }
  | { type: "conversation:read"; conversation_id: number; last_read_message_id: number }
  | { type: "account:deleted" }
  | { type: "stories:updated" }
  | { type: "pong" };

export type JoinPreview = {
  conversation_id: number;
  name: string;
  description: string;
  avatar_color: string;
  avatar_url: string | null;
  member_count: number;
  requires_approval: boolean;
  is_member: boolean;
  pending: boolean;
};

export type Story = {
  id: number;
  kind: "text" | "image";
  text: string;
  background: string;
  attachment: Attachment | null;
  created_at: string;
  expires_at: string;
  viewed: boolean;
  /** only on your own stories */
  view_count: number | null;
};

export type StoryGroup = { author: User; mine: boolean; unviewed: boolean; latest: string; stories: Story[] };
