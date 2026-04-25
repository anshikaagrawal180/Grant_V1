import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Navbar } from "@/components/navbar";
import { RoleProvider } from "@/lib/role-context";

import SearchPage from "@/pages/search";
import GrantDetailPage from "@/pages/grant-detail";
import ApplicationWorkspacePage from "@/pages/application-workspace";
import AssessPage from "@/pages/assess";
import Chat from "@/pages/chat";
import Library from "@/pages/library";
import InboxPage from "@/pages/inbox";
import ReviewerDashboardPage from "@/pages/reviewer-dashboard";
import ReviewerWorkspacePage from "@/pages/reviewer-workspace";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <div className="flex flex-col min-h-[100dvh]">
      <Navbar />
      <main className="flex-1">
        <Switch>
          {/* Applicant routes */}
          <Route path="/" component={SearchPage} />
          <Route path="/grant/:oppId" component={GrantDetailPage} />
          <Route path="/assess/:oppId" component={AssessPage} />
          <Route path="/apply/:id" component={ApplicationWorkspacePage} />
          <Route path="/chat" component={Chat} />
          <Route path="/library" component={Library} />
          <Route path="/inbox" component={InboxPage} />
          {/* Reviewer routes */}
          <Route path="/reviewer" component={ReviewerDashboardPage} />
          <Route path="/reviewer/:id" component={ReviewerWorkspacePage} />
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RoleProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
        </RoleProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
