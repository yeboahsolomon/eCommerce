"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AnswerBox from "@/components/seller/AnswerBox";
import SellerList from "@/components/seller/SellerList";
import { api } from "@/lib/api";

type Filter = "waiting" | "all";

export default function SellerQuestionsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("waiting");
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["seller-questions", filter, page],
    queryFn: async () => {
      const res = await api.getSellerQuestions({ page, unanswered: filter === "waiting" });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
  });

  const answer = async (id: string, text: string) => {
    const res = await api.answerQuestion(id, text);
    if (!res.success) {
      toast.error(res.message || "Couldn't publish your answer");
      return false;
    }
    toast.success("Answer published");
    await queryClient.invalidateQueries({ queryKey: ["seller-questions"] });
    return true;
  };

  return (
    <SellerList<Filter>
      title="Questions"
      subtitle="Answer shoppers before they buy. Answers show on the product page."
      filters={[
        { value: "waiting", label: data?.unanswered ? `Waiting (${data.unanswered})` : "Waiting" },
        { value: "all", label: "All" },
      ]}
      filter={filter}
      onFilter={(f) => { setFilter(f); setPage(1); }}
      isLoading={isLoading}
      isError={isError}
      isEmpty={data?.questions.length === 0}
      emptyText={filter === "waiting" ? "No questions are waiting for an answer." : "Nobody has asked a question yet."}
      page={page}
      totalPages={data?.pagination.pages ?? 1}
      onPage={setPage}
    >
      {data?.questions.map((q) => (
        <li key={q.id} className="bg-white p-5 rounded-xl border border-slate-100 space-y-3">
          <div>
            <Link href={`/product/${q.product.slug}`} className="text-sm text-blue-600 hover:underline">{q.product.name}</Link>
            <p className="font-medium text-slate-900 break-words">{q.question}</p>
            <p className="text-xs text-slate-400">{q.user.firstName}, {new Date(q.createdAt).toLocaleDateString("en-GB")}</p>
          </div>
          <AnswerBox value={q.answer} label="Your answer" onSave={(text) => answer(q.id, text)} />
        </li>
      ))}
    </SellerList>
  );
}
