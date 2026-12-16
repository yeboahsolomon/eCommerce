import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

const SIZES = ["192", "512"];

export const dynamicParams = false;
export const generateStaticParams = () => SIZES.map((size) => ({ size }));

/** The logo mark as a PNG, drawn from the site name so it follows a rename. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
          background: "#2563eb", color: "white", fontSize: size * 0.55, fontWeight: 700,
        }}
      >
        {SITE.logoLetter}
      </div>
    ),
    { width: size, height: size },
  );
}
