import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Navbar } from "@/components/navbar";

import SearchPage from "@/pages/search";
import GrantDetailPage from "@/pages/grant-detail";
import ApplicationWorkspacePage from "@/pages/application-workspace";
import AssessPage from "@/pages/assess";
import Chat from "@/pages/chat";
import Library from "@/pages/library";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <div className="flex flex-col min-h-[100dvh]">
      <Navbar />
      <main className="flex-1">
        <Switch>
          <Route path="/" component={SearchPage} />
          <Route path="/grant/:oppId" component={GrantDetailPage} />
          <Route path="/assess/:oppId" component={AssessPage} />
          <Route path="/apply/:id" component={ApplicationWorkspacePage} />
          <Route path="/chat" component={Chat} />
          <Route path="/library" component={Library} />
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
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
