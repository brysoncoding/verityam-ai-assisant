import { ImageResponse } from "next/og";

export const runtime = "edge";

export async function GET() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 40%, #10243a 0%, #050b14 60%, #01040a 100%)" }}>
      <svg width="512" height="512" viewBox="0 0 512 512" style={{ position: "absolute", inset: 0 }}>
        <defs>
          <linearGradient id="bolt" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e6fbff" />
            <stop offset=".24" stopColor="#70dcff" />
            <stop offset=".62" stopColor="#168fff" />
            <stop offset="1" stopColor="#063a9e" />
          </linearGradient>
          <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".42" stopColor="#b9d6e5" />
            <stop offset=".75" stopColor="#547b96" />
            <stop offset="1" stopColor="#eafaff" />
          </linearGradient>
        </defs>
        <rect x="24" y="24" width="464" height="464" rx="90" fill="none" stroke="#5fcfff" strokeOpacity=".25" strokeWidth="3" />
        <path d="M302 32 105 285h119l-24 195 207-285H286z" fill="#168fff" opacity=".35" />
        <path d="M302 32 105 285h119l-24 195 207-285H286z" fill="url(#bolt)" stroke="#b9f1ff" strokeWidth="8" strokeLinejoin="round" />
        <path d="M58 211h396v111H58z" fill="#030912" stroke="#8ce4ff" strokeWidth="4" />
        <path d="M70 202h372M70 331h372" stroke="#a4eaff" strokeWidth="2" opacity=".7" />
        <text x="256" y="295" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="91" fontWeight="900" letterSpacing="7" fill="url(#steel)" stroke="#142d40" strokeWidth="2" paintOrder="stroke">ECHO</text>
      </svg>
    </div>,
    { width: 512, height: 512 },
    { headers: { "Cache-Control": "public, max-age=0, must-revalidate" } }
  );
}
