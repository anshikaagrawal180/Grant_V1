import { useState, useEffect } from "react";
import { Link } from "wouter";
import { useSearchGrantsGov } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchIcon, FilterIcon, CalendarIcon, BuildingIcon, BanknoteIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function SearchPage() {
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [status, setStatus] = useState("posted");

  const searchMutation = useSearchGrantsGov();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword);
    }, 500);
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
    <div className="container mx-auto px-4 py-8 max-w-6xl animate-in fade-in duration-500">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col space-y-2 text-center items-center">
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl md:text-5xl">
            Find Federal Funding
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl">
            Search, discover, and assess your fit for federal grants in one place.
          </p>
        </div>

        <div className="flex flex-col md:flex-row gap-4 max-w-4xl mx-auto w-full">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search by keyword, CFDA, or opportunity number..."
              className="pl-10 h-12 text-base rounded-xl shadow-sm bg-background border-muted-foreground/20"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-[180px] h-12 rounded-xl bg-background border-muted-foreground/20 shadow-sm">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="posted">Posted</SelectItem>
                <SelectItem value="forecasted">Forecasted</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
                <SelectItem value="posted|forecasted">All Active</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" className="h-12 w-12 rounded-xl border-muted-foreground/20 shadow-sm">
              <FilterIcon className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-tight">
              Results {isLoading ? "" : `(${hitCount})`}
            </h2>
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
            <div className="text-center py-16 border rounded-xl bg-muted/20">
              <p className="text-muted-foreground font-medium">No grant opportunities found.</p>
              <p className="text-sm text-muted-foreground mt-1">Try adjusting your search terms or filters.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {results.map((opp, idx) => (
                <Link href={`/grant/${opp.id}`} key={opp.id}>
                  <Card className="hover:border-primary/50 transition-all hover:shadow-md cursor-pointer border-muted-foreground/20 overflow-hidden group animate-in slide-in-from-bottom-4 fade-in" style={{ animationDelay: `${idx * 50}ms`, animationFillMode: 'both' }}>
                    <CardContent className="p-6">
                      <div className="flex flex-col md:flex-row justify-between gap-4 md:items-start">
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <Badge variant={opp.oppStatus === 'forecasted' ? 'secondary' : 'default'} className="font-semibold text-xs rounded-md px-2 py-0.5">
                              {opp.oppStatus.toUpperCase()}
                            </Badge>
                            <span className="text-sm font-medium text-muted-foreground">
                              {opp.number}
                            </span>
                          </div>
                          <h3 className="text-lg font-bold leading-tight group-hover:text-primary transition-colors">
                            {opp.title}
                          </h3>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground pt-1">
                            <BuildingIcon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{opp.agency}</span>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 md:items-end text-sm shrink-0 min-w-[200px]">
                          <div className="flex items-center gap-2 text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-lg border">
                            <CalendarIcon className="h-4 w-4 shrink-0 text-primary" />
                            <div className="flex flex-col">
                              <span className="text-xs uppercase font-semibold text-muted-foreground/70">Close Date</span>
                              <span className="font-medium text-foreground">{opp.closeDate ? new Date(opp.closeDate).toLocaleDateString() : "Open"}</span>
                            </div>
                          </div>
                          {opp.cfdaList && opp.cfdaList.length > 0 && (
                            <div className="flex flex-wrap gap-1 md:justify-end mt-1">
                              {opp.cfdaList.map(cfda => (
                                <Badge key={cfda} variant="outline" className="text-xs bg-background">CFDA {cfda}</Badge>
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
      </div>
    </div>
  );
}
