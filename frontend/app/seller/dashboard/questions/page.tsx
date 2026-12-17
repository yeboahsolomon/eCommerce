"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MessageCircleQuestion } from "lucide-react";
import { toast } from "sonner";
import AnswerBox from "@/components/seller/AnswerBox";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import SellerList from "@/components/seller/SellerList";
import { FilterTabs, PageHeader, panelClass } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/date";
import { cn } from "@/lib/utils";

const FILTERS = ["waiting", "all"] as const;

export default function SellerQuestionsPage() {
  const refresh = useRefreshSeller();
  const filters = useUrlFilters();
  const { page } = filters;
  const filter = filters.oneOf("show", FILTERS);

  const query = useQuery({
    queryKey: ["seller-questions", filter, page],
    queryFn: () => unwrap(api.getSellerQuestions({ page, unanswered: filter === "waiting" })),
    placeholderData: keepPreviousData,
  });
  const { data } = query;

  const answer = async (id: string, text: string) => {
    const res = await api.answerQuestion(id, text);
    if (!res.success) {
      toast.error(res.message || "Couldn't publish your answer");
      return false;
    }
    toast.success("Answer published");
    await refresh();
    return true;
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Questions" description="Answer shoppers before they buy. Your answers show on the product page." />
      <FilterTabs
        label="Questions to show"
        options={[
          { value: "waiting", label: data?.unanswered ? `Waiting (${data.unanswered})` : "Waiting" },
          { value: "all", label: "All" },
        ]}
        value={filter}
        onChange={(show) => filters.set({ show: show === "waiting" ? undefined : show })}
      />
      <SellerList
        what="the questions"
        query={query}
        items={data?.questions}
        empty={{ icon: MessageCircleQuestion, title: filter === "waiting" ? "No questions are waiting" : "Nobody has asked a question yet" }}
        page={page}
        totalPages={data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(questions) => (
          <ul className="space-y-3">
            {questions.map((q) => (
              <li key={q.id} className={cn(panelClass, "space-y-3 p-5")}>
                <div>
                  <Link href={`/product/${q.product.slug}`} target="_blank" className="text-sm text-blue-700 hover:underline">{q.product.name}</Link>
                  <p className="break-words font-medium text-slate-900">{q.question}</p>
                  <p className="text-xs text-slate-600">{q.user.firstName}, {shortDate(q.createdAt)}</p>
                </div>
                <AnswerBox value={q.answer} label="Your answer" onSave={(text) => answer(q.id, text)} />
              </li>
            ))}
          </ul>
        )}
      </SellerList>
    </div>
  );
}
