import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useSearchGrantsGov, useListApplications, getListApplicationsQueryKey } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchIcon, FilterIcon, CalendarIcon, BuildingIcon, FileTextIcon, ArrowRightIcon, ChevronRightIcon, StarIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sessionHeaders } from "@/lib/session";
import { formatDistanceToNow } from "date-fns";

interface LocalGrant {
  id: string;
  opportunityNumber: string;
  opportunityTitle: string;
  owningAgencyCode: string;
  oppStatus: string;
  synopsis: {
    agencyName: string;
    awardCeiling: number | null;
    awardFloor: number | null;
    estimatedFunding: number | null;
    responseDateStr: string;
    categories?: string[];
  };
}

export default function SearchPage() {
  const [, navigate] = useLocation();
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [status, setStatus] = useState("posted");

  const { data: localGrants = [], isLoading: localGrantsLoading } = useQuery<LocalGrant[]>({
    queryKey: ["local-grants"],
    queryFn: () => fetch("/api/grants-gov/local").then((r) => r.json()),
    staleTime: Infinity,
  });

  const searchMutation = useSearchGrantsGov();
  
  const { data: applications = [], isLoading: appsLoading } = useListApplications({
    query: { queryKey: getListApplicationsQueryKey() },
    request: { headers: sessionHeaders() }
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword), 500);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    searchMutation.mutate({
      data: {
        keyword: debouncedKeyword || undefined,
        oppStatuses: status,
        rows: 20
      }
    });
  }, [debouncedKeyword, status]);

  const isLoading = searchMutation.isPending;
  const results = searchMutation.data?.oppHits || [];
  const hitCount = searchMutation.data?.hitCount || 0;

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl animate-in fade-in duration-500 space-y-12">
      
      {/* My Applications Section */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <FileTextIcon className="w-6 h-6 text-primary" /> My Applications
        </h2>
        
        {appsLoading ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="min-w-[300px] shrink-0"><CardContent className="p-6"><Skeleton className="h-6 w-3/4 mb-4" /><Skeleton className="h-4 w-1/2" /></CardContent></Card>
            ))}
          </div>
        ) : applications.length === 0 ? (
          <Card className="bg-muted/20 border-dashed shadow-none">
            <CardContent className="p-8 flex flex-col items-center text-center space-y-3">
              <div className="p-3 bg-primary/10 rounded-full text-primary">
                <FileTextIcon className="w-6 h-6" />
              </div>
              <p className="text-foreground font-semibold">No applications yet</p>
              <p className="text-sm text-muted-foreground">Find a grant below to get started on your first application.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-4 snap-x">
            {applications.map((app) => (
              <Card key={app.id} className="min-w-[320px] max-w-[320px] shrink-0 snap-start flex flex-col hover:shadow-md hover:border-primary/30 transition-all cursor-pointer group" onClick={() => navigate(`/apply/${app.id}`)}>
                <CardContent className="p-5 flex flex-col flex-1 gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={app.applicationStatus === 'submitted' ? 'default' : app.applicationStatus === 'scored' ? 'secondary' : 'outline'} className={app.applicationStatus === 'submitted' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}>
                      {app.applicationStatus.toUpperCase()}
                    </Badge>
                    <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                      {formatDistanceToNow(new Date(app.updatedAt))} ago
                    </span>
                  </div>
                  <h3 className="font-bold line-clamp-2 group-hover:text-primary transition-colors" title={app.grantTitle}>{app.grantTitle}</h3>
                  <div className="text-sm text-muted-foreground flex items-center gap-1.5 line-clamp-1 mt-auto">
                    <BuildingIcon className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{app.agencyName}</span>
                  </div>
                  {app.applicationStatus === 'scored' && app.preScore != null && (
                    <div className="mt-2 text-sm font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-md self-start">
                      Score: {app.preScore}/100
                    </div>
                  )}
                  <div className="mt-3 pt-3 border-t flex items-center text-sm font-semibold text-primary opacity-80 group-hover:opacity-100 transition-opacity">
                    Continue <ArrowRightIcon className="w-4 h-4 ml-1" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Featured Local Grants Section */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <StarIcon className="w-6 h-6 text-amber-500" /> Featured Grants
        </h2>

        {localGrantsLoading ? (
          <div className="grid sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="shadow-sm">
                <CardContent className="p-5">
                  <Skeleton className="h-5 w-3/4 mb-3" />
                  <Skeleton className="h-4 w-full mb-2" />
                  <Skeleton className="h-4 w-1/2" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : localGrants.length === 0 ? null : (
          <div className="grid sm:grid-cols-3 gap-4">
            {localGrants.map((grant) => {
              const formatAward = (lo: number | null, hi: number | null) => {
                if (lo && hi) return `$${(lo / 1000).toFixed(0)}K – $${hi >= 1_000_000 ? (hi / 1_000_000).toFixed(0) + "M" : (hi / 1000).toFixed(0) + "K"}`;
                if (hi) return `Up to $${hi >= 1_000_000 ? (hi / 1_000_000).toFixed(0) + "M" : (hi / 1000).toFixed(0) + "K"}`;
                if (lo) return `From $${(lo / 1000).toFixed(0)}K`;
                return "Competitive";
              };
              return (
                <Link href={`/grant/${grant.id}`} key={grant.id}>
                  <Card className="h-full hover:border-amber-400/60 hover:shadow-md transition-all cursor-pointer group border-amber-200/50 bg-amber-50/30">
                    <CardContent className="p-5 flex flex-col h-full gap-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline" className="text-[10px] bg-amber-50 border-amber-300 text-amber-700 font-semibold">
                          LOCAL
                        </Badge>
                        {grant.synopsis.categories?.slice(0, 1).map((cat) => (
                          <Badge key={cat} variant="secondary" className="text-[10px]">{cat}</Badge>
                        ))}
                      </div>
                      <h3 className="font-bold leading-snug group-hover:text-amber-700 transition-colors line-clamp-2">
                        {grant.opportunityTitle}
                      </h3>
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground mt-auto">
                        <BuildingIcon className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                        <span className="truncate text-xs">{grant.synopsis.agencyName}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-amber-100">
                        <span className="font-semibold text-emerald-700">
                          {formatAward(grant.synopsis.awardFloor, grant.synopsis.awardCeiling)}
                        </span>
                        <span className="text-muted-foreground flex items-center gap-1">
                          <CalendarIcon className="w-3 h-3" />
                          {grant.synopsis.responseDateStr}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Find Grants Section */}
      <section className="space-y-6 bg-card border rounded-xl p-6 shadow-sm">
        <div className="flex flex-col space-y-2">
          <h2 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <SearchIcon className="w-6 h-6 text-primary" /> Find Grants
          </h2>
          <p className="text-muted-foreground max-w-2xl">
            Search federal opportunities to start a new application.
          </p>
        </div>

        <div className="flex flex-col md:flex-row gap-4 w-full">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search by keyword, CFDA, or opportunity number..."
              className="pl-10 h-12 text-base rounded-xl shadow-sm bg-background border-input"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-[180px] h-12 rounded-xl bg-background shadow-sm border-input font-medium">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="posted">Posted</SelectItem>
                <SelectItem value="forecasted">Forecasted</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
                <SelectItem value="posted|forecasted">All Active</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" className="h-12 w-12 rounded-xl shadow-sm border-input">
              <FilterIcon className="h-5 w-5 text-muted-foreground" />
            </Button>
          </div>
        </div>

        <div className="space-y-4 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold tracking-wider text-muted-foreground uppercase text-xs">
              Search Results {isLoading ? "" : `(${hitCount})`}
            </h3>
          </div>

          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="shadow-sm">
                  <CardHeader className="py-4">
                    <Skeleton className="h-6 w-3/4 mb-2" />
                    <Skeleton className="h-4 w-1/2" />
                  </CardHeader>
                </Card>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="text-center py-16 border rounded-xl bg-muted/20 border-dashed shadow-none">
              <p className="text-foreground font-semibold">No grant opportunities found</p>
              <p className="text-sm text-muted-foreground mt-1">Try adjusting your search terms or filters.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {results.map((opp, idx) => (
                <Link href={`/grant/${opp.id}`} key={opp.id}>
                  <Card className="hover:border-primary/40 transition-all hover:shadow-md cursor-pointer border-border overflow-hidden group animate-in slide-in-from-bottom-4 fade-in bg-background" style={{ animationDelay: `${idx * 50}ms`, animationFillMode: 'both' }}>
                    <CardContent className="p-6">
                      <div className="flex flex-col md:flex-row justify-between gap-4 md:items-start">
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <Badge variant={opp.oppStatus === 'forecasted' ? 'secondary' : 'default'} className="font-semibold text-xs rounded-md px-2 py-0.5">
                              {opp.oppStatus.toUpperCase()}
                            </Badge>
                            <span className="text-sm font-bold text-muted-foreground tracking-tight">
                              {opp.number}
                            </span>
                          </div>
                          <h3 className="text-lg font-bold leading-tight group-hover:text-primary transition-colors">
                            {opp.title}
                          </h3>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground font-medium pt-1">
                            <BuildingIcon className="h-4 w-4 shrink-0 text-primary/70" />
                            <span className="truncate">{opp.agency}</span>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 md:items-end text-sm shrink-0 min-w-[200px]">
                          <div className="flex items-center gap-3 text-muted-foreground bg-muted/40 px-3 py-2 rounded-lg border shadow-sm">
                            <CalendarIcon className="h-4 w-4 shrink-0 text-primary" />
                            <div className="flex flex-col">
                              <span className="text-[10px] uppercase font-bold text-muted-foreground/80 tracking-wider">Close Date</span>
                              <span className="font-semibold text-foreground">{opp.closeDate ? new Date(opp.closeDate).toLocaleDateString() : "Open"}</span>
                            </div>
                          </div>
                          {opp.cfdaList && opp.cfdaList.length > 0 && (
                            <div className="flex flex-wrap gap-1 md:justify-end mt-1">
                              {opp.cfdaList.map(cfda => (
                                <Badge key={cfda} variant="outline" className="text-xs bg-background font-medium border-muted-foreground/30">CFDA {cfda}</Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
