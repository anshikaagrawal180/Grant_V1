import { Link, useLocation } from "wouter";
import { SearchIcon, MessageSquareIcon, BookOpenIcon, LandmarkIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Navbar() {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "Find Grants", icon: SearchIcon },
    { href: "/chat", label: "RAG Assistant", icon: MessageSquareIcon },
    { href: "/library", label: "Knowledge Base", icon: BookOpenIcon },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shadow-sm">
      <div className="container flex h-14 items-center mx-auto px-4 md:px-6">
        <div className="mr-4 flex">
          <Link href="/" className="mr-6 flex items-center space-x-2">
            <div className="bg-primary text-primary-foreground p-1.5 rounded-md">
              <LandmarkIcon className="h-5 w-5" />
            </div>
            <span className="hidden font-bold sm:inline-block">
              Grant Application Assistant
            </span>
          </Link>
          <nav className="flex items-center space-x-1 text-sm font-medium">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center space-x-2 px-3 py-2 rounded-md transition-colors hover:bg-accent hover:text-accent-foreground",
                    isActive ? "bg-accent/50 text-primary font-semibold" : "text-muted-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline-block">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
}
