import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "wouter";
import { 
  useAskGrantQuestion, 
  useGetSuggestedQuestions, 
  getGetSuggestedQuestionsQueryKey 
} from "@workspace/api-client-react";
import type { SourceChunk } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { 
  Accordion, 
  AccordionItem, 
  AccordionTrigger, 
  AccordionContent 
} from "@/components/ui/accordion";
import { SendIcon, BookOpenIcon, SparklesIcon, FileTextIcon, MicIcon, MicOffIcon, SquareIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceChunk[];
  pending?: boolean;
};

const FALLBACK_QUESTIONS = [
  "What types of organizations are eligible to apply?",
  "How do I find grants that match my project?",
  "What documents do I need to submit with my application?",
  "How long does the grant review process typically take?",
  "Can I apply for multiple grants at the same time?",
  "What is a DUNS number and how do I get one?",
  "What costs are typically unallowable on a federal grant?",
  "How do I write a strong statement of need?",
];

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();

  const { data: suggestedQuestions = [] } = useGetSuggestedQuestions({
    query: { queryKey: getGetSuggestedQuestionsQueryKey() }
  });

  const askMutation = useAskGrantQuestion();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (question: string) => {
    if (!question.trim()) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: question.trim(),
    };

    const pendingMessage: Message = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      pending: true,
    };

    setMessages(prev => [...prev, userMessage, pendingMessage]);
    setInput("");

    askMutation.mutate(
      { data: { question: question.trim() } },
      {
        onSuccess: (resp) => {
          setMessages(prev => 
            prev.map(msg => 
              msg.id === pendingMessage.id
                ? { ...msg, content: resp.answer, pending: false, sources: resp.sources }
                : msg
            )
          );
        },
        onError: (err: any) => {
          setMessages(prev => prev.filter(msg => msg.id !== pendingMessage.id));
          toast({
            title: "Error",
            description: err?.message || "Failed to get an answer. Please try again.",
            variant: "destructive",
          });
        }
      }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(input);
    }
  };

  const toggleVoice = () => {
    const SpeechRecognitionImpl =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionImpl) {
      toast({
        title: "Voice not supported",
        description: "Please use Chrome or Edge for voice input.",
        variant: "destructive",
      });
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition: any = new SpeechRecognitionImpl();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? prev + " " + transcript : transcript));
      setIsListening(false);
      textareaRef.current?.focus();
    };

    recognition.onerror = () => {
      setIsListening(false);
      toast({ title: "Voice error", description: "Could not capture audio. Try again.", variant: "destructive" });
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-56px)] max-w-3xl mx-auto bg-background shadow-xl">
      {/* Main Chat Area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-6 scroll-smooth"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center pt-6 pb-4 px-2 animate-in fade-in zoom-in duration-500">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary shadow-sm shrink-0">
                <SparklesIcon className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold">How can I help you secure funding?</h2>
            </div>
            <p className="text-muted-foreground mb-6 max-w-md text-sm text-center">
              I'm an expert on grant applications, eligibility, and paperwork. Ask me anything, and I'll cite my sources.
            </p>
            
            <div className="w-full max-w-2xl space-y-3">
              <p className="text-sm font-medium text-muted-foreground ml-1">Suggested questions</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(suggestedQuestions.length > 0 ? suggestedQuestions : FALLBACK_QUESTIONS).map((q, i) => (
                  <button
                    key={i}
                    onClick={() => handleSubmit(q)}
                    className="text-left p-3 rounded-xl border bg-card hover:bg-accent hover:border-accent-foreground/20 transition-all text-sm shadow-sm hover:shadow-md hover:-translate-y-0.5"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6 pb-4">
            {messages.map((msg) => (
              <div 
                key={msg.id} 
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"} animate-in slide-in-from-bottom-2 fade-in duration-300`}
              >
                <div className={`max-w-[90%] md:max-w-[80%] rounded-2xl px-5 py-4 ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white shadow-md rounded-br-sm"
                    : "bg-muted/70 text-foreground shadow-sm rounded-bl-sm border border-border/50"
                }`}>
                  {msg.pending ? (
                    <div className="flex items-center gap-2 h-6">
                      <div className="w-2 h-2 rounded-full bg-current animate-bounce [animation-delay:-0.3s]" />
                      <div className="w-2 h-2 rounded-full bg-current animate-bounce [animation-delay:-0.15s]" />
                      <div className="w-2 h-2 rounded-full bg-current animate-bounce" />
                    </div>
                  ) : msg.role === "user" ? (
                    <p className="text-sm leading-relaxed break-words">{msg.content}</p>
                  ) : (
                    <div className="prose prose-sm max-w-none break-words leading-relaxed
                      prose-p:my-1 prose-p:leading-relaxed
                      prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1
                      prose-ul:my-1 prose-ul:pl-4
                      prose-ol:my-1 prose-ol:pl-4
                      prose-li:my-0.5
                      prose-strong:font-semibold
                      prose-hr:my-3 prose-hr:border-border
                      prose-code:text-xs prose-code:bg-background prose-code:px-1 prose-code:rounded
                    ">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>

                {/* Sources section */}
                {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                  <div className="w-full max-w-[90%] md:max-w-[80%] mt-2 pl-2">
                    <Accordion type="single" collapsible className="w-full">
                      <AccordionItem value="sources" className="border-none">
                        <AccordionTrigger className="text-xs text-muted-foreground py-1 hover:no-underline hover:text-foreground transition-colors justify-start gap-2">
                          <FileTextIcon className="w-3 h-3" />
                          <span>Sources ({msg.sources.length})</span>
                        </AccordionTrigger>
                        <AccordionContent className="pt-2 pb-4 space-y-3">
                          {msg.sources.map((source, i) => (
                            <div key={i} className="text-xs bg-muted/50 p-3 rounded-lg border border-border/50">
                              <p className="font-medium mb-1 text-foreground flex items-center justify-between">
                                <span className="truncate pr-2">{source.documentTitle}</span>
                                <span className="text-[10px] bg-background px-1.5 py-0.5 rounded text-muted-foreground whitespace-nowrap">
                                  Match: {Math.round(source.score * 100)}%
                                </span>
                              </p>
                              <p className="text-muted-foreground line-clamp-3 leading-relaxed">
                                "{source.text}"
                              </p>
                            </div>
                          ))}
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="p-4 border-t bg-card shadow-[0_-10px_40px_rgba(0,0,0,0.05)] z-10 sticky bottom-0">
        {isListening && (
          <div className="max-w-3xl mx-auto mb-2 flex items-center gap-2 text-sm text-red-500 font-medium animate-pulse">
            <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
            Listening… speak your question
            <button
              type="button"
              onClick={toggleVoice}
              className="ml-auto text-xs underline text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        )}
        <form 
          onSubmit={(e) => { e.preventDefault(); handleSubmit(input); }}
          className="relative max-w-3xl mx-auto flex items-end gap-2"
        >
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isListening ? "Listening — speak your question…" : "Ask about eligibility, deadlines, requirements..."}
            className={`min-h-[56px] max-h-[200px] resize-none pr-24 py-4 rounded-2xl bg-background border-input shadow-sm focus-visible:ring-primary/50 text-base transition-all ${isListening ? "ring-2 ring-red-400 border-red-300" : ""}`}
            disabled={askMutation.isPending}
            rows={1}
          />
          <div className="absolute right-2 bottom-2 flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={toggleVoice}
              disabled={askMutation.isPending}
              title={isListening ? "Stop listening" : "Ask by voice"}
              className={`h-10 w-10 rounded-xl transition-all ${isListening ? "text-red-500 hover:text-red-600 hover:bg-red-50" : "text-muted-foreground hover:text-foreground"}`}
            >
              {isListening ? <SquareIcon className="w-4 h-4 fill-current" /> : <MicIcon className="w-4 h-4" />}
              <span className="sr-only">{isListening ? "Stop listening" : "Voice input"}</span>
            </Button>
            <Button 
              type="submit" 
              size="icon" 
              disabled={!input.trim() || askMutation.isPending}
              className="h-10 w-10 rounded-xl transition-transform active:scale-95"
            >
              <SendIcon className="w-4 h-4" />
              <span className="sr-only">Send message</span>
            </Button>
          </div>
        </form>
        <p className="text-center text-[10px] text-muted-foreground mt-3">
          Grant Assistant can make mistakes. Verify important details.
        </p>
      </div>
    </div>
  );
}
