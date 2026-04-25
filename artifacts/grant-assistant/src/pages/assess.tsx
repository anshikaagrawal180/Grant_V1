import { useState, useRef } from "react";
import { useParams, Link, useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { 
  useGetGrantOpportunity, 
  getGetGrantOpportunityQueryKey,
  useAssessGrantFit,
  useDraftGrantSection,
  useCreateApplication,
  useListApplications,
  getListApplicationsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { sessionHeaders } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { 
  ArrowLeftIcon, ArrowRightIcon, BuildingIcon, TargetIcon, CheckCircleIcon, XCircleIcon, 
  AlertTriangleIcon, ChevronDownIcon, ChevronUpIcon, PenToolIcon, Loader2Icon, SparklesIcon,
  CheckIcon, CheckSquareIcon, InfoIcon, ListChecksIcon, LightbulbIcon, UploadIcon
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { parseApplicationFile, type UploadStatus } from "@/lib/parseApplication";

const profileSchema = z.object({
  orgName: z.string().min(1, "Required"),
  orgType: z.string().min(1, "Required"),
  mission: z.string().optional(),
  projectTitle: z.string().min(1, "Required"),
  projectSummary: z.string().min(10, "Provide at least a short summary"),
  targetPopulation: z.string().optional(),
  geographicFocus: z.string().optional(),
  fundingNeeded: z.string().optional(),
  priorGrantExperience: z.string().optional(),
  hasIRS501c3: z.boolean().default(false),
  hasBoardOfDirectors: z.boolean().default(false),
  hasFinancials: z.boolean().default(false),
  hasEvalPlan: z.boolean().default(false),
  teamCapacity: z.string().optional(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export default function AssessPage() {
  const params = useParams();
  const oppId = params.oppId || "";
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();

  const [activeDraft, setActiveDraft] = useState<string | null>(null);
  const [draftResults, setDraftResults] = useState<Record<string, any>>({});

  // ── Upload / auto-fill state ────────────────────────────────────────────────
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadMessage, setUploadMessage] = useState<string>("");
  const [fieldsAutoFilled, setFieldsAutoFilled] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: grantDetail, isLoading: grantLoading } = useGetGrantOpportunity(oppId, {
    query: {
      queryKey: getGetGrantOpportunityQueryKey(oppId),
      enabled: !!oppId
    }
  });

  const assessMutation = useAssessGrantFit();
  const draftMutation = useDraftGrantSection();
  const createApplication = useCreateApplication({ request: { headers: sessionHeaders() } });
  const { data: applications = [], isLoading: appsLoading, isError: appsListError } = useListApplications({
    query: { queryKey: getListApplicationsQueryKey() },
    request: { headers: sessionHeaders() }
  });

  const existingApp = grantDetail ? applications.find(a => a.grantId === grantDetail.id) : undefined;

  const handleStartApplication = () => {
    if (!grantDetail) return;
    if (existingApp && !appsListError) {
      navigate('/apply/' + existingApp.id);
      return;
    }
    createApplication.mutate({
      data: {
        grantId: grantDetail.id,
        grantTitle: grantDetail.opportunityTitle,
        agencyName: grantDetail.synopsis?.agencyName || grantDetail.owningAgencyCode || ''
      }
    }, {
      onSuccess: (app) => {
        queryClient.invalidateQueries({ queryKey: getListApplicationsQueryKey() });
        navigate('/apply/' + app.id);
      },
      onError: (err: Error) => {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      }
    });
  };

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      orgName: "",
      orgType: "",
      mission: "",
      projectTitle: "",
      projectSummary: "",
      targetPopulation: "",
      geographicFocus: "",
      fundingNeeded: "",
      priorGrantExperience: "",
      hasIRS501c3: false,
      hasBoardOfDirectors: false,
      hasFinancials: false,
      hasEvalPlan: false,
      teamCapacity: "",
    },
  });

  // ── Upload handler: parse file and auto-fill form fields ──────────────────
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

      // Apply extracted values to the form — only for fields that were found
      const { data } = result;
      if (data.orgName)             form.setValue("orgName", data.orgName, { shouldValidate: true });
      if (data.orgType)             form.setValue("orgType", data.orgType, { shouldValidate: true });
      if (data.mission)             form.setValue("mission", data.mission);
      if (data.projectTitle)        form.setValue("projectTitle", data.projectTitle, { shouldValidate: true });
      if (data.projectSummary)      form.setValue("projectSummary", data.projectSummary, { shouldValidate: true });
      if (data.targetPopulation)    form.setValue("targetPopulation", data.targetPopulation);
      if (data.geographicFocus)     form.setValue("geographicFocus", data.geographicFocus);
      if (data.fundingNeeded)       form.setValue("fundingNeeded", data.fundingNeeded);
      if (data.priorGrantExperience)form.setValue("priorGrantExperience", data.priorGrantExperience);
      if (data.teamCapacity)        form.setValue("teamCapacity", data.teamCapacity);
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
      // Reset file input so the same file can be re-uploaded if needed
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const onSubmit = (data: ProfileFormValues) => {
    if (!grantDetail) return;
    
    assessMutation.mutate({
      data: {
        grantDetail,
        applicantProfile: data
      }
    }, {
      onSuccess: () => {
        toast({
          title: "Assessment Complete",
          description: "Your fit has been successfully analyzed.",
        });
      },
      onError: (err: any) => {
        toast({
          title: "Assessment Failed",
          description: err?.message || "Something went wrong.",
          variant: "destructive"
        });
      }
    });
  };

  const handleDraftSection = (section: string) => {
    if (!grantDetail || !assessMutation.isSuccess) return;
    
    setActiveDraft(section);
    draftMutation.mutate({
      data: {
        section,
        grantDetail,
        applicantProfile: form.getValues()
      }
    }, {
      onSuccess: (res) => {
        setDraftResults(prev => ({ ...prev, [section]: res }));
        setActiveDraft(null);
        toast({
          title: "Draft Generated",
          description: `Successfully drafted ${res.title}.`,
        });
      },
      onError: (err: any) => {
        setActiveDraft(null);
        toast({
          title: "Drafting Failed",
          description: err?.message || "Failed to generate draft.",
          variant: "destructive"
        });
      }
    });
  };

  const sectionsToDraft = [
    { id: "project_summary", label: "Project Summary" },
    { id: "need_statement", label: "Need Statement" },
    { id: "goals_and_objectives", label: "Goals & Objectives" },
    { id: "outcomes", label: "Outcomes" },
    { id: "budget_justification", label: "Budget Justification" },
    { id: "organizational_capacity", label: "Org Capacity" },
  ];

  if (grantLoading) {
    return <div className="container mx-auto p-8"><Skeleton className="w-full h-[600px]" /></div>;
  }

  if (!grantDetail) {
    return <div className="container mx-auto p-8 text-center text-muted-foreground">Grant not found.</div>;
  }

  const assessment = assessMutation.data;
  const isAssessing = assessMutation.isPending;

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href={`/grant/${oppId}`}>
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeftIcon className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Assess Fit & Draft</h1>
            <p className="text-sm text-muted-foreground max-w-lg truncate">{grantDetail.opportunityTitle}</p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-8 items-start">
        {/* Left Panel: Form */}
        <div className="space-y-6">
          <Card className="border-muted-foreground/20 shadow-sm">
            <CardHeader className="bg-muted/30 border-b pb-4">
              <CardTitle className="flex items-center gap-2">
                <BuildingIcon className="h-5 w-5 text-primary" />
                Applicant Profile
              </CardTitle>
              <CardDescription>
                Provide details about your organization and project to evaluate fit.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">

              {/* ── Upload Application section ────────────────────────────── */}
              <div className="mb-6 p-4 rounded-lg border border-dashed border-muted-foreground/30 bg-muted/10">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <UploadIcon className="h-4 w-4 shrink-0 text-primary" />
                    <span>
                      Have an existing application? Upload it to auto-fill the form.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Hidden file input */}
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

                {/* Status feedback — shown after an upload attempt */}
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
                        <p className="text-xs mt-0.5 opacity-80">
                          Review auto-filled information before analysis.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
              {/* ── End upload section ───────────────────────────────────── */}

              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                  
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="orgName" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Organization Name</FormLabel>
                        <FormControl><Input {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="orgType" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Organization Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="nonprofit">Nonprofit</SelectItem>
                            <SelectItem value="university">University / Higher Ed</SelectItem>
                            <SelectItem value="tribal">Tribal Government</SelectItem>
                            <SelectItem value="government">State/Local Government</SelectItem>
                            <SelectItem value="for-profit">For-Profit</SelectItem>
                            <SelectItem value="individual">Individual</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <FormField control={form.control} name="mission" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Organization Mission</FormLabel>
                      <FormControl><Textarea {...field} className="resize-y" rows={2} /></FormControl>
                    </FormItem>
                  )} />

                  <Separator />
                  <h3 className="font-semibold text-lg">Project Details</h3>

                  <FormField control={form.control} name="projectTitle" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Proposed Project Title</FormLabel>
                      <FormControl><Input {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="projectSummary" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Project Summary</FormLabel>
                      <FormControl><Textarea {...field} className="resize-y" rows={4} placeholder="Briefly describe what you want to do with the funding..." /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="targetPopulation" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Target Population</FormLabel>
                        <FormControl><Input {...field} placeholder="e.g. Veterans, K-12 Students" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="geographicFocus" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Geographic Focus</FormLabel>
                        <FormControl><Input {...field} placeholder="e.g. Rural Ohio, National" /></FormControl>
                      </FormItem>
                    )} />
                  </div>

                  <FormField control={form.control} name="fundingNeeded" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Estimated Funding Needed</FormLabel>
                      <FormControl><Input {...field} placeholder="$50,000" /></FormControl>
                    </FormItem>
                  )} />

                  <Separator />
                  <h3 className="font-semibold text-lg">Readiness Checklist</h3>

                  <div className="grid grid-cols-2 gap-4 bg-muted/20 p-4 rounded-lg border">
                    <FormField control={form.control} name="hasIRS501c3" render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="font-medium cursor-pointer">501(c)(3) Status</FormLabel>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="hasBoardOfDirectors" render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="font-medium cursor-pointer">Active Board</FormLabel>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="hasFinancials" render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="font-medium cursor-pointer">Audited Financials</FormLabel>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="hasEvalPlan" render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="font-medium cursor-pointer">Evaluation Plan</FormLabel>
                        </div>
                      </FormItem>
                    )} />
                  </div>

                  <Button type="submit" className="w-full h-12 text-lg font-semibold mt-4 shadow-sm" disabled={isAssessing}>
                    {isAssessing ? <><Loader2Icon className="mr-2 h-5 w-5 animate-spin" /> Analyzing Fit...</> : <><SparklesIcon className="mr-2 h-5 w-5" /> Analyze My Fit</>}
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
        </div>

        {/* Right Panel: Results */}
        <div className="space-y-6">
          {!assessment && !isAssessing ? (
            <div className="h-full min-h-[400px] border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-8 text-center text-muted-foreground bg-muted/10">
              <TargetIcon className="h-16 w-16 mb-4 opacity-20" />
              <h3 className="text-xl font-semibold mb-2 text-foreground">Waiting for Profile</h3>
              <p className="max-w-md">Fill out the applicant profile on the left and click "Analyze My Fit" to receive an AI-powered evaluation and unlock drafting tools.</p>
            </div>
          ) : isAssessing ? (
            <div className="space-y-6 animate-pulse">
              <Skeleton className="h-32 w-full rounded-xl" />
              <Skeleton className="h-48 w-full rounded-xl" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </div>
          ) : assessment ? (
            <div className="space-y-6 animate-in slide-in-from-right-4 fade-in duration-500">
              {/* Score Badge Card */}
              <Card className="border-t-4 shadow-md overflow-hidden relative" style={{ borderTopColor: `hsl(${assessment.overallScore > 80 ? '142 71% 45%' : assessment.overallScore > 60 ? '43 74% 66%' : '0 84% 60%'})` }}>
                <CardContent className="p-6 md:p-8 flex flex-col md:flex-row items-center gap-8">
                  <div className="flex-shrink-0 relative">
                    <svg className="w-32 h-32 transform -rotate-90">
                      <circle cx="64" cy="64" r="56" fill="transparent" stroke="currentColor" strokeWidth="12" className="text-muted/30" />
                      <circle cx="64" cy="64" r="56" fill="transparent" stroke="currentColor" strokeWidth="12" 
                        strokeDasharray="351.85" 
                        strokeDashoffset={351.85 - (351.85 * assessment.overallScore) / 100}
                        className="transition-all duration-1000 ease-out"
                        style={{ color: `hsl(${assessment.overallScore > 80 ? '142 71% 45%' : assessment.overallScore > 60 ? '43 74% 66%' : '0 84% 60%'})` }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-3xl font-extrabold">{assessment.overallScore}</span>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Score</span>
                    </div>
                  </div>
                  <div className="text-center md:text-left">
                    <Badge variant="outline" className="mb-2 text-sm font-semibold uppercase tracking-wider px-3 py-1" style={{ 
                      borderColor: `hsl(${assessment.overallScore > 80 ? '142 71% 45%' : assessment.overallScore > 60 ? '43 74% 66%' : '0 84% 60%'})`,
                      color: `hsl(${assessment.overallScore > 80 ? '142 71% 45%' : assessment.overallScore > 60 ? '43 74% 66%' : '0 84% 60%'})`
                    }}>
                      {assessment.fitLabel}
                    </Badge>
                    <p className="text-muted-foreground leading-relaxed">
                      {assessment.summary}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Dimensions */}
              <Card className="shadow-sm border-muted-foreground/20">
                <CardHeader className="pb-3 border-b bg-muted/20">
                  <CardTitle className="text-base font-semibold">Score Breakdown</CardTitle>
                </CardHeader>
                <CardContent className="pt-5 space-y-5">
                  {assessment.dimensions.map((dim: any, i: number) => (
                    <div key={i} className="space-y-2">
                      <div className="flex justify-between items-end">
                        <span className="font-semibold text-sm">{dim.label}</span>
                        <span className="text-xs font-mono font-medium">{dim.score}/100</span>
                      </div>
                      <div className="h-2 w-full rounded-full overflow-hidden bg-secondary">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${dim.score}%`,
                            backgroundColor: `hsl(${dim.score > 80 ? '142 71% 45%' : dim.score > 60 ? '43 74% 66%' : '0 84% 60%'})`,
                          }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">{dim.explanation}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Strengths & Weaknesses */}
              <div className="grid md:grid-cols-2 gap-4">
                <Card className="shadow-sm border-emerald-500/20 bg-emerald-500/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center text-emerald-700 dark:text-emerald-400">
                      <CheckCircleIcon className="h-4 w-4 mr-2" /> Strengths
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2">
                      {assessment.strengths.map((s: string, i: number) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <span className="text-emerald-500 font-bold mt-0.5">•</span> <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
                <Card className="shadow-sm border-red-500/20 bg-red-500/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center text-red-700 dark:text-red-400">
                      <AlertTriangleIcon className="h-4 w-4 mr-2" /> Risks & Gaps
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2">
                      {assessment.weaknesses.map((w: string, i: number) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <span className="text-red-500 font-bold mt-0.5">•</span> <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>

              {/* Warnings / Eligibility Risks */}
              {assessment.warnings && assessment.warnings.length > 0 && (
                <Card className="shadow-sm border-amber-300/50 bg-amber-50/50 dark:bg-amber-950/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2 text-amber-800 dark:text-amber-400">
                      <AlertTriangleIcon className="h-4 w-4" /> Eligibility Risks &amp; Warnings
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 space-y-2">
                    {assessment.warnings.map((w: { severity: string; message: string }, i: number) => (
                      <div key={i} className={`flex items-start gap-3 p-3 rounded-md border text-sm ${
                        w.severity === 'critical' ? 'bg-red-50 border-red-200 dark:bg-red-950/20 dark:border-red-800' :
                        w.severity === 'warning' ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800' :
                        'bg-blue-50 border-blue-200 dark:bg-blue-950/20 dark:border-blue-800'
                      }`}>
                        {w.severity === 'critical' ? (
                          <XCircleIcon className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                        ) : w.severity === 'warning' ? (
                          <AlertTriangleIcon className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <InfoIcon className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <Badge variant="outline" className={`text-[10px] font-bold uppercase mr-2 px-1.5 py-0 ${
                            w.severity === 'critical' ? 'border-red-400 text-red-600' :
                            w.severity === 'warning' ? 'border-amber-400 text-amber-700' :
                            'border-blue-400 text-blue-600'
                          }`}>{w.severity}</Badge>
                          <span className="text-foreground">{w.message}</span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Recommendations */}
              {assessment.recommendations && assessment.recommendations.length > 0 && (
                <Card className="shadow-sm border-primary/20 bg-primary/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                      <LightbulbIcon className="h-4 w-4" /> AI Recommendations
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <ul className="space-y-2">
                      {assessment.recommendations.map((r: string, i: number) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <span className="text-primary font-bold mt-0.5 shrink-0">{i + 1}.</span> <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {/* Pre-Submission Checklist */}
              {assessment.checklist && assessment.checklist.length > 0 && (
                <Card className="shadow-sm border-emerald-300/50 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2 text-emerald-800 dark:text-emerald-400">
                      <ListChecksIcon className="h-4 w-4" /> Pre-Submission Checklist
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">Action items to prepare before submitting</p>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <ul className="space-y-2">
                      {assessment.checklist.map((item: string, i: number) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <CheckCircleIcon className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" /> <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {/* CTA: Start Full Application */}
              <Card className="shadow-md border-primary/30 bg-primary/5">
                <CardContent className="p-6 flex flex-col md:flex-row items-center justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-foreground mb-1">Ready to move forward?</h3>
                    <p className="text-sm text-muted-foreground">Open the full application workspace to fill out detailed sections with AI coaching.</p>
                  </div>
                  {appsListError && (
                    <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <AlertTriangleIcon className="h-3 w-3 shrink-0" />
                      Could not verify existing applications — a new workspace will be created if one doesn't already exist.
                    </p>
                  )}
                  <Button
                    onClick={handleStartApplication}
                    disabled={createApplication.isPending || appsLoading}
                    className="shrink-0 min-w-[200px]"
                    size="lg"
                  >
                    {createApplication.isPending ? (
                      <><Loader2Icon className="mr-2 h-4 w-4 animate-spin" /> Setting up...</>
                    ) : appsLoading ? (
                      <><Loader2Icon className="mr-2 h-4 w-4 animate-spin" /> Loading...</>
                    ) : existingApp ? (
                      <>Continue Application <ArrowRightIcon className="ml-2 h-4 w-4" /></>
                    ) : (
                      <>Start Full Application <ArrowRightIcon className="ml-2 h-4 w-4" /></>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Actionable Drafts */}
              <div className="pt-4 border-t">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <SparklesIcon className="h-5 w-5 text-primary" />
                  AI Application Drafter
                </h3>
                <p className="text-sm text-muted-foreground mb-6">
                  Use your profile and the grant guidelines to generate starting drafts for key application sections.
                </p>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {sectionsToDraft.map((section) => (
                    <Button 
                      key={section.id} 
                      variant={draftResults[section.id] ? "default" : "outline"} 
                      className={`h-auto py-3 px-4 flex flex-col items-center justify-center gap-2 text-center shadow-sm ${draftResults[section.id] ? 'bg-primary border-primary hover:bg-primary/90' : 'hover:bg-primary/5 hover:text-primary hover:border-primary/30'}`}
                      onClick={() => handleDraftSection(section.id)}
                      disabled={activeDraft === section.id || !!draftResults[section.id]}
                    >
                      {activeDraft === section.id ? (
                        <Loader2Icon className="h-5 w-5 animate-spin" />
                      ) : draftResults[section.id] ? (
                        <CheckSquareIcon className="h-5 w-5" />
                      ) : (
                        <PenToolIcon className="h-5 w-5" />
                      )}
                      <span className="text-xs font-semibold leading-tight whitespace-normal">{section.label}</span>
                    </Button>
                  ))}
                </div>

                {/* Draft Results Accordion */}
                {Object.keys(draftResults).length > 0 && (
                  <div className="mt-8 space-y-4">
                    <h4 className="font-semibold text-foreground">Generated Drafts</h4>
                    <Accordion type="multiple" className="w-full">
                      {Object.entries(draftResults).map(([key, result]) => (
                        <AccordionItem key={key} value={key} className="border bg-card rounded-lg mb-3 shadow-sm px-4">
                          <AccordionTrigger className="hover:no-underline py-4">
                            <div className="flex items-center justify-between w-full pr-4">
                              <span className="font-semibold text-primary flex items-center gap-2">
                                <CheckIcon className="h-4 w-4" /> {result.title}
                              </span>
                              <Badge variant="secondary" className="text-xs font-mono">{result.wordCount} words</Badge>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent className="pb-4">
                            <div className="bg-muted/30 p-4 rounded-md border text-sm prose prose-sm max-w-none mb-4 whitespace-pre-wrap font-serif leading-relaxed text-foreground">
                              {result.content}
                            </div>
                            <div className="bg-blue-500/10 border border-blue-500/20 p-4 rounded-md">
                              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 mb-2 flex items-center gap-2">
                                <SparklesIcon className="h-3 w-3" /> AI Writing Tips
                              </h5>
                              <ul className="text-xs text-muted-foreground space-y-1 pl-4 list-disc">
                                {result.tips.map((tip: string, i: number) => <li key={i}>{tip}</li>)}
                              </ul>
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
