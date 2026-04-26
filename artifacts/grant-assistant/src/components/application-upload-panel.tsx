import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  UploadIcon,
  Loader2Icon,
  CheckCircleIcon,
  AlertTriangleIcon,
  XCircleIcon,
  ClipboardIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "lucide-react";
import {
  parseApplicationFile,
  parseApplicationPastedText,
  type ParsedApplicationData,
  type ParseStatus,
} from "@/lib/parseApplication";

interface ApplicationUploadPanelProps {
  onAutoFill: (data: ParsedApplicationData) => void;
  disabled?: boolean;
}

export function ApplicationUploadPanel({ onAutoFill, disabled }: ApplicationUploadPanelProps) {
  const [status, setStatus] = useState<ParseStatus>("idle");
  const [message, setMessage] = useState("");
  const [fieldsFound, setFieldsFound] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isReading = status === "reading";

  function applyResult(data: ParsedApplicationData, resultStatus: ParseStatus, resultMessage: string, count: number) {
    setFieldsFound(count);
    setStatus(resultStatus);
    setMessage(resultMessage);
    if (count > 0) onAutoFill(data);
  }

  async function handleFile(file: File) {
    setStatus("reading");
    setMessage("Reading file…");
    setFieldsFound(0);
    try {
      const result = await parseApplicationFile(file);
      applyResult(result.data, result.status, result.message, result.fieldsFound);
    } catch (err: any) {
      setStatus("error");
      setMessage(err?.message ?? "Could not read the file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handlePaste() {
    setStatus("reading");
    setMessage("Parsing text…");
    setFieldsFound(0);
    const result = parseApplicationPastedText(pasteText);
    applyResult(result.data, result.status, result.message, result.fieldsFound);
    if (result.status !== "error") {
      setPasteOpen(false);
      setPasteText("");
    }
  }

  const statusColors = {
    success: "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-300",
    partial:  "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-800 dark:text-amber-300",
    error:    "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/20 dark:border-red-800 dark:text-red-300",
  } as const;

  const StatusIcon = status === "success" ? CheckCircleIcon
    : status === "partial" ? AlertTriangleIcon
    : XCircleIcon;

  return (
    <div className="p-4 rounded-lg border border-dashed border-muted-foreground/30 bg-muted/10 space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <UploadIcon className="h-4 w-4 shrink-0 text-primary" />
          <span>Have an existing application? Import it to auto-fill the form.</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* TXT file upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || isReading}
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0"
          >
            {isReading ? (
              <><Loader2Icon className="h-4 w-4 mr-2 animate-spin" />Reading…</>
            ) : (
              <><UploadIcon className="h-4 w-4 mr-2" />Upload .txt</>
            )}
          </Button>

          {/* Paste text toggle */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || isReading}
            onClick={() => setPasteOpen((o) => !o)}
            className="shrink-0 text-muted-foreground"
          >
            <ClipboardIcon className="h-4 w-4 mr-2" />
            Paste text
            {pasteOpen
              ? <ChevronUpIcon className="h-3 w-3 ml-1" />
              : <ChevronDownIcon className="h-3 w-3 ml-1" />}
          </Button>
        </div>
      </div>

      {/* Paste textarea */}
      {pasteOpen && (
        <div className="space-y-2">
          <Textarea
            placeholder="Paste your application text here…"
            className="resize-y text-sm min-h-[120px]"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            disabled={disabled || isReading}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={disabled || isReading || pasteText.trim().length < 20}
              onClick={handlePaste}
            >
              <ClipboardIcon className="h-4 w-4 mr-2" />
              Parse &amp; Fill Fields
            </Button>
          </div>
        </div>
      )}

      {/* Status feedback */}
      {status !== "idle" && status !== "reading" && (
        <div className={`flex items-start gap-2 text-sm rounded-md px-3 py-2 border ${statusColors[status as keyof typeof statusColors]}`}>
          <StatusIcon className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">
              {message}
              {fieldsFound > 0 && (
                <span className="ml-2 text-xs font-normal opacity-75">
                  ({fieldsFound} field{fieldsFound !== 1 ? "s" : ""} detected)
                </span>
              )}
            </p>
            {(status === "success" || status === "partial") && (
              <p className="text-xs mt-0.5 opacity-80">
                Review the auto-filled fields before continuing.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
