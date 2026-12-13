// Chats › Export chat history: download every chat and message as one JSON file.
import { api } from "./api";

export async function exportChatHistory() {
  const conversations = await api.conversations();
  const out = [];
  for (const c of conversations) {
    const messages = [];
    let before: number | undefined;
    for (let i = 0; i < 40; i++) {
      const page = await api.messages(c.id, before);
      messages.unshift(...page);
      if (page.length < 50) break;
      before = page[0].id;
    }
    out.push({
      chat: { id: c.id, type: c.type, name: c.name, members: c.members.map((m) => m.display_name) },
      messages: messages
        .filter((m) => !m.expires_at) // disappearing messages are not exported
        .map((m) => ({
          id: m.id,
          kind: m.kind,
          from: m.sender?.display_name ?? null,
          body: m.body,
          sent_at: m.created_at,
          attachments: m.attachments.map((a) => a.file_name),
        })),
    });
  }
  const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), chats: out }, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "signal-clone-chat-history.json";
  a.click();
}
