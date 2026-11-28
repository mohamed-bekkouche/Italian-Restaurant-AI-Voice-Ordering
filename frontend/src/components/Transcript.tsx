"use client";

type Role = "user" | "assistant" | "system";
type Message = {
  role: Role;
  text: string;
  time: string;
  translation?: string;
  target?: string;
};

const LABELS: Record<Role, string> = {
  user: "You",
  assistant: "Bella Napoli",
  system: "System",
};

export function Transcript({
  messages,
  language,
}: {
  messages: Message[];
  language: string;
}) {
  if (messages.length === 0) {
    return (
      <div className="card h-80 overflow-y-auto space-y-3 pr-2">
        <p className="text-sm text-amber-500 text-center mt-10">
          Conversation will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="card h-80 overflow-y-auto space-y-3 pr-2">
      {messages.map((m, i) => {
        const isUser = m.role === "user";
        const isAssistant = m.role === "assistant";
        const isSystem = m.role === "system";
        const label = LABELS[m.role];
        const bubble =
          isUser
            ? "bg-amber-900 text-white rounded-tr-none"
            : isAssistant
            ? "bg-white text-amber-900 border border-amber-200 rounded-tl-none"
            : "bg-amber-100 text-amber-700 text-xs";
        return (
          <div
            key={i}
            className={`flex ${
              isUser ? "justify-end" : "justify-start"
            } gap-2 max-w-[85%]`}
          >
            <div
              className={`px-3 py-2 rounded-xl text-sm ${bubble}`}
            >
              <div className={isUser || isAssistant ? "font-medium" : "text-[10px] uppercase opacity-70"}>
                {label}
              </div>
              <div className="whitespace-pre-wrap" dir="auto">
                {m.text}
              </div>
              {m.translation && m.target && (isAssistant || isUser) && (
                <div className="mt-1 text-[11px] text-amber-500 italic border-t border-amber-100 pt-1" dir="auto">
                  {`Translation (${m.target}): ${m.translation}`}
                </div>
              )}
              <div className="text-[10px] opacity-60 mt-1">{m.time}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
