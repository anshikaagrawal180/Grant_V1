import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { apiBase } from "@/lib/api-base";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronRightIcon, ClipboardListIcon, AlertCircleIcon } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const STATUS_STYLE: Record<string, { label: string; className: string }> = {
  submitted:              { label: "Submitted",              className: "bg-blue-100 text-blue-800 border-blue-200" },
  scored:                 { label: "Pre-Scored",             className: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  under_review:           { label: "Under Review",           className: "bg-amber-100 text-amber-800 border-amber-200" },
  revision_required:      { label: "Revision Required",      className: "bg-orange-100 text-orange-800 border-orange-200" },
  approved:               { label: "Approved",               className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  approved_with_conditions: { label: "Approved w/ Conditions", className: "bg-teal-100 text-teal-800 border-teal-200" },
  rejected:               { label: "Rejected",               className: "bg-red-100 text-red-800 border-red-200" },
};

export default function ReviewerDashboardPage() {
  const { data: apps, isLoading, isError } = useQuery<any[]>({
    queryKey: ["reviewer-applications"],
    queryFn: async () => {
      const res = await fetch(`${apiBase()}/api/reviewer/applications`);
      if (!res.ok) throw new Error("Failed to load applications");
      return res.json();
    },
    refetchInterval: 15000,
  });

  return (
    <div className="min-h-screen bg-emerald-50/30">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-8">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm uppercase tracking-widest">
            <ClipboardListIcon className="w-4 h-4" /> Reviewer Dashboard
          </div>
          <h1 className="text-2xl font-bold">All Submitted Applications</h1>
          <p className="text-muted-foreground text-sm">Review, score, and make decisions on submitted grant applications.</p>
        </div>

        {isLoading && (
          <div className="space-y-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
          </div>
        )}

        {isError && (
          <div className="flex items-center gap-3 text-red-700 bg-red-50 border border-red-200 rounded-xl p-4">
            <AlertCircleIcon className="w-5 h-5 shrink-0" />
            Failed to load applications. Is the API server running?
          </div>
        )}

        {apps && apps.length === 0 && (
          <div className="text-center py-20 text-muted-foreground">
            <ClipboardListIcon className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p>No submitted applications yet.</p>
          </div>
        )}

        {apps && apps.length > 0 && (
          <div className="space-y-3">
            {apps.map((app: any) => {
              const statusInfo = STATUS_STYLE[app.applicationStatus] ?? { label: app.applicationStatus, className: "bg-gray-100 text-gray-800 border-gray-200" };
              const formData = (app.formData ?? {}) as Record<string, string>;
              return (
                <Card key={app.id} className="border shadow-sm hover:shadow-md transition-shadow">
                  <CardContent className="p-5 flex items-center justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold truncate">{formData.orgName || "Unnamed Organization"}</span>
                        <Badge variant="outline" className={`text-xs border ${statusInfo.className}`}>
                          {statusInfo.label}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground truncate">{app.grantTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        {app.agencyName} · Updated {formatDistanceToNow(new Date(app.updatedAt))} ago
                      </p>
                    </div>

                    {app.preScore !== null && app.preScore !== undefined && (
                      <div className="shrink-0 text-center">
                        <div className="text-2xl font-bold text-emerald-700">{app.preScore}</div>
                        <div className="text-xs text-muted-foreground">Score</div>
                      </div>
                    )}

                    <Link href={`/reviewer/${app.id}`}>
                      <Button size="sm" className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg">
                        Review <ChevronRightIcon className="w-4 h-4 ml-1" />
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
