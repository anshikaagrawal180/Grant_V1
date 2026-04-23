import { useState } from "react";
import { Link } from "wouter";
import { 
  useListGrantDocuments, 
  useGetGrantStats, 
  useUploadGrantDocument,
  getListGrantDocumentsQueryKey,
  getGetGrantStatsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ArrowLeftIcon, FileTextIcon, DatabaseIcon, HashIcon, PlusIcon, FileUpIcon, Loader2Icon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";

export default function Library() {
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadText, setUploadText] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: stats, isLoading: statsLoading } = useGetGrantStats({
    query: { queryKey: getGetGrantStatsQueryKey() }
  });

  const { data: documents = [], isLoading: docsLoading } = useListGrantDocuments({
    query: { queryKey: getListGrantDocumentsQueryKey() }
  });

  const uploadMutation = useUploadGrantDocument();

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() || !uploadText.trim()) return;

    uploadMutation.mutate(
      { data: { title: uploadTitle.trim(), text: uploadText.trim() } },
      {
        onSuccess: () => {
          toast({
            title: "Document added",
            description: "Successfully processed and added to the knowledge base.",
          });
          setIsUploadOpen(false);
          setUploadTitle("");
          setUploadText("");
          queryClient.invalidateQueries({ queryKey: getListGrantDocumentsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetGrantStatsQueryKey() });
        },
        onError: (err: any) => {
          toast({
            title: "Upload failed",
            description: err?.message || "An error occurred while uploading.",
            variant: "destructive",
          });
        }
      }
    );
  };

  return (
    <div className="min-h-[100dvh] bg-background max-w-5xl mx-auto flex flex-col shadow-xl">
      {/* Header */}
      <header className="flex items-center justify-between p-4 sm:p-6 border-b bg-card sticky top-0 z-10">
        <div className="flex items-center gap-4">
          <Link href="/" className="inline-flex items-center justify-center rounded-full w-10 h-10 hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeftIcon className="w-5 h-5" />
            <span className="sr-only">Back to Chat</span>
          </Link>
          <div>
            <h1 className="font-semibold text-xl leading-tight">Knowledge Base</h1>
            <p className="text-sm text-muted-foreground hidden sm:block">Reference documents for the grant assistant</p>
          </div>
        </div>
        
        <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2 rounded-xl shadow-sm">
              <PlusIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Add Document</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[600px] gap-6">
            <form onSubmit={handleUpload}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-xl">
                  <FileUpIcon className="w-5 h-5 text-primary" />
                  Add to Knowledge Base
                </DialogTitle>
                <DialogDescription>
                  Paste guidelines, eligibility rules, or manuals here. The assistant will use this information to answer questions.
                </DialogDescription>
              </DialogHeader>
              
              <div className="grid gap-5 py-6">
                <div className="grid gap-2">
                  <Label htmlFor="title" className="font-medium">Document Title</Label>
                  <Input 
                    id="title" 
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="e.g. 2024 Community Grant Guidelines" 
                    className="rounded-lg"
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="text" className="font-medium">Content</Label>
                  <Textarea 
                    id="text" 
                    value={uploadText}
                    onChange={(e) => setUploadText(e.target.value)}
                    placeholder="Paste the full text of the document here..." 
                    className="min-h-[250px] rounded-lg resize-y"
                    required
                  />
                </div>
              </div>
              
              <div className="flex justify-end gap-3 border-t pt-4">
                <Button type="button" variant="outline" onClick={() => setIsUploadOpen(false)} className="rounded-lg">
                  Cancel
                </Button>
                <Button type="submit" disabled={uploadMutation.isPending || !uploadTitle.trim() || !uploadText.trim()} className="rounded-lg min-w-[120px]">
                  {uploadMutation.isPending ? (
                    <><Loader2Icon className="w-4 h-4 mr-2 animate-spin" /> Processing</>
                  ) : (
                    "Add Document"
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </header>

      <main className="flex-1 p-4 sm:p-6 space-y-8 overflow-y-auto">
        {/* Stats Section */}
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Overview</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="shadow-sm border-none bg-primary/5">
              <CardContent className="p-4 sm:p-6 flex flex-col gap-1">
                <div className="flex items-center text-primary mb-2">
                  <FileTextIcon className="w-5 h-5" />
                </div>
                {statsLoading ? <Skeleton className="h-8 w-12" /> : <span className="text-3xl font-bold tracking-tight">{stats?.documentCount || 0}</span>}
                <span className="text-xs font-medium text-muted-foreground">Documents</span>
              </CardContent>
            </Card>
            <Card className="shadow-sm border-none bg-blue-500/5">
              <CardContent className="p-4 sm:p-6 flex flex-col gap-1">
                <div className="flex items-center text-blue-600 mb-2">
                  <DatabaseIcon className="w-5 h-5" />
                </div>
                {statsLoading ? <Skeleton className="h-8 w-16" /> : <span className="text-3xl font-bold tracking-tight">{stats?.chunkCount || 0}</span>}
                <span className="text-xs font-medium text-muted-foreground">Data Chunks</span>
              </CardContent>
            </Card>
            <Card className="shadow-sm border-none bg-emerald-500/5 col-span-2 md:col-span-2">
              <CardContent className="p-4 sm:p-6 flex flex-col gap-1">
                <div className="flex items-center text-emerald-600 mb-2">
                  <HashIcon className="w-5 h-5" />
                </div>
                {statsLoading ? <Skeleton className="h-8 w-8" /> : <span className="text-3xl font-bold tracking-tight">{stats?.topicCount || 0}</span>}
                <span className="text-xs font-medium text-muted-foreground mb-1">Identified Topics</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {stats?.topics?.slice(0, 5).map((topic, i) => (
                    <span key={i} className="text-[10px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300 px-2 py-0.5 rounded-full truncate max-w-[120px]">
                      {topic}
                    </span>
                  ))}
                  {stats?.topics && stats.topics.length > 5 && (
                    <span className="text-[10px] font-medium bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                      +{stats.topics.length - 5} more
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Documents List */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Document Library</h2>
          </div>
          
          {docsLoading ? (
            <div className="grid gap-4">
              {[1, 2, 3].map(i => (
                <Card key={i} className="shadow-sm">
                  <CardContent className="p-5">
                    <Skeleton className="h-6 w-2/3 mb-3" />
                    <Skeleton className="h-4 w-full mb-2" />
                    <Skeleton className="h-4 w-4/5" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="text-center p-12 border-2 border-dashed rounded-2xl bg-muted/20">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center text-muted-foreground mx-auto mb-4">
                <FileTextIcon className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-semibold mb-2">No documents yet</h3>
              <p className="text-muted-foreground max-w-sm mx-auto mb-6">
                Add grant guidelines, instructions, or FAQs to help the assistant answer questions accurately.
              </p>
              <Button onClick={() => setIsUploadOpen(true)} className="rounded-xl shadow-sm">
                Add your first document
              </Button>
            </div>
          ) : (
            <div className="grid gap-4">
              {documents.map((doc) => (
                <Card key={doc.id} className="shadow-sm overflow-hidden hover:shadow-md transition-shadow group">
                  <CardContent className="p-0">
                    <div className="p-5">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-3">
                        <h3 className="font-semibold text-lg leading-tight group-hover:text-primary transition-colors">{doc.title}</h3>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground whitespace-nowrap">
                          <span className="flex items-center gap-1" title="Data chunks">
                            <DatabaseIcon className="w-3 h-3" /> {doc.chunkCount}
                          </span>
                          <span className="hidden sm:inline">&bull;</span>
                          <span className="flex items-center gap-1" title="Characters">
                            <FileTextIcon className="w-3 h-3" /> {(doc.charCount / 1000).toFixed(1)}k chars
                          </span>
                          <span className="hidden sm:inline">&bull;</span>
                          <span>{format(new Date(doc.createdAt), "MMM d, yyyy")}</span>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {doc.preview}
                      </p>
                    </div>
                    <div className="bg-muted/30 px-5 py-2.5 border-t text-xs font-mono text-muted-foreground flex justify-between items-center">
                      <span>ID: {doc.id.substring(0, 8)}...</span>
                      <span className="bg-background border px-2 py-0.5 rounded shadow-sm">Indexed</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}