import { ImageResponse } from "next/og";
import { getSite } from "@/lib/site-server";

// Every icon of the site, drawn to match the logos on the pages. The shop's
// letter comes from the site name, so it follows a rename.
// Tab icons have rounded corners; phones round the home screen ones themselves.
const ADMIN = "linear-gradient(135deg, #4ade80, #059669)";
const SELLER = "#172554";
const ICONS: Record<string, { size: number; color?: string; store?: boolean; rounded?: boolean }> = {
  "192": { size: 192 },
  "512": { size: 512 },
  tab: { size: 96, rounded: true },
  "admin-192": { size: 192, color: ADMIN, store: true },
  "admin-tab": { size: 96, color: ADMIN, store: true, rounded: true },
  "seller-192": { size: 192, color: SELLER, store: true },
  "seller-tab": { size: 96, color: SELLER, store: true, rounded: true },
};

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(ICONS).map((size) => ({ size }));

/** The storefront from the admin sidebar's logo (lucide "store"). */
function StoreGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5" />
      <path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244" />
      <path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05" />
    </svg>
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { logoLetter } = await getSite();
  const { size, color = "#2563eb", store, rounded } = ICONS[(await params).size];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
          background: color,
          borderRadius: rounded ? size * 0.22 : 0,
          color: "white", fontSize: size * (rounded ? 0.75 : 0.55),
          // The built-in font has no bold, so thicken the letter: it must read at 16 pixels
          WebkitTextStroke: `${size * 0.03}px white`,
        }}
      >
        {store ? <StoreGlyph size={size * (rounded ? 0.74 : 0.56)} /> : logoLetter}
      </div>
    ),
    { width: size, height: size },
  );
}
