"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";

const MIN_LENGTH = 5;

/** Shoppers ask, the seller answers, everyone sees the answer. */
export default function ProductQuestions({ productId }: { productId: string }) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [limit, setLimit] = useState(5);

  const { data, isFetching } = useQuery({
    queryKey: ["product-questions", productId, isAuthenticated, limit],
    queryFn: async () => {
      const res = await api.getProductQuestions(productId, { limit });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
  const questions = data?.questions ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["product-questions", productId] });

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return router.push(loginHref(`/product/${productId}`));
    setSending(true);
    const res = await api.askQuestion(productId, text.trim());
    setSending(false);
    if (!res.success) return toast.error(res.message || "Couldn't send your question");
    toast.success("Question sent. We will tell you when the seller answers.");
    setText("");
    void refresh();
  };

  const remove = async (id: string) => {
    const res = await api.deleteQuestion(id);
    if (res.success) void refresh();
    else toast.error(res.message || "Couldn't delete your question");
  };

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="border-b border-slate-200 px-6 py-4 bg-slate-50">
        <h3 className="font-bold text-slate-900 text-lg">Questions &amp; Answers</h3>
      </div>
      <div className="p-6 lg:p-8 space-y-6">
        <form onSubmit={ask} className="flex flex-col sm:flex-row gap-3">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            minLength={MIN_LENGTH}
            maxLength={500}
            required
            aria-label="Your question"
            placeholder="Ask the seller about this product"
            className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={sending || text.trim().length < MIN_LENGTH}
            className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" />} Ask
          </button>
        </form>

        {questions.length === 0 ? (
          <p className="text-sm text-slate-500">No questions have been answered yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {questions.map((q) => (
              <li key={q.id} className="py-4 first:pt-0 last:pb-0 text-sm space-y-2">
                <p className="text-slate-900 font-medium break-words">Q: {q.question}</p>
                {q.answer ? (
                  <p className="text-slate-600 whitespace-pre-line break-words">A: {q.answer}</p>
                ) : (
                  <p className="text-amber-700">Waiting for the seller. Only you can see this for now.</p>
                )}
                <p className="text-xs text-slate-400">
                  {q.isMine ? "You" : q.askedBy}, {new Date(q.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  {q.isMine && (
                    <button type="button" onClick={() => remove(q.id)} className="ml-3 text-red-600 hover:underline">Delete</button>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}

        {data && data.pagination.total > questions.length && limit < 50 && (
          <button type="button" disabled={isFetching} onClick={() => setLimit((n) => Math.min(50, n + 10))} className="text-sm font-semibold text-blue-600 hover:underline disabled:opacity-50">
            Show more questions
          </button>
        )}
      </div>
    </section>
  );
}
