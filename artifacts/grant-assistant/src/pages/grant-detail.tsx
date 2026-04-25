import { useParams, Link, useLocation } from "wouter";
import { 
  useGetGrantOpportunity, 
  getGetGrantOpportunityQueryKey,
  useListApplications,
  getListApplicationsQueryKey,
  useCreateApplication
} from "@workspace/api-client-react";
import { sessionHeaders } from "@/lib/session";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ArrowLeftIcon, BuildingIcon, CalendarIcon, BanknoteIcon, ArrowRightIcon, TargetIcon, LayersIcon, InfoIcon, FileTextIcon, SparklesIcon } from "lucide-react";
import DOMPurify from "dompurify";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

export default function GrantDetailPage() {
  const params = useParams();
  const oppId = params.oppId || "";
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error } = useGetGrantOpportunity(oppId, {
    query: {
      queryKey: getGetGrantOpportunityQueryKey(oppId),
      enabled: !!oppId
    }
  });

  const { data: applications = [], isError: appsError } = useListApplications({
    query: { queryKey: getListApplicationsQueryKey() },
    request: { headers: sessionHeaders() }
  });

  const createApplication = useCreateApplication({ request: { headers: sessionHeaders() } });

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-8 w-3/4" />
        <div className="grid md:grid-cols-3 gap-6 pt-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container mx-auto px-4 py-16 text-center max-w-xl">
        <h2 className="text-2xl font-bold mb-4">Grant Not Found</h2>
        <p className="text-muted-foreground mb-8">We couldn't load the details for this opportunity.</p>
        <Link href="/">
          <Button variant="outline">Back to Search</Button>
        </Link>
      </div>
    );
  }

  const formatCurrency = (amount: number | null | undefined) => {
    if (amount == null) return "N/A";
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return "N/A";
    // Handle "2026-04-23-00-00-00" format from Grants.gov
    const normalized = dateStr.replace(/^(\d{4})-(\d{2})-(\d{2})-.*$/, '$1-$2-$3');
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const synopsis = data.synopsis || {};

  const existingApp = applications.find(app => app.grantId === data.id);

  const handleStartApplication = () => {
    if (existingApp && !appsError) {
      navigate('/apply/' + existingApp.id);
    } else {
      createApplication.mutate({
        data: {
          grantId: data.id,
          grantTitle: data.opportunityTitle,
          agencyName: synopsis.agencyName || data.owningAgencyCode || ''
        }
      }, {
        onSuccess: (app) => {
          queryClient.invalidateQueries({ queryKey: getListApplicationsQueryKey() });
          navigate('/apply/' + app.id);
        },
        onError: (err: Error) => {
          toast({ title: "Could not start application", description: err.message, variant: "destructive" });
        }
      });
    }
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl animate-in fade-in duration-500 pb-24">
      <div className="mb-6">
        <Link href="/" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
          <ArrowLeftIcon className="h-4 w-4 mr-2" />
          Back to Results
        </Link>
      </div>

      <div className="flex flex-col gap-6">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="secondary" className="px-3 py-1 text-sm font-semibold rounded-md border-transparent bg-secondary/80 text-secondary-foreground">
              {data.opportunityNumber || "No Number"}
            </Badge>
            {data.cfdas?.map((cfda: any, i: number) => (
              <Badge key={i} variant="outline" className="px-3 py-1 text-sm font-medium bg-background">
                CFDA {cfda.cfdaNumber || "N/A"}
              </Badge>
            ))}
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight text-foreground">
            {data.opportunityTitle}
          </h1>
          <div className="flex items-center text-lg text-muted-foreground gap-2 font-medium">
            <BuildingIcon className="h-5 w-5 text-primary shrink-0" />
            <span>{synopsis.agencyName || data.owningAgencyCode || "Unknown Agency"}</span>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4 my-4">
          <Card className="bg-card/50 shadow-sm border-muted-foreground/20">
            <CardContent className="p-4 flex flex-col justify-center h-full">
              <div className="flex items-center gap-2 mb-2">
                <div className="p-2 bg-primary/10 rounded-md text-primary">
                  <CalendarIcon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">Timeline</h3>
              </div>
              <div className="space-y-1 mt-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Posted:</span>
                  <span className="font-medium text-foreground">{formatDate((synopsis as any).postingDateStr || (synopsis as any).postingDate)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Closes:</span>
                  <span className="font-medium text-foreground">{formatDate((synopsis as any).responseDateStr || (synopsis as any).responseDate)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/50 shadow-sm border-muted-foreground/20">
            <CardContent className="p-4 flex flex-col justify-center h-full">
              <div className="flex items-center gap-2 mb-2">
                <div className="p-2 bg-emerald-500/10 rounded-md text-emerald-600">
                  <BanknoteIcon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">Funding</h3>
              </div>
              <div className="space-y-1 mt-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Ceiling:</span>
                  <span className="font-medium text-foreground">{formatCurrency(synopsis.awardCeiling)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Est. Total:</span>
                  <span className="font-medium text-foreground">{formatCurrency(synopsis.estimatedFunding)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-primary text-primary-foreground shadow-md border-transparent overflow-hidden relative group">
            <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent opacity-50"></div>
            <CardContent className="p-6 flex flex-col items-center justify-center h-full text-center relative z-10 gap-3">
              <SparklesIcon className="h-8 w-8 mb-1 opacity-90" />
              <h3 className="font-bold text-lg mb-1">Check your fit first</h3>
              <p className="text-sm opacity-90">Fill out a quick profile and get an AI-powered match analysis before committing to the full application.</p>
              <Link href={`/assess/${data.id}`} className="w-full">
                <Button 
                  variant="secondary" 
                  className="w-full font-bold shadow-sm group-hover:shadow-md transition-all"
                >
                  <SparklesIcon className="mr-2 h-4 w-4" /> Assess My Fit
                </Button>
              </Link>
              <div className="w-full border-t border-white/20 pt-3">
                <Button 
                  variant="ghost"
                  size="sm"
                  className="w-full text-primary-foreground/80 hover:text-primary-foreground hover:bg-white/10 font-medium"
                  onClick={handleStartApplication}
                  disabled={createApplication.isPending}
                >
                  {createApplication.isPending ? (
                    "Setting up workspace..."
                  ) : existingApp ? (
                    <>Continue Full Application <ArrowRightIcon className="ml-2 h-3 w-3" /></>
                  ) : (
                    <>Skip to Full Application <ArrowRightIcon className="ml-2 h-3 w-3" /></>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          <div className="md:col-span-2 space-y-8">
            <section>
              <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <FileTextIcon className="h-6 w-6 text-muted-foreground" /> Description
              </h2>
              <div className="prose prose-sm md:prose-base max-w-none text-muted-foreground">
                {synopsis.synopsisDesc ? (
                  <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize((synopsis.synopsisDesc as string).replace(/\n/g, '<br/>')) }} />
                ) : (
                  <p className="italic">No description provided.</p>
                )}
              </div>
            </section>
          </div>

          <div className="space-y-6">
            <Card className="shadow-sm border-muted-foreground/20">
              <CardHeader className="pb-3 border-b bg-muted/20">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <LayersIcon className="h-4 w-4 text-primary" /> Eligibility
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {data.eligibilities && data.eligibilities.length > 0 ? (
                  <ul className="space-y-3">
                    {data.eligibilities.map((elig: any, i: number) => (
                      <li key={i} className="text-sm">
                        <span className="font-medium text-foreground block">{elig.eligibilityCode}</span>
                        <span className="text-muted-foreground text-xs leading-relaxed">{elig.eligibilityDesc}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No specific eligibility listed.</p>
                )}
                {synopsis.applicantEligibilityDesc && (
                  <div className="mt-4 pt-4 border-t text-sm text-muted-foreground">
                    <strong className="text-foreground block mb-1 text-xs uppercase tracking-wider">Additional Criteria</strong>
                    {synopsis.applicantEligibilityDesc}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="shadow-sm border-muted-foreground/20">
              <CardHeader className="pb-3 border-b bg-muted/20">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <InfoIcon className="h-4 w-4 text-primary" /> Contact Information
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3 text-sm">
                <div>
                  <strong className="block text-foreground text-xs uppercase tracking-wider mb-1">Email</strong>
                  {synopsis.agencyContactEmail ? (
                    <a href={`mailto:${synopsis.agencyContactEmail}`} className="text-primary hover:underline">
                      {synopsis.agencyContactEmail}
                    </a>
                  ) : "N/A"}
                </div>
                {synopsis.sendEmail && (
                  <div>
                    <strong className="block text-foreground text-xs uppercase tracking-wider mb-1">Help Desk</strong>
                    <a href={`mailto:${synopsis.sendEmail}`} className="text-primary hover:underline">
                      {synopsis.sendEmail}
                    </a>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

