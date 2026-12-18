import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `All categories | ${SITE.name}`,
  description: `Every category on ${SITE.name}, from phones and fashion to groceries and home.`,
  alternates: { canonical: "/categories" },
};

export default function CategoriesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
