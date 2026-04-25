import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useParams, Link } from "wouter";
import {
  useGetApplication,
  getGetApplicationQueryKey,
  useAutoSaveApplication,
  useScoreApplication,
  useSubmitApplication,
  useGetGrantOpportunity,
  getGetGrantOpportunityQueryKey
} from "@workspace/api-client-react";
import AiChatWidget from "@/components/ai-chat-widget";
import { useQueryClient } from "@tanstack/react-query";
import { sessionHeaders } from "@/lib/session";
import { formatDistanceToNow } from "date-fns";

import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { LockIcon, SparklesIcon, CheckCircle2Icon, AlertTriangleIcon, InfoIcon, ChevronRightIcon, CheckIcon, UploadIcon, Loader2Icon, XCircleIcon, CheckCircleIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { parseApplicationFile, type UploadStatus } from "@/lib/parseApplication";

const formSchema = z.object({
  orgName: z.string().optional(),
  orgType: z.string().optional(),
  mission: z.string().optional(),
  orgBackground: z.string().optional(),
  projectTitle: z.string().optional(),
  projectSummary: z.string().optional(),
  targetPopulation: z.string().optional(),
  geographicFocus: z.string().optional(),
  needStatement: z.string().optional(),
  goals: z.string().optional(),
  methods: z.string().optional(),
  evaluationPlan: z.string().optional(),
  fundingNeeded: z.string().optional(),
  budgetOverview: z.string().optional(),
  hasIRS501c3: z.boolean().optional(),
  hasBoardOfDirectors: z.boolean().optional(),
  hasFinancials: z.boolean().optional(),
  hasEvalPlan: z.boolean().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export default function ApplicationWorkspacePage() {
  const params = useParams();
  const id = params.id || "";
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState("form");
  const [activeAdviceSection, setActiveAdviceSection] = useState("1. ABOUT YOUR ORGANIZATION");

  const { data: app, isLoading: isAppLoading, isError: isAppError } = useGetApplication(id, {
    query: { queryKey: getGetApplicationQueryKey(id), enabled: !!id },
    request: { headers: sessionHeaders() }
  });

  const { data: grant } = useGetGrantOpportunity(app?.grantId || "", {
    query: { queryKey: getGetGrantOpportunityQueryKey(app?.grantId || ""), enabled: !!app?.grantId }
  });

  const autoSave = useAutoSaveApplication({ request: { headers: sessionHeaders() } });
  const scoreApp = useScoreApplication({ request: { headers: sessionHeaders() } });
  const submitApp = useSubmitApplication({ request: { headers: sessionHeaders() } });

  const isScored = app?.applicationStatus === "scored";
  const isSubmitted = app?.applicationStatus === "submitted";

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      orgName: "",
      orgType: "",
      mission: "",
      orgBackground: "",
      projectTitle: "",
      projectSummary: "",
      targetPopulation: "",
      geographicFocus: "",
      needStatement: "",
      goals: "",
      methods: "",
      evaluationPlan: "",
      fundingNeeded: "",
      budgetOverview: "",
      hasIRS501c3: false,
      hasBoardOfDirectors: false,
      hasFinancials: false,
      hasEvalPlan: false,
    }
  });

  const initializedForId = useRef<string | null>(null);
  const lastSaved = useRef<FormValues | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadMessage, setUploadMessage] = useState<string>("");
  const [fieldsAutoFilled, setFieldsAutoFilled] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (app && initializedForId.current !== app.id) {
      initializedForId.current = app.id;
      const initialData = app.formData || {};
      form.reset(initialData);
      lastSaved.current = JSON.parse(JSON.stringify(initialData));
    }
  }, [app, form, id]);

  const watchedValues = form.watch();

  const handleAutoSave = useCallback((currentValues: FormValues) => {
    if (!lastSaved.current) return;
    
    const hasChanged = JSON.stringify(currentValues) !== JSON.stringify(lastSaved.current);
    if (!hasChanged) return;

    setSaveStatus("saving");
    autoSave.mutate({ id, data: { formData: currentValues } }, {
      onSuccess: () => {
        setSaveStatus("saved");
        lastSaved.current = JSON.parse(JSON.stringify(currentValues));
        queryClient.invalidateQueries({ queryKey: getGetApplicationQueryKey(id) });
      },
      onError: () => {
        setSaveStatus("error");
      }
    });
  }, [autoSave, id, queryClient]);

  useEffect(() => {
    if (initializedForId.current !== id) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    
    saveTimeoutRef.current = setTimeout(() => {
      handleAutoSave(watchedValues);
    }, 2000);

    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [watchedValues, handleAutoSave, id]);

  const handleScore = () => {
    scoreApp.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetApplicationQueryKey(id) });
        setActiveTab("report");
        toast({ title: "Application Scored", description: "Your pre-score report is ready." });
      },
      onError: (err: any) => {
        toast({ title: "Error scoring application", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleSubmit = () => {
    submitApp.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetApplicationQueryKey(id) });
        toast({ title: "Application Submitted", description: "Your application has been submitted successfully." });
      },
      onError: (err: any) => {
        toast({ title: "Error submitting application", description: err.message, variant: "destructive" });
      }
    });
  };

  const handleFileUpload = async (file: File) => {
    setUploadStatus("reading");
    setUploadMessage("Reading application...");
    setFieldsAutoFilled(0);

    try {
      const result = await parseApplicationFile(file);

      if (result.status === "error") {
        setUploadStatus("error");
        setUploadMessage(result.message);
        return;
      }

      const { data } = result;
      if (data.orgName)             form.setValue("orgName", data.orgName);
      if (data.orgType)             form.setValue("orgType", data.orgType);
      if (data.mission)             form.setValue("mission", data.mission);
      if (data.projectTitle)        form.setValue("projectTitle", data.projectTitle);
      if (data.projectSummary)      form.setValue("projectSummary", data.projectSummary);
      if (data.targetPopulation)    form.setValue("targetPopulation", data.targetPopulation);
      if (data.geographicFocus)     form.setValue("geographicFocus", data.geographicFocus);
      if (data.fundingNeeded)       form.setValue("fundingNeeded", data.fundingNeeded);
      if (data.teamCapacity)        form.setValue("orgBackground", data.teamCapacity);
      if (data.priorGrantExperience) {
        const existing = form.getValues("orgBackground");
        form.setValue("orgBackground", existing
          ? `${existing}\n\nPrior Grant Experience:\n${data.priorGrantExperience}`
          : `Prior Grant Experience:\n${data.priorGrantExperience}`
        );
      }
      if (data.hasIRS501c3)         form.setValue("hasIRS501c3", data.hasIRS501c3);
      if (data.hasBoardOfDirectors) form.setValue("hasBoardOfDirectors", data.hasBoardOfDirectors);
      if (data.hasFinancials)       form.setValue("hasFinancials", data.hasFinancials);
      if (data.hasEvalPlan)         form.setValue("hasEvalPlan", data.hasEvalPlan);

      setFieldsAutoFilled(result.fieldsFound);
      setUploadStatus(result.status);
      setUploadMessage(result.message);
    } catch (err: any) {
      setUploadStatus("error");
      setUploadMessage(err?.message || "Failed to read the file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };


  if (isAppLoading) {
    return (
      <div className="p-8 space-y-4 max-w-4xl mx-auto">
        <Skeleton className="h-8 w-[300px]" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isAppError || !app) {
    return (
      <div className="p-16 text-center">
        <h2 className="text-2xl font-bold mb-4">Application Not Found</h2>
        <p className="text-muted-foreground mb-8">This application may belong to another session or no longer exists.</p>
        <Link href="/" className="text-primary hover:underline">← Back to Portal</Link>
      </div>
    );
  }

  const completedSections = [
    watchedValues.orgName,
    watchedValues.projectTitle,
    watchedValues.needStatement,
    watchedValues.goals,
    watchedValues.methods,
    watchedValues.evaluationPlan,
    watchedValues.budgetOverview,
    watchedValues.hasIRS501c3
  ].filter(v => typeof v === 'string' ? v.length > 0 : !!v).length;

  return (
    <div className="flex flex-col min-h-screen bg-muted/20">
      <header className="bg-background border-b px-6 py-4 flex items-center justify-between sticky top-0 z-20">
        <div>
          <h1 className="text-xl font-bold text-primary">{app.grantTitle}</h1>
          <p className="text-sm text-muted-foreground">{app.agencyName}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm">
            {saveStatus === 'saving' && <span className="text-amber-600 flex items-center gap-2"><Loader2Icon className="w-3 h-3 animate-spin" /> Saving...</span>}
            {saveStatus === 'saved' && <span className="text-emerald-600 flex items-center gap-2"><CheckIcon className="w-3 h-3" /> Saved</span>}
            {saveStatus === 'error' && <span className="text-red-600 flex items-center gap-2"><AlertTriangleIcon className="w-3 h-3" /> Save failed</span>}
            {saveStatus === 'idle' && <span className="text-muted-foreground">All changes saved</span>}
          </div>
          <Badge variant={isSubmitted ? "default" : isScored ? "secondary" : "outline"} className={isSubmitted ? "bg-emerald-600 hover:bg-emerald-700" : ""}>
            {app.applicationStatus.toUpperCase()}
          </Badge>
        </div>
      </header>

      <main className="flex-1 p-6 max-w-[1400px] mx-auto w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-6 grid w-full grid-cols-3 max-w-[600px] mx-auto h-auto p-1 bg-background border">
            <TabsTrigger value="form" className="py-2.5">
              1. Application
            </TabsTrigger>
            <Tooltip>
              <TooltipTrigger asChild>
                <div>
                  <TabsTrigger value="report" disabled={!isScored && !isSubmitted} className="py-2.5 w-full">
                    {!isScored && !isSubmitted && <LockIcon className="w-3 h-3 mr-2 inline" />}
                    2. Pre-Score Report
                  </TabsTrigger>
                </div>
              </TooltipTrigger>
              {!isScored && !isSubmitted && <TooltipContent>Complete and score your application first.</TooltipContent>}
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <div>
                  <TabsTrigger value="submit" disabled={!isScored && !isSubmitted} className="py-2.5 w-full">
                    {!isScored && !isSubmitted && <LockIcon className="w-3 h-3 mr-2 inline" />}
                    3. Summary & Submit
                  </TabsTrigger>
                </div>
              </TooltipTrigger>
              {!isScored && !isSubmitted && <TooltipContent>Complete and score your application first.</TooltipContent>}
            </Tooltip>
          </TabsList>

          <TabsContent value="form" className="mt-0 outline-none">
            <div className="flex gap-8 items-start">
              {/* Main Form Area */}
              <div className="flex-1 bg-background rounded-xl border shadow-sm p-8 pb-32 relative">
                <form className="space-y-12">
                  {/* ── Upload Application panel ─────────────────────────────── */}
                  {!isSubmitted && (
                    <div className="p-4 rounded-lg border border-dashed border-muted-foreground/30 bg-muted/10">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <UploadIcon className="h-4 w-4 shrink-0 text-primary" />
                          <span>Have an existing application? Upload it to auto-fill the form.</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.docx,.txt"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleFileUpload(file);
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={uploadStatus === "reading"}
                            onClick={() => fileInputRef.current?.click()}
                            className="shrink-0"
                          >
                            {uploadStatus === "reading" ? (
                              <><Loader2Icon className="h-4 w-4 mr-2 animate-spin" /> Reading application...</>
                            ) : (
                              <><UploadIcon className="h-4 w-4 mr-2" /> Upload Application</>
                            )}
                          </Button>
                        </div>
                      </div>

                      {uploadStatus !== "idle" && uploadStatus !== "reading" && (
                        <div className={`mt-3 flex items-start gap-2 text-sm rounded-md px-3 py-2 border ${
                          uploadStatus === "success"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-300"
                            : uploadStatus === "partial"
                            ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-800 dark:text-amber-300"
                            : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/20 dark:border-red-800 dark:text-red-300"
                        }`}>
                          {uploadStatus === "success" ? (
                            <CheckCircleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                          ) : uploadStatus === "partial" ? (
                            <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                          ) : (
                            <XCircleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className="font-medium">
                              {uploadMessage}
                              {fieldsAutoFilled > 0 && (
                                <span className="ml-2 text-xs font-normal opacity-75">
                                  ({fieldsAutoFilled} field{fieldsAutoFilled !== 1 ? "s" : ""} detected)
                                </span>
                              )}
                            </p>
                            {(uploadStatus === "success" || uploadStatus === "partial") && (
                              <p className="text-xs mt-0.5 opacity-80">Review the auto-filled fields before submitting.</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {/* ── End upload panel ─────────────────────────────────────── */}

                  {/* Form Sections */}
                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">1. ABOUT YOUR ORGANIZATION</h3>
                    <div className="grid gap-4">
                      <div className="grid gap-2">
                        <Label>Organization Name</Label>
                        <Input {...form.register("orgName")} disabled={isSubmitted} />
                      </div>
                      <div className="grid gap-2">
                        <Label>Organization Type</Label>
                        <Controller
                          control={form.control}
                          name="orgType"
                          render={({ field }) => (
                            <Select onValueChange={field.onChange} value={field.value} disabled={isSubmitted}>
                              <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="nonprofit">Nonprofit 501c3</SelectItem>
                                <SelectItem value="university">University</SelectItem>
                                <SelectItem value="tribal">Tribal College</SelectItem>
                                <SelectItem value="forprofit">For-Profit</SelectItem>
                                <SelectItem value="individual">Individual</SelectItem>
                                <SelectItem value="government">Government</SelectItem>
                                <SelectItem value="other">Other</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Mission Statement</Label>
                        <Textarea {...form.register("mission")} rows={3} disabled={isSubmitted} />
                      </div>
                      <div className="grid gap-2">
                        <Label>Organizational Background</Label>
                        <p className="text-xs text-muted-foreground">Brief history, track record, key partnerships</p>
                        <Textarea {...form.register("orgBackground")} rows={5} disabled={isSubmitted} />
                      </div>
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">2. PROJECT OVERVIEW</h3>
                    <div className="grid gap-4">
                      <div className="grid gap-2">
                        <Label>Project Title</Label>
                        <Input {...form.register("projectTitle")} disabled={isSubmitted} />
                      </div>
                      <div className="grid gap-2">
                        <Label>Project Summary</Label>
                        <p className="text-xs text-muted-foreground">Describe what you will do, for whom, and where</p>
                        <Textarea {...form.register("projectSummary")} rows={4} disabled={isSubmitted} />
                      </div>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="grid gap-2">
                          <Label>Target Population</Label>
                          <Input {...form.register("targetPopulation")} disabled={isSubmitted} />
                        </div>
                        <div className="grid gap-2">
                          <Label>Geographic Focus</Label>
                          <Input {...form.register("geographicFocus")} disabled={isSubmitted} />
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">3. STATEMENT OF NEED</h3>
                    <div className="grid gap-2">
                      <p className="text-xs text-muted-foreground">Describe the problem your project addresses. Use data and evidence.</p>
                      <Textarea {...form.register("needStatement")} rows={8} disabled={isSubmitted} />
                      {app.aiFeedback?.sections?.find(s => s.key === "needStatement") && (
                        <FeedbackCard feedback={app.aiFeedback.sections.find(s => s.key === "needStatement")} />
                      )}
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">4. GOALS & OBJECTIVES</h3>
                    <div className="grid gap-2">
                      <p className="text-xs text-muted-foreground">List 2-3 SMART goals and specific measurable objectives</p>
                      <Textarea {...form.register("goals")} rows={6} disabled={isSubmitted} />
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">5. METHODS & ACTIVITIES</h3>
                    <div className="grid gap-2">
                      <p className="text-xs text-muted-foreground">Describe how you will carry out the project, timeline, and key activities</p>
                      <Textarea {...form.register("methods")} rows={6} disabled={isSubmitted} />
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">6. EVALUATION PLAN</h3>
                    <div className="grid gap-2">
                      <p className="text-xs text-muted-foreground">How will you measure success? What data will you collect?</p>
                      <Textarea {...form.register("evaluationPlan")} rows={5} disabled={isSubmitted} />
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">7. BUDGET OVERVIEW</h3>
                    <div className="grid gap-4">
                      <div className="grid gap-2">
                        <Label>Funding Amount Requested</Label>
                        <Input {...form.register("fundingNeeded")} disabled={isSubmitted} type="number" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Budget Narrative</Label>
                        <p className="text-xs text-muted-foreground">Describe key cost categories: personnel, supplies, indirect costs</p>
                        <Textarea {...form.register("budgetOverview")} rows={5} disabled={isSubmitted} />
                      </div>
                    </div>
                  </section>

                  <section className="space-y-6">
                    <h3 className="text-xl font-semibold border-b pb-2">8. CERTIFICATIONS</h3>
                    <div className="grid gap-4">
                      <div className="flex items-center space-x-2">
                        <Controller control={form.control} name="hasIRS501c3" render={({ field }) => <Checkbox id="hasIRS501c3" checked={field.value} onCheckedChange={field.onChange} disabled={isSubmitted} />} />
                        <label htmlFor="hasIRS501c3" className="text-sm font-medium leading-none">Our organization has IRS 501c3 status</label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Controller control={form.control} name="hasBoardOfDirectors" render={({ field }) => <Checkbox id="hasBoardOfDirectors" checked={field.value} onCheckedChange={field.onChange} disabled={isSubmitted} />} />
                        <label htmlFor="hasBoardOfDirectors" className="text-sm font-medium leading-none">We have an active board of directors</label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Controller control={form.control} name="hasFinancials" render={({ field }) => <Checkbox id="hasFinancials" checked={field.value} onCheckedChange={field.onChange} disabled={isSubmitted} />} />
                        <label htmlFor="hasFinancials" className="text-sm font-medium leading-none">We have audited financial statements</label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Controller control={form.control} name="hasEvalPlan" render={({ field }) => <Checkbox id="hasEvalPlan" checked={field.value} onCheckedChange={field.onChange} disabled={isSubmitted} />} />
                        <label htmlFor="hasEvalPlan" className="text-sm font-medium leading-none">We have a formal evaluation plan</label>
                      </div>
                    </div>
                  </section>
                </form>

                {/* Bottom Action Bar */}
                <div className="absolute bottom-0 left-0 right-0 bg-background border-t p-4 flex items-center justify-between rounded-b-xl shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                  <div className="flex items-center gap-4 text-sm w-1/3">
                    <Progress value={(completedSections / 8) * 100} className="w-32" />
                    <span className="text-muted-foreground">{completedSections} of 8 sections complete</span>
                  </div>
                  
                  <div className="flex justify-end w-1/3">
                    {!isSubmitted && (
                      <Button onClick={handleScore} disabled={scoreApp.isPending} className="min-w-[200px]">
                        {scoreApp.isPending ? "Analyzing application..." : isScored ? "Re-Score Application" : "Submit for Pre-Scoring →"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* AI Coach Sidebar */}
              <div className="w-[400px] shrink-0 sticky top-[100px] flex flex-col h-[calc(100vh-120px)] bg-primary/5 rounded-xl border-primary/10 border shadow-sm overflow-hidden">
                <div className="p-4 bg-primary text-primary-foreground flex items-center gap-2">
                  <SparklesIcon className="w-5 h-5 text-amber-300" />
                  <h3 className="font-bold">AI Application Coach</h3>
                </div>
                
                <AiChatWidget
                  applicationId={id}
                  section={activeAdviceSection}
                  onSectionChange={setActiveAdviceSection}
                  formData={form.getValues() as Record<string, unknown>}
                  grantSynopsis={grant?.synopsis?.synopsisDesc ?? ""}
                  grantTitle={String(grant?.title ?? app?.grantTitle ?? "")}
                  disabled={isSubmitted}
                />
              </div>
            </div>
          </TabsContent>

          {/* Pre-Score Report tab — rendered from evaluateApplication() output stored in aiFeedback */}
          <TabsContent value="report" className="mt-0">
            {app.aiFeedback ? (
              <div className="space-y-6 bg-background p-8 rounded-xl border shadow-sm max-w-4xl mx-auto">

                {/* Status header */}
                <div className="pb-6 border-b space-y-2">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground font-medium">Pre-Score Report</p>
                  <div className="flex items-center gap-3 flex-wrap">
                    <EvaluationStatusBadge status={String(app.aiFeedback.status ?? "")} />
                    <span className="text-sm text-muted-foreground">
                      Evaluated {formatDistanceToNow(new Date(app.updatedAt))} ago
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {String(app.aiFeedback.status) === "Nearly Ready to Submit"
                      ? "Your application looks strong. Complete the final review and proceed to submission."
                      : String(app.aiFeedback.status) === "Missing Required Documents"
                      ? "Some required items are missing. Fill them in to continue."
                      : String(app.aiFeedback.status) === "Needs Clarification"
                      ? "Your application needs more detail in key sections before it is ready."
                      : String(app.aiFeedback.status) === "Possible Eligibility Issue"
                      ? "There may be an eligibility concern. Review the notes below."
                      : "Your application has gaps. Review what still needs attention below."}
                  </p>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  {/* Looks complete */}
                  {Array.isArray(app.aiFeedback.looksComplete) && app.aiFeedback.looksComplete.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-semibold flex items-center gap-2 text-emerald-700 text-sm uppercase tracking-wide">
                        <CheckCircle2Icon className="w-4 h-4" /> Looks Complete
                      </h3>
                      <ul className="space-y-1.5">
                        {(app.aiFeedback.looksComplete as string[]).map((item, i) => (
                          <li key={i} className="text-sm flex gap-2 items-start">
                            <div className="mt-1.5 shrink-0 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Still missing */}
                  {Array.isArray(app.aiFeedback.stillMissing) && app.aiFeedback.stillMissing.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-semibold flex items-center gap-2 text-red-700 text-sm uppercase tracking-wide">
                        <AlertTriangleIcon className="w-4 h-4" /> Still Missing
                      </h3>
                      <ul className="space-y-1.5">
                        {(app.aiFeedback.stillMissing as string[]).map((item, i) => (
                          <li key={i} className="text-sm flex gap-2 items-start">
                            <div className="mt-1.5 shrink-0 w-1.5 h-1.5 rounded-full bg-red-500" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Needs clarification */}
                {Array.isArray(app.aiFeedback.needsClarification) && app.aiFeedback.needsClarification.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <h3 className="font-semibold flex items-center gap-2 text-amber-700 text-sm uppercase tracking-wide">
                      <InfoIcon className="w-4 h-4" /> Needs Clarification
                    </h3>
                    <ul className="space-y-2">
                      {(app.aiFeedback.needsClarification as string[]).map((item, i) => (
                        <li key={i} className="text-sm flex gap-2 items-start bg-amber-50 border border-amber-100 rounded-md px-3 py-2">
                          <div className="mt-1.5 shrink-0 w-1.5 h-1.5 rounded-full bg-amber-500" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Eligibility notes */}
                {Array.isArray(app.aiFeedback.eligibilityNotes) && app.aiFeedback.eligibilityNotes.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <h3 className="font-semibold flex items-center gap-2 text-blue-700 text-sm uppercase tracking-wide">
                      <InfoIcon className="w-4 h-4" /> Eligibility Notes
                    </h3>
                    <ul className="space-y-2">
                      {(app.aiFeedback.eligibilityNotes as string[]).map((item, i) => (
                        <li key={i} className="text-sm flex gap-2 items-start text-blue-900 bg-blue-50 border border-blue-100 rounded-md px-3 py-2">
                          <div className="mt-1.5 shrink-0 w-1.5 h-1.5 rounded-full bg-blue-500" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Recommended next steps */}
                {Array.isArray(app.aiFeedback.recommendedNextSteps) && app.aiFeedback.recommendedNextSteps.length > 0 && (
                  <div className="space-y-3 pt-2 bg-primary/5 rounded-lg border border-primary/10 p-5">
                    <h3 className="font-semibold flex items-center gap-2 text-primary text-sm uppercase tracking-wide">
                      <ChevronRightIcon className="w-4 h-4" /> Recommended Next Steps
                    </h3>
                    <ol className="space-y-2">
                      {(app.aiFeedback.recommendedNextSteps as string[]).map((item, i) => (
                        <li key={i} className="text-sm flex gap-3 items-start">
                          <span className="shrink-0 font-bold text-primary">{i + 1}.</span>
                          {item}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="flex justify-between pt-4 border-t">
                  <Button variant="outline" onClick={() => setActiveTab("form")}>← Edit Application</Button>
                  <Button onClick={() => setActiveTab("submit")}>Proceed to Final Submission →</Button>
                </div>
              </div>
            ) : (
              <div className="text-center p-12 text-muted-foreground">No report available.</div>
            )}
          </TabsContent>

          <TabsContent value="submit" className="mt-0">
            <div className="max-w-3xl mx-auto space-y-8">
              {isSubmitted ? (
                <div className="bg-emerald-50 border border-emerald-200 p-12 text-center rounded-xl">
                  <CheckCircle2Icon className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
                  <h2 className="text-2xl font-bold text-emerald-900 mb-2">Application Submitted</h2>
                  <p className="text-emerald-700">Submitted {formatDistanceToNow(new Date(app.updatedAt))} ago</p>
                </div>
              ) : (
                <div className="bg-background border rounded-xl shadow-sm overflow-hidden">
                  <div className="p-6 border-b bg-amber-50/50">
                    <div className="flex items-center gap-3 text-amber-800 font-semibold mb-2">
                      <AlertTriangleIcon className="w-5 h-5" /> Warning: Final Submission
                    </div>
                    <p className="text-sm text-amber-700">Once submitted, your application cannot be edited. Please ensure all information is final.</p>
                  </div>
                  
                  <div className="p-6 space-y-6">
                    <h3 className="font-semibold text-lg">Application Summary</h3>
                    {['projectTitle', 'needStatement', 'fundingNeeded'].map(k => (
                      <div key={k} className="bg-muted/30 p-4 rounded-md border text-sm">
                        <span className="font-semibold uppercase text-xs text-muted-foreground block mb-1">{k}</span>
                        {String(watchedValues[k as keyof FormValues] || 'Not provided')}
                      </div>
                    ))}
                    
                    <div className="pt-6 flex justify-end gap-4">
                      <Button variant="outline" onClick={() => setActiveTab("form")}>Go Back</Button>
                      <Button variant="destructive" className="bg-red-600 hover:bg-red-700 font-bold" onClick={handleSubmit} disabled={submitApp.isPending}>
                        {submitApp.isPending ? "Submitting..." : "Submit Final Application"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function Loader2(props: any) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

function FeedbackCard({ feedback }: { feedback: any }) {
  if (!feedback) return null;
  return (
    <div className={`mt-2 p-3 rounded-md border text-sm flex flex-col gap-2 ${feedback.score >= 75 ? 'bg-emerald-50 border-emerald-200' : feedback.score >= 50 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'}`}>
      <p className="text-muted-foreground">{feedback.feedback}</p>
    </div>
  );
}

/**
 * EvaluationStatusBadge
 * Renders the applicant-facing status label from evaluateApplication().
 * Color mapping matches the 5 possible statuses — no raw score is shown.
 */
function EvaluationStatusBadge({ status }: { status: string }) {
  const config: Record<string, { bg: string; text: string; border: string }> = {
    "Nearly Ready to Submit":    { bg: "bg-emerald-50", text: "text-emerald-800", border: "border-emerald-200" },
    "More Information Needed":   { bg: "bg-amber-50",   text: "text-amber-800",   border: "border-amber-200"   },
    "Missing Required Documents":{ bg: "bg-red-50",     text: "text-red-800",     border: "border-red-200"     },
    "Needs Clarification":       { bg: "bg-orange-50",  text: "text-orange-800",  border: "border-orange-200"  },
    "Possible Eligibility Issue":{ bg: "bg-blue-50",    text: "text-blue-800",    border: "border-blue-200"    },
  };
  const style = config[status] ?? { bg: "bg-muted", text: "text-foreground", border: "border-border" };
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold border ${style.bg} ${style.text} ${style.border}`}>
      {status || "Evaluation Pending"}
    </span>
  );
}
