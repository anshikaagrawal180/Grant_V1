import { useState } from "react";
import { useParams, Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiBase } from "@/lib/api-base";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  CheckCircle2Icon, XCircleIcon, AlertTriangleIcon, RotateCcwIcon,
  MessageSquarePlusIcon, ChevronLeftIcon, InfoIcon, CheckIcon
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const STATUS_STYLE: Record<string, { label: string; className: string }> = {
  submitted:                { label: "Submitted",              className: "bg-blue-100 text-blue-800 border-blue-200" },
  scored:                   { label: "Pre-Scored",             className: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  under_review:             { label: "Under Review",           className: "bg-amber-100 text-amber-800 border-amber-200" },
  revision_required:        { label: "Revision Required",      className: "bg-orange-100 text-orange-800 border-orange-200" },
  approved:                 { label: "Approved",               className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  approved_with_conditions: { label: "Approved w/ Conditions", className: "bg-teal-100 text-teal-800 border-teal-200" },
  rejected:                 { label: "Rejected",               className: "bg-red-100 text-red-800 border-red-200" },
};

const FIELD_LABELS: Record<string, string> = {
  orgName: "Organization Name",
  orgType: "Organization Type",
  mission: "Mission Statement",
  orgBackground: "Organizational Background",
  projectTitle: "Project Title",
  projectSummary: "Project Summary",
  targetPopulation: "Target Population",
  geographicFocus: "Geographic Focus",
  needStatement: "Statement of Need",
  goals: "Goals & Objectives",
  methods: "Methods & Activities",
  evaluationPlan: "Evaluation Plan",
  fundingNeeded: "Funding Amount Requested",
  budgetOverview: "Budget Narrative",
  hasIRS501c3: "IRS 501(c)(3) Status",
  hasBoardOfDirectors: "Active Board of Directors",
  hasFinancials: "Audited Financial Statements",
  hasEvalPlan: "Formal Evaluation Plan",
};

function FieldRow({
  label,
  value,
  onAskEdit,
}: {
  label: string;
  value: string | boolean | undefined;
  onAskEdit: (fieldLabel: string) => void;
}) {
  const display =
    typeof value === "boolean"
      ? value ? "Yes ✓" : "No"
      : value?.trim() || <span className="text-muted-foreground italic">Not provided</span>;

  return (
    <div className="group flex items-start gap-3 py-3 border-b last:border-0">
      <div className="flex-1 min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-0.5">{label}</div>
        <div className="text-sm leading-relaxed whitespace-pre-wrap">{display}</div>
      </div>
      <button
        onClick={() => onAskEdit(label)}
        title="Ask applicant to update this field"
        className="shrink-0 mt-1 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-md hover:bg-amber-50 hover:text-amber-700 text-muted-foreground"
      >
        <MessageSquarePlusIcon className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function ReviewerWorkspacePage() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? "";
  const qc = useQueryClient();
  const { toast } = useToast();

  const [decideDialogOpen, setDecideDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const [requestInfoOpen, setRequestInfoOpen] = useState(false);
  const [requestField, setRequestField] = useState("");
  const [requestMessage, setRequestMessage] = useState("");

  const { data: app, isLoading } = useQuery<any>({
    queryKey: ["reviewer-app", id],
    queryFn: async () => {
      const res = await fetch(`${apiBase()}/api/reviewer/applications/${id}`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!id,
  });

  const decideMut = useMutation({
    mutationFn: async ({ action, reason }: { action: string; reason?: string }) => {
      const res = await fetch(`${apiBase()}/api/reviewer/applications/${id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      if (!res.ok) throw new Error("Decision failed");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reviewer-app", id] });
      qc.invalidateQueries({ queryKey: ["reviewer-applications"] });
      setDecideDialogOpen(false);
      setReason("");
      toast({ title: "Decision sent", description: "The applicant has been notified." });
    },
    onError: () => toast({ title: "Error", description: "Failed to send decision.", variant: "destructive" }),
  });

  const requestInfoMut = useMutation({
    mutationFn: async ({ message, field }: { message: string; field?: string }) => {
      const res = await fetch(`${apiBase()}/api/reviewer/applications/${id}/request-info`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, field }),
      });
      if (!res.ok) throw new Error("Request failed");
      return res.json();
    },
    onSuccess: () => {
      setRequestInfoOpen(false);
      setRequestMessage("");
      setRequestField("");
      toast({ title: "Request sent", description: "The applicant has been notified." });
    },
    onError: () => toast({ title: "Error", description: "Failed to send request.", variant: "destructive" }),
  });

  const openDecide = (action: string) => {
    setPendingAction(action);
    setReason("");
    setDecideDialogOpen(true);
  };

  const openAskEdit = (fieldLabel: string) => {
    setRequestField(fieldLabel);
    setRequestMessage("");
    setRequestInfoOpen(true);
  };

  if (isLoading) {
    return (
      <div className="p-8 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!app) {
    return (
      <div className="p-16 text-center">
        <p className="text-muted-foreground mb-4">Application not found.</p>
        <Link href="/reviewer"><Button variant="outline">← Back to Dashboard</Button></Link>
      </div>
    );
  }

  const formData = (app.formData ?? {}) as Record<string, any>;
  const evaluation = app.aiFeedback as Record<string, any> | null;
  const statusInfo = STATUS_STYLE[app.applicationStatus] ?? { label: app.applicationStatus, className: "bg-gray-100 text-gray-800 border-gray-200" };
  const isDecided = ["approved", "approved_with_conditions", "rejected"].includes(app.applicationStatus);

  return (
    <div className="min-h-screen bg-emerald-50/20">
      {/* Header */}
      <div className="sticky top-14 z-10 bg-background border-b px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/reviewer">
            <Button variant="ghost" size="sm" className="shrink-0"><ChevronLeftIcon className="w-4 h-4 mr-1" />Dashboard</Button>
          </Link>
          <Separator orientation="vertical" className="h-5" />
          <div className="min-w-0">
            <div className="font-semibold truncate">{formData.orgName || "Unnamed Organization"}</div>
            <div className="text-xs text-muted-foreground truncate">{app.grantTitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="outline" className={`border ${statusInfo.className}`}>{statusInfo.label}</Badge>
          <span className="text-xs text-muted-foreground">Updated {formatDistanceToNow(new Date(app.updatedAt))} ago</span>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">
        {/* Left: application form data */}
        <div className="space-y-5">
          {/* Application data card */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Application Data</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-4">
              {Object.entries(FIELD_LABELS).map(([key, label]) => {
                const val = formData[key];
                if (val === undefined || val === null || val === "") return null;
                return <FieldRow key={key} label={label} value={val} onAskEdit={openAskEdit} />;
              })}
            </CardContent>
          </Card>

          {/* Request info button */}
          <Button
            variant="outline"
            className="w-full border-amber-300 text-amber-800 hover:bg-amber-50"
            onClick={() => { setRequestField(""); setRequestMessage(""); setRequestInfoOpen(true); }}
          >
            <MessageSquarePlusIcon className="w-4 h-4 mr-2" /> Request More Information from Applicant
          </Button>
        </div>

        {/* Right: evaluation + decision panel */}
        <div className="space-y-5">
          {/* Pre-score evaluation */}
          {evaluation && (
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <InfoIcon className="w-4 h-4 text-primary" /> Pre-Score Report
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5 pb-4 space-y-4 text-sm">
                {evaluation.status && (
                  <div>
                    <div className="text-xs uppercase font-semibold text-muted-foreground mb-1">Status</div>
                    <span className="font-semibold text-primary">{String(evaluation.status)}</span>
                  </div>
                )}

                {Array.isArray(evaluation.looksComplete) && evaluation.looksComplete.length > 0 && (
                  <div>
                    <div className="text-xs uppercase font-semibold text-emerald-700 mb-1">Complete</div>
                    <ul className="space-y-1">
                      {(evaluation.looksComplete as string[]).map((item, i) => (
                        <li key={i} className="flex gap-1.5 items-start text-xs">
                          <CheckIcon className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />{item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(evaluation.stillMissing) && evaluation.stillMissing.length > 0 && (
                  <div>
                    <div className="text-xs uppercase font-semibold text-red-700 mb-1">Missing</div>
                    <ul className="space-y-1">
                      {(evaluation.stillMissing as string[]).map((item, i) => (
                        <li key={i} className="flex gap-1.5 items-start text-xs text-red-700">
                          <XCircleIcon className="w-3.5 h-3.5 mt-0.5 shrink-0" />{item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(evaluation.eligibilityNotes) && evaluation.eligibilityNotes.length > 0 && (
                  <div>
                    <div className="text-xs uppercase font-semibold text-blue-700 mb-1">Eligibility</div>
                    <ul className="space-y-1">
                      {(evaluation.eligibilityNotes as string[]).map((item, i) => (
                        <li key={i} className="text-xs text-blue-800">{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {evaluation._internal && (
                  <div className="pt-2 border-t text-xs text-muted-foreground space-y-0.5">
                    <div>Completion: {(evaluation._internal as any).completionScore}/100</div>
                    <div>Eligibility: {(evaluation._internal as any).eligibilityScore}/100</div>
                    <div>Clarity: {(evaluation._internal as any).clarityScore}/100</div>
                    <div>Purpose Match: {(evaluation._internal as any).purposeMatchScore}/100</div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Decision panel */}
          <Card className="shadow-sm border-2 border-emerald-100">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Reviewer Decision</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5 space-y-3">
              {isDecided ? (
                <div className="text-sm text-muted-foreground bg-muted rounded-lg p-4 text-center">
                  Decision already recorded: <strong>{statusInfo.label}</strong>
                </div>
              ) : (
                <>
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold"
                    onClick={() => openDecide("approve")}
                  >
                    <CheckCircle2Icon className="w-4 h-4 mr-2" /> Approved
                  </Button>
                  <Button
                    className="w-full bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-bold"
                    onClick={() => openDecide("approve_conditions")}
                  >
                    <CheckCircle2Icon className="w-4 h-4 mr-2" /> Approved with Conditions
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full border-orange-300 text-orange-800 hover:bg-orange-50 rounded-lg font-bold"
                    onClick={() => openDecide("send_back")}
                  >
                    <RotateCcwIcon className="w-4 h-4 mr-2" /> Sent Back for Revision
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full border-red-300 text-red-700 hover:bg-red-50 rounded-lg font-bold"
                    onClick={() => openDecide("reject")}
                  >
                    <XCircleIcon className="w-4 h-4 mr-2" /> Reject
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Decision confirmation dialog */}
      <Dialog open={decideDialogOpen} onOpenChange={setDecideDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingAction === "approve" && "Confirm Approval"}
              {pendingAction === "approve_conditions" && "Approve with Conditions"}
              {pendingAction === "reject" && "Confirm Rejection"}
              {pendingAction === "send_back" && "Send Back for Revision"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {pendingAction === "approve" && "The applicant will be notified that their application has been approved."}
              {pendingAction === "approve_conditions" && "The applicant will be notified of approval with conditions."}
              {pendingAction === "reject" && "The applicant will be notified with the reason for rejection."}
              {pendingAction === "send_back" && "The application will be unlocked so the applicant can revise and resubmit."}
            </p>
            {(pendingAction === "reject" || pendingAction === "send_back" || pendingAction === "approve_conditions") && (
              <div className="space-y-1.5">
                <Label>Notes / Reason (optional)</Label>
                <Textarea
                  rows={3}
                  placeholder="Describe the reason or conditions..."
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecideDialogOpen(false)}>Cancel</Button>
            <Button
              className={
                pendingAction === "approve" || pendingAction === "approve_conditions"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : pendingAction === "reject"
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-orange-600 hover:bg-orange-700 text-white"
              }
              disabled={decideMut.isPending}
              onClick={() => pendingAction && decideMut.mutate({ action: pendingAction, reason })}
            >
              {decideMut.isPending ? "Sending..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request info dialog */}
      <Dialog open={requestInfoOpen} onOpenChange={setRequestInfoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request More Information</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Field / Section (optional)</Label>
              <Input
                placeholder="e.g. Budget Narrative, Mission Statement..."
                value={requestField}
                onChange={e => setRequestField(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Message to Applicant</Label>
              <Textarea
                rows={4}
                placeholder="Describe what additional information is needed..."
                value={requestMessage}
                onChange={e => setRequestMessage(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestInfoOpen(false)}>Cancel</Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white"
              disabled={!requestMessage.trim() || requestInfoMut.isPending}
              onClick={() => requestInfoMut.mutate({ message: requestMessage, field: requestField })}
            >
              {requestInfoMut.isPending ? "Sending..." : "Send Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
