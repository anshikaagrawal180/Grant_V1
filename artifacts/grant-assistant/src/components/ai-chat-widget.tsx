import { useState, useRef, useEffect } from "react";
import { useAdviseApplication } from "@workspace/api-client-react";
import { sessionHeaders } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

// ─── Types ────────────────────────────────────────────────────────────────────

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

type SpeechRecognition = any;
type SpeechRecognitionEvent = any;

interface Source {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  score: number;
}

interface Message {
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
}

interface AiChatWidgetProps {
  applicationId: string;
  section: string;
  onSectionChange: (section: string) => void;
  formData?: Record<string, unknown>;
  grantSynopsis?: string;
  grantTitle?: string;
  disabled?: boolean;
}

// ─── Section-aware suggested questions ────────────────────────────────────────

const SECTION_SUGGESTIONS: Record<string, string[]> = {
  "1. ABOUT YOUR ORGANIZATION": [
    "What should I include in the organization description?",
    "Do I need to mention my 501(c)(3) status here?",
    "Can I apply without 501(c)(3) status?",
  ],
  "2. PROJECT OVERVIEW": [
    "How long should the project overview be?",
    "What is the difference between goals and objectives?",
    "What makes a strong project overview?",
  ],
  "3. STATEMENT OF NEED": [
    "What data should I cite in the statement of need?",
    "How do I describe who is affected?",
    "What is meant by existing services being insufficient?",
  ],
  "4. GOALS & OBJECTIVES": [
    "What are SMART objectives?",
    "How many objectives should I list per goal?",
    "Can I apply as a neighborhood association?",
  ],
  "5. METHODS & ACTIVITIES": [
    "What should the timeline look like?",
    "Do I need an evidence base for my approach?",
    "What is a logic model?",
  ],
  "6. EVALUATION PLAN": [
    "What is the difference between process and outcome measures?",
    "Who should conduct the evaluation?",
    "What data collection methods are typical?",
  ],
  "7. BUDGET OVERVIEW": [
    "Do I need to submit a full budget now?",
    "What costs are unallowable on a federal grant?",
    "What is a fiscal sponsor?",
  ],
};

const SECTIONS = [
  "1. ABOUT YOUR ORGANIZATION",
  "2. PROJECT OVERVIEW",
  "3. STATEMENT OF NEED",
  "4. GOALS & OBJECTIVES",
  "5. METHODS & ACTIVITIES",
  "6. EVALUATION PLAN",
  "7. BUDGET OVERVIEW",
];

// ─── Icons ────────────────────────────────────────────────────────────────────

function SendIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />
    </svg>
  );
}

function MicIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function StopIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  );
}

function ChevronDownIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function BookOpenIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

// ─── Source card component ────────────────────────────────────────────────────

function SourceCard({ source, index }: { source: Source; index: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border rounded-md overflow-hidden text-xs">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 bg-muted/50 hover:bg-muted transition-colors text-left"
      >
        <BookOpenIcon className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        <span className="flex-1 font-medium truncate text-foreground/80">
          [Source {index + 1}] {source.documentTitle}
        </span>
        <ChevronDownIcon
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="px-3 py-2 bg-background text-muted-foreground leading-relaxed">
          {source.text}
          {source.text.length >= 295 && "…"}
        </div>
      )}
    </div>
  );
}

// ─── Main widget ──────────────────────────────────────────────────────────────

