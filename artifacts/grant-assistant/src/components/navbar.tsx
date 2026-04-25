import { Link, useLocation } from "wouter";
import { SearchIcon, MessageSquareIcon, BookOpenIcon, LandmarkIcon, InboxIcon, ClipboardListIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRole } from "@/lib/role-context";
import { useQuery } from "@tanstack/react-query";
import { sessionHeaders } from "@/lib/session";
import { apiBase } from "@/lib/api-base";

export function Navbar() {
  const [location] = useLocation();
  const { role, setRole, isReviewer } = useRole();

  const { data: countData } = useQuery<{ count: number }>({
    queryKey: ["unread-count"],
    queryFn: async () => {
      const res = await fetch(`${apiBase()}/api/notifications/unread-count`, {
        headers: sessionHeaders(),
      });
      if (!res.ok) return { count: 0 };
      return res.json();
    },
    refetchInterval: 30000,
    enabled: !isReviewer,
  });

  const unreadCount = countData?.count ?? 0;

  const applicantNavItems = [
    { href: "/", label: "Portal", icon: LandmarkIcon },
    { href: "/chat", label: "Assistant", icon: MessageSquareIcon },
    { href: "/library", label: "Knowledge Base", icon: BookOpenIcon },
    { href: "/inbox", label: "Inbox", icon: InboxIcon, badge: unreadCount > 0 ? unreadCount : undefined },
  ];

  const reviewerNavItems = [
    { href: "/reviewer", label: "Dashboard", icon: ClipboardListIcon },
  ];

  const navItems = isReviewer ? reviewerNavItems : applicantNavItems;

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shadow-sm">
      <div className="container flex h-14 items-center mx-auto px-4 md:px-6 justify-between">
        <div className="flex items-center">
          <Link href={isReviewer ? "/reviewer" : "/"} className="mr-6 flex items-center space-x-2">
            <div className={cn("p-1.5 rounded-md text-white", isReviewer ? "bg-emerald-700" : "bg-primary")}>
              <LandmarkIcon className="h-5 w-5" />
            </div>
            <span className="hidden font-bold sm:inline-block">
              {isReviewer ? "GAMS Reviewer" : "Grant Admission Portal"}
            </span>
          </Link>
          <nav className="flex items-center space-x-1 text-sm font-medium">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative flex items-center space-x-2 px-3 py-2 rounded-md transition-colors hover:bg-accent hover:text-accent-foreground",
                    isActive ? "bg-accent/50 text-primary font-semibold" : "text-muted-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline-block">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Role Switcher — developer shortcut */}
        <div className="flex items-center gap-1 bg-muted rounded-lg p-1 text-xs font-semibold">
          <button
            onClick={() => setRole("applicant")}
            className={cn(
              "px-2.5 py-1 rounded-md transition-colors",
              role === "applicant"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Applicant
          </button>
          <button
            onClick={() => setRole("reviewer")}
            className={cn(
              "px-2.5 py-1 rounded-md transition-colors",
              role === "reviewer"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Reviewer
          </button>
        </div>
      </div>
    </header>
  );
}
