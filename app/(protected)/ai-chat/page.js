"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export default function AIChatTestPage() {
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Scroll to latest message
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Load conversation history
  const loadConversations = useCallback(async () => {
    try {
      setHistoryLoading(true);

      const response = await fetch("/api/ai/conversations", {
        method: "GET",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load conversations.");
      }

      setConversations(
        Array.isArray(data.conversations) ? data.conversations : []
      );
    } catch (err) {
      console.error("Load conversations error:", err);
      setError(err.message);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Create a new conversation
  async function createNewConversation() {
    if (loading) return;

    try {
      setError("");

      const response = await fetch("/api/ai/conversations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.conversationId) {
        throw new Error(data.message || "Unable to create conversation.");
      }

      setConversationId(data.conversationId);
      setMessages([]);
      setMessage("");
      setSidebarOpen(false);

      await loadConversations();

      textareaRef.current?.focus();
    } catch (err) {
      console.error("Create conversation error:", err);
      setError(err.message);
    }
  }

  // Open an existing conversation
  async function openConversation(id) {
    if (!id || loading) return;

    try {
      setError("");

      const response = await fetch(
        `/api/ai/conversations/${encodeURIComponent(id)}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.conversation) {
        throw new Error(data.message || "Unable to open conversation.");
      }

      const conversation = data.conversation;

      setConversationId(id);
      setMessages(
        Array.isArray(conversation.messages)
          ? conversation.messages.filter(
              (item) =>
                ["user", "assistant"].includes(item.role) &&
                typeof item.content === "string"
            )
          : []
      );

      setMessage("");
      setSidebarOpen(false);
    } catch (err) {
      console.error("Open conversation error:", err);
      setError(err.message);
    }
  }

  // Delete a conversation
  async function removeConversation(id) {
    if (!id || loading) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this conversation?"
    );

    if (!confirmed) return;

    try {
      setError("");

      const response = await fetch(
        `/api/ai/conversations/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to delete conversation.");
      }

      if (conversationId === id) {
        setConversationId(null);
        setMessages([]);
      }

      await loadConversations();
    } catch (err) {
      console.error("Delete conversation error:", err);
      setError(err.message);
    }
  }

  // Send message to AI
  async function sendMessage(e) {
    e.preventDefault();

    const trimmedMessage = message.trim();

    if (!trimmedMessage || loading) return;

    setLoading(true);
    setError("");

    const userMessage = {
      role: "user",
      content: trimmedMessage,
    };

    setMessages((previous) => [...previous, userMessage]);
    setMessage("");

    try {
      let activeConversationId = conversationId;

      // Create conversation automatically if none is selected
      if (!activeConversationId) {
        const createResponse = await fetch("/api/ai/conversations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
        });

        const createData = await createResponse.json();

        if (
          !createResponse.ok ||
          !createData.success ||
          !createData.conversationId
        ) {
          throw new Error(
            createData.message || "Unable to create conversation."
          );
        }

        activeConversationId = createData.conversationId;
        setConversationId(activeConversationId);
      }

      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: trimmedMessage,
          conversationId: activeConversationId,
        }),
      });

      const data = await response.json();

      console.log("AI chat response:", data);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "AI request failed.");
      }

      const aiResponse = data.message || data.answer;

      if (typeof aiResponse !== "string" || !aiResponse.trim()) {
        throw new Error("The AI returned an empty response.");
      }

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: aiResponse,
        },
      ]);

      if (data.conversationId) {
        setConversationId(data.conversationId);
      }

      await loadConversations();
    } catch (err) {
      console.error("Send AI message error:", err);

      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: `Unable to complete your request: ${err.message}`,
          isError: true,
        },
      ]);

      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Format dates
  function formatDate(date) {
    if (!date) return "";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "";

    return parsedDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  const suggestions = [
    ["👥", "Find the latest 5 leads in my CRM."],
    ["📅", "Show my follow-up summary."],
    ["🕘", "Show the activity history of a lead."],
    ["📈", "How can we improve lead conversion?"],
  ];
  const title =
    conversations.find((c) => c.id === conversationId)?.title ||
    "New conversation";
  const row =
    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[#37352f]/[0.06] disabled:opacity-50";

  return (
    <div className="flex h-dvh overflow-hidden bg-white text-[#37352f] antialiased">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-[#e9e9e7] bg-[#f7f6f3] text-[#5f5e5b] transition-transform md:static md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="space-y-0.5 p-2">
          <div className="flex items-center gap-2 px-2 py-2 text-sm font-semibold text-[#37352f]">
            <span className="flex h-5 w-5 items-center justify-center rounded bg-[#37352f] text-[11px] text-white">S</span>
            SalesCRM
          </div>
          <button type="button" onClick={createNewConversation} disabled={loading} className={row}>
            <span className="w-5 text-center">✎</span> New conversation
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          <p className="px-2 pb-1 text-xs font-medium text-[#91918e]">Recent</p>
          {historyLoading ? (
            <p className="px-2 py-1.5 text-sm text-[#91918e]">Loading…</p>
          ) : conversations.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-[#91918e]">No conversations yet</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center rounded-md hover:bg-[#37352f]/[0.06] ${
                  c.id === conversationId ? "bg-[#37352f]/[0.08] font-medium text-[#37352f]" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => openConversation(c.id)}
                  disabled={loading}
                  title={formatDate(c.updatedAt)}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm disabled:opacity-50"
                >
                  <span className="w-5 text-center">📄</span>
                  <span className="truncate">{c.title || "New conversation"}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${c.title || "conversation"}`}
                  onClick={() => removeConversation(c.id)}
                  disabled={loading}
                  className="mr-1 rounded px-1.5 text-[#91918e] hover:bg-[#37352f]/10 hover:text-red-600 focus:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </nav>

        <p className="p-4 text-xs text-[#91918e]">Your conversations are private to your account.</p>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-2 px-3 text-sm">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
            className="rounded px-2 py-1 hover:bg-[#f1f1ef] md:hidden"
          >
            ☰
          </button>
          <span className="shrink-0 text-[#91918e]">AI Assistant /</span>
          <span className="truncate">{title}</span>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-6">
          <div className="mx-auto max-w-[720px]">
            {messages.length === 0 && (
              <div className="pt-[10vh]">
                <div className="text-6xl" aria-hidden="true">✨</div>
                <h1 className="mt-4 text-4xl font-bold tracking-tight">Ask your CRM</h1>
                <p className="mt-2 text-[#787774]">
                  Leads, follow-ups, calls, counsellors and performance.
                </p>
                <div className="mt-8 border-t border-[#e9e9e7] pt-3">
                  {suggestions.map(([icon, text]) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => {
                        setMessage(text);
                        textareaRef.current?.focus();
                      }}
                      className={row}
                    >
                      <span className="w-6 text-center">{icon}</span>
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-5">
              {messages.map((item, index) =>
                item.role === "user" ? (
                  <div key={index} className="whitespace-pre-wrap break-words pt-5 text-xl font-semibold first:pt-0">
                    {item.content}
                  </div>
                ) : (
                  <div
                    key={index}
                    className={`whitespace-pre-wrap break-words text-[15px] leading-7 ${
                      item.isError ? "rounded-md bg-[#fdebec] px-4 py-3 text-[#93302c]" : ""
                    }`}
                  >
                    {item.content}
                  </div>
                )
              )}
              {loading && (
                <p role="status" className="animate-pulse text-sm text-[#91918e]">✨ Thinking…</p>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>
        </div>

        <div className="px-4 pb-3">
          <div className="mx-auto max-w-[720px]">
            {error && (
              <div role="alert" className="mb-2 flex justify-between gap-3 rounded-md bg-[#fdebec] px-3 py-2 text-sm text-[#93302c]">
                {error}
                <button type="button" onClick={() => setError("")} className="font-medium">Dismiss</button>
              </div>
            )}
            <form
              onSubmit={sendMessage}
              className="rounded-xl border border-[#e3e2e0] p-2 shadow-[0_4px_16px_rgba(15,15,15,0.06)] focus-within:border-[#2383e2]"
            >
              <textarea
                ref={textareaRef}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendMessage(e);
                  }
                }}
                aria-label="Message"
                placeholder="Ask anything about your CRM…"
                rows={2}
                maxLength={12000}
                disabled={loading}
                className="max-h-40 w-full resize-none bg-transparent px-2 py-1 text-[15px] outline-none placeholder:text-[#a5a29a]"
              />
              <div className="flex items-center justify-between pl-2">
                <span className="text-xs text-[#91918e]">Shift + Enter for a new line</span>
                <button
                  type="submit"
                  aria-label="Send"
                  disabled={loading || !message.trim()}
                  className="h-8 w-8 rounded-full bg-[#2383e2] text-white disabled:bg-[#e3e2e0]"
                >
                  ↑
                </button>
              </div>
            </form>
            <p className="mt-2 text-center text-xs text-[#91918e]">
              AI can make mistakes. Verify important CRM information.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}