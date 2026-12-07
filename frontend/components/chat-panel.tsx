"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, X } from "lucide-react";
import type { ChatMessage } from "@/lib/spark-call";

interface ChatPanelProps {
  messages: ChatMessage[];
  /** On small screens the chat covers the call until it is closed. */
  open: boolean;
  onClose: () => void;
  onSend: (text: string) => void;
}

export function ChatPanel({ messages, open, onClose, onSend }: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, open]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  return (
    <aside
      aria-label="Chat"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      style={{ "--focus": "var(--color-glow)" } as React.CSSProperties}
      className={`${open ? "flex" : "hidden"} fixed inset-0 z-10 flex-col gap-6 bg-night px-5 pt-5 pb-7 text-paper lg:static lg:flex lg:w-[360px] lg:flex-none lg:px-7 lg:pt-7 lg:pb-8`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 className="font-display text-2xl font-bold">Chat</h2>
          <p className="text-[15px] text-mist">Disappears when the call ends.</p>
        </div>
        <button
          type="button"
          aria-label="Back to the call"
          onClick={onClose}
          className="grid size-[46px] flex-none place-items-center rounded-full bg-coal lg:hidden"
        >
          <X className="size-[22px]" />
        </button>
      </div>

      <div ref={list} role="log" aria-label="Messages" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mt-auto flex flex-col items-start gap-2.5">
          {messages.map((message) => (
            <p
              key={message.id}
              className={`max-w-[82%] rounded-[22px] px-[18px] py-3 text-[17px] leading-[1.4] wrap-anywhere ${
                message.mine ? "self-end bg-ember text-ink" : "bg-coal"
              }`}
            >
              <span className="sr-only">{message.mine ? "You: " : "Stranger: "}</span>
              {message.text}
            </p>
          ))}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend(draft);
          setDraft("");
        }}
        className="flex gap-2.5"
      >
        <input
          ref={input}
          type="text"
          aria-label="Message"
          value={draft}
          maxLength={1000}
          autoComplete="off"
          placeholder="Type a message"
          onChange={(event) => setDraft(event.target.value)}
          className="h-[54px] min-w-0 flex-1 rounded-full border-2 border-line bg-transparent px-5 text-[17px] placeholder:text-[#a9aec4]"
        />
        <button
          type="submit"
          aria-label="Send message"
          className="grid size-[54px] flex-none place-items-center rounded-full bg-ember text-ink hover:bg-glow"
        >
          <ArrowUp className="size-6" strokeWidth={2.4} />
        </button>
      </form>
    </aside>
  );
}