export default function AiChatWidget({
  applicationId,
  section,
  onSectionChange,
  formData,
  grantSynopsis,
  grantTitle,
  disabled = false,
}: AiChatWidgetProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const adviseApp = useAdviseApplication({
    request: { headers: sessionHeaders() },
  });

  const suggestions =
    SECTION_SUGGESTIONS[section] ?? SECTION_SUGGESTIONS["1. ABOUT YOUR ORGANIZATION"];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, adviseApp.isPending]);

  const sendMessage = (text: string) => {
    if (!text.trim() || disabled) return;
    const userMsg: Message = { role: "user", text: text.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    adviseApp.mutate(
      {
        id: applicationId,
        data: {
          section,
          question: text.trim(),
          formData: formData ?? {},
          grantSynopsis: grantSynopsis ?? "",
          grantTitle: grantTitle ?? "",
        },
      },
      {
        onSuccess: (data) => {
          const assistantMsg: Message = {
            role: "assistant",
            text: data.advice ?? "",
            sources: (data.sources ?? []) as Source[],
          };
          setMessages((prev) => [...prev, assistantMsg]);
        },
        onError: () => {
          const errorMsg: Message = {
            role: "assistant",
            text: "I encountered an error. Please try again.",
          };
          setMessages((prev) => [...prev, errorMsg]);
        },
      }
    );
  };

  const toggleVoice = () => {
    const SpeechRecognitionImpl =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognitionImpl) {
      alert("Voice input is not supported in this browser. Please use Chrome or Edge.");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition: SpeechRecognition = new SpeechRecognitionImpl();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? prev + " " + transcript : transcript));
      setIsListening(false);
    };

    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Section selector */}
      <div className="p-3 border-b bg-background/50 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-muted-foreground shrink-0">Section:</span>
          <select
            value={section}
            onChange={(e) => onSectionChange(e.target.value)}
            className="flex-1 min-w-0 text-xs rounded-md border border-input bg-background px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
            disabled={disabled}
          >
            {SECTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {/* Disclaimer */}
        <p className="text-[10px] text-muted-foreground bg-muted/40 rounded px-2 py-1 leading-snug">
          Answers are grounded in official application materials. Always verify with program staff for final determinations.
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Empty state with suggested questions */}
        {messages.length === 0 && !adviseApp.isPending && (
          <div className="space-y-3">
            <div className="flex gap-2 items-center text-xs text-muted-foreground">
              <span className="font-medium">Suggested questions</span>
            </div>
            {suggestions.map((q, i) => (
              <button
                key={i}
                onClick={() => sendMessage(q)}
                disabled={disabled}
                className="w-full text-left text-xs px-3 py-2.5 rounded-lg border border-input bg-background hover:bg-accent hover:border-emerald-300 transition-colors leading-snug disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Chat messages */}
        {messages.map((msg, i) => (
          <div key={i} className="space-y-1.5">
            <div
              className={`rounded-xl px-3 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-primary/10 ml-6 text-foreground"
                  : "bg-background border mr-6 text-foreground"
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.text}</p>

              {/* Source badge count */}
              {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                <div className="mt-2 flex items-center gap-1">
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                    {msg.sources.length} source{msg.sources.length > 1 ? "s" : ""}
                  </Badge>
                </div>
              )}
            </div>

            {/* Source cards for assistant messages */}
            {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
              <div className="mr-6 space-y-1">
                {msg.sources.map((src, si) => (
                  <SourceCard key={si} source={src} index={si} />
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Loading indicator */}
        {adviseApp.isPending && (
          <div className="mr-6 bg-background border rounded-xl p-3 space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
            <Skeleton className="h-3.5 w-4/6" />
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="p-3 border-t bg-background">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex gap-2 items-center"
        >
          <div className="relative flex-1">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening ? "Listening…" : "Ask about this application…"
              }
              disabled={disabled || adviseApp.isPending}
              className={`pr-10 text-sm ${isListening ? "ring-2 ring-red-400" : ""}`}
            />
            <button
              type="button"
              onClick={toggleVoice}
              disabled={disabled || adviseApp.isPending}
              title={isListening ? "Stop recording" : "Ask by voice"}
              className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md transition-colors ${
                isListening
                  ? "text-red-500 hover:text-red-600"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isListening ? (
                <StopIcon className="w-3.5 h-3.5" />
              ) : (
                <MicIcon className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <Button
            type="submit"
            size="icon"
            className="shrink-0"
            disabled={disabled || adviseApp.isPending || !input.trim()}
          >
            <SendIcon className="w-4 h-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
