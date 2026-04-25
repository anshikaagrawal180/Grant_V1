import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiBase } from "@/lib/api-base";
import { sessionHeaders } from "@/lib/session";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InboxIcon, CheckCheckIcon, BellIcon } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Link } from "wouter";

const TYPE_STYLE: Record<string, { label: string; className: string }> = {
  request_info: { label: "Info Request",   className: "bg-amber-100 text-amber-800 border-amber-200" },
  decision:     { label: "Decision",        className: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  general:      { label: "General",         className: "bg-blue-100 text-blue-800 border-blue-200" },
};

export default function InboxPage() {
  const qc = useQueryClient();

  const { data: notifications, isLoading } = useQuery<any[]>({
    queryKey: ["notifications"],
    queryFn: async () => {
      const res = await fetch(`${apiBase()}/api/notifications`, { headers: sessionHeaders() });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const markReadMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${apiBase()}/api/notifications/${id}/read`, {
        method: "PATCH",
        headers: sessionHeaders(),
      });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const markAllMut = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${apiBase()}/api/notifications/read-all`, {
        method: "PATCH",
        headers: sessionHeaders(),
      });
      if (!res.ok) throw new Error("Failed");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });

  const unread = notifications?.filter(n => !n.isRead).length ?? 0;

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-primary font-semibold text-sm uppercase tracking-widest">
            <InboxIcon className="w-4 h-4" /> Inbox
          </div>
          <h1 className="text-2xl font-bold">Your Notifications</h1>
          {unread > 0 && (
            <p className="text-sm text-muted-foreground">{unread} unread message{unread !== 1 ? "s" : ""}</p>
          )}
        </div>
        {unread > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAllMut.mutate()}
            disabled={markAllMut.isPending}
          >
            <CheckCheckIcon className="w-4 h-4 mr-2" /> Mark all read
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      )}

      {!isLoading && (!notifications || notifications.length === 0) && (
        <div className="text-center py-20 text-muted-foreground">
          <BellIcon className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No notifications yet</p>
          <p className="text-sm">Reviewer messages and decisions will appear here.</p>
          <Link href="/">
            <Button variant="outline" className="mt-4">← Back to Portal</Button>
          </Link>
        </div>
      )}

      {notifications && notifications.length > 0 && (
        <div className="space-y-3">
          {notifications.map((n: any) => {
            const typeInfo = TYPE_STYLE[n.type] ?? { label: n.type, className: "bg-gray-100 text-gray-800 border-gray-200" };
            return (
              <Card
                key={n.id}
                className={`border shadow-sm transition-colors ${n.isRead ? "bg-background" : "bg-emerald-50/40 border-emerald-100"}`}
              >
                <CardContent className="p-4 flex items-start gap-4">
                  <div className={`mt-1 shrink-0 w-2 h-2 rounded-full ${n.isRead ? "bg-muted" : "bg-emerald-500"}`} />
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className={`text-xs border ${typeInfo.className}`}>
                        {typeInfo.label}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(n.createdAt))} ago
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed">{n.message}</p>
                  </div>
                  {!n.isRead && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => markReadMut.mutate(n.id)}
                      disabled={markReadMut.isPending}
                    >
                      Mark read
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
