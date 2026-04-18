import { useState, useEffect } from "react";
import { REPORTS } from "@/lib/reports";
import { getApiKey, embedTexts, cosineSimilarity, chatCompletion, estimateCosts } from "@/lib/rag";
import { Loader2 } from "lucide-react";

type Results = {
  withoutRecords: string;
  withRecords: string;
  retrieved: { report: typeof REPORTS[0]; score: number }[];
  costs: { embeddingCost: number; answerCost: number; total: number };
} | null;

export default function Home() {
  const [question, setQuestion] = useState("Has 123 Main St been reported for illegal dumping before? Is it a repeat location?");
  const [isInitializing, setIsInitializing] = useState(true);
  const [reportEmbeddings, setReportEmbeddings] = useState<number[][]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<Results>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function initEmbeddings() {
      try {
        if (!getApiKey()) {
          setError("VITE_OPENAI_API_KEY is missing. Please set the OPENAI_API_KEY secret.");
          setIsInitializing(false);
          return;
        }
        
        const texts = REPORTS.map(r => `${r.id} - ${r.date} - ${r.location} - ${r.issue} - ${r.status}`);
        const embeddings = await embedTexts(texts);
        setReportEmbeddings(embeddings);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to initialize embeddings.";
        setError(message);
      } finally {
        setIsInitializing(false);
      }
    }
    
    initEmbeddings();
  }, []);

  const handleSearch = async () => {
    if (!question.trim() || isSearching) return;
    
    setIsSearching(true);
    setError(null);
    setResults(null);
    
    try {
      // 1. Embed question
      // Assuming 1 token roughly equals 4 chars, we'll estimate token count for the question
      const questionTokensEstimate = Math.ceil(question.length / 4); 
      const [questionEmbedding] = await embedTexts([question]);
      
      // 2. Compute similarity
      const scores = reportEmbeddings.map((emb, idx) => ({
        report: REPORTS[idx],
        score: cosineSimilarity(questionEmbedding, emb)
      }));
      
      // 3. Sort and take top 2
      scores.sort((a, b) => b.score - a.score);
      const top2 = scores.slice(0, 2);
      
      // 4. Chat without records
      const withoutRecordsSystemPrompt = "You are a San Jose 311 assistant.";
      
      // 5. Chat with records
      const reportsContext = top2.map(s => 
        `ID: ${s.report.id} | Date: ${s.report.date} | Location: ${s.report.location} | Issue: ${s.report.issue} | Status: ${s.report.status}`
      ).join("\n");
      
      const withRecordsSystemPrompt = `You are a San Jose 311 assistant. Answer using only the reports provided. Be specific about report IDs, dates, and status. If a location is mentioned in multiple reports, flag it as a repeat location.\n\nREPORTS:\n${reportsContext}`;
      
      const [withoutRes, withRes] = await Promise.all([
        chatCompletion(withoutRecordsSystemPrompt, question),
        chatCompletion(withRecordsSystemPrompt, question)
      ]);
      
      // 6. Calculate costs
      const totalEmbedTokens = questionTokensEstimate; // Pre-embedded reports aren't counted in this search click cost based on standard pattern
      const totalInputTokens = withoutRes.inputTokens + withRes.inputTokens;
      const totalOutputTokens = withoutRes.outputTokens + withRes.outputTokens;
      
      const costs = estimateCosts(totalEmbedTokens, totalInputTokens, totalOutputTokens);
      
      setResults({
        withoutRecords: withoutRes.text,
        withRecords: withRes.text,
        retrieved: top2,
        costs
      });
      
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An error occurred during search.";
      setError(message);
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col text-gray-900 font-sans">
      <header className="px-6 py-10 bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl font-bold text-primary mb-2">San Jose 311 Document Search</h1>
          <p className="text-gray-600 text-lg max-w-2xl">Ask questions about past reports — the AI answers from real records, not guesswork.</p>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full p-6 flex flex-col gap-8">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md">
            {error}
          </div>
        )}

        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="question" className="font-medium text-gray-700">Your question</label>
            <textarea 
              id="question"
              data-testid="input-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full min-h-[100px] p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all resize-y"
              placeholder="Type your question here..."
            />
          </div>
          
          <div className="flex items-center gap-4">
            <button 
              data-testid="button-search"
              onClick={handleSearch}
              disabled={isInitializing || isSearching || !question.trim() || reportEmbeddings.length === 0}
              className="bg-primary hover:bg-primary/90 text-white px-6 py-2.5 rounded-md font-medium transition-colors flex items-center justify-center min-w-[160px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isInitializing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Initializing...
                </>
              ) : isSearching ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Processing
                </>
              ) : (
                "Search Records"
              )}
            </button>
          </div>
        </section>

        {results && (
          <div className="flex flex-col gap-6 w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-6">
              
              {/* Left Panel */}
              <div data-testid="panel-without-records" className="flex flex-col h-full">
                <div className="bg-red-50 border border-red-200 rounded-xl overflow-hidden flex flex-col h-full">
                  <div className="bg-red-100/50 border-b border-red-200 px-4 py-3 flex flex-col gap-1">
                    <h2 className="font-bold text-red-900 text-sm">Without Records</h2>
                    <span className="text-xs text-red-700">AI answer from training only</span>
                  </div>
                  <div className="p-5 flex-1 text-gray-800 leading-relaxed whitespace-pre-wrap">
                    {results.withoutRecords}
                  </div>
                </div>
              </div>

              {/* Center Banner */}
              <div className="hidden lg:flex items-center justify-center px-4">
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-4 text-center max-w-[200px] text-sm font-medium shadow-sm">
                  Notice: the left panel guesses. The right panel knows. Same question, different information.
                </div>
              </div>
              
              <div className="lg:hidden bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3 text-center text-sm font-medium shadow-sm">
                Notice: the left panel guesses. The right panel knows. Same question, different information.
              </div>

              {/* Right Panel */}
              <div data-testid="panel-with-records" className="flex flex-col h-full">
                <div className="bg-green-50 border border-green-200 rounded-xl overflow-hidden flex flex-col h-full">
                  <div className="bg-green-100/50 border-b border-green-200 px-4 py-3 flex flex-col gap-1">
                    <h2 className="font-bold text-green-900 text-sm">With Records (RAG)</h2>
                    <span className="text-xs text-green-700">AI answer from your 311 database</span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col gap-6">
                    <div className="text-gray-800 leading-relaxed whitespace-pre-wrap">
                      {results.withRecords}
                    </div>
                    
                    <div className="flex flex-col gap-3 mt-auto pt-4 border-t border-green-200/50">
                      <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Retrieved Source Documents</h3>
                      {results.retrieved.map((item, idx) => (
                        <div key={idx} className="bg-white rounded-md border border-green-200 p-3 shadow-sm text-sm">
                          <p className="font-medium text-gray-800">
                            Retrieved: {item.report.id} — {item.report.date} — <span className="capitalize">{item.report.status}</span>
                          </p>
                          <p className="text-gray-600 mt-1">{item.report.issue} at {item.report.location}</p>
                          <p className="text-green-700 font-mono text-xs mt-2 bg-green-50 inline-block px-1.5 py-0.5 rounded">
                            Match score: {item.score.toFixed(2)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* Cost Display */}
            <div data-testid="cost-display" className="bg-white rounded-lg border border-gray-200 p-4 text-center font-mono text-xs text-gray-500 shadow-sm mt-4">
              Embedding cost: ~${results.costs.embeddingCost.toFixed(6)} | Answer cost: ~${results.costs.answerCost.toFixed(6)} | Total: ~${results.costs.total.toFixed(6)}
            </div>
          </div>
        )}
      </main>

      <footer className="mt-auto py-8 border-t border-gray-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 text-center">
          <p className="text-xs text-gray-400 uppercase tracking-widest font-medium">DEMO ONLY — Not an official City of San Jose service</p>
        </div>
      </footer>
    </div>
  );
}
