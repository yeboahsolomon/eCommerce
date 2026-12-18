import type { Metadata } from "next";
import { getSite } from "@/lib/site-server";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSite();
  return {
    title: `All categories | ${name}`,
    description: `Every category on ${name}, from phones and fashion to groceries and home.`,
    alternates: { canonical: "/categories" },
  };
}

export default function CategoriesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
