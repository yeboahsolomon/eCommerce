import { Metadata } from 'next';
import { getSite } from "@/lib/site-server";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSite();
  return {
    title: `Admin Portal Login | ${name}`,
    description: 'Restricted area. Authorized personnel only.',
  };
}

export default function AdminLoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {children}
    </div>
  );
}
