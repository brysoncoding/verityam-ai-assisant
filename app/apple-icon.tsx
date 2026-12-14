import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 45%, #102b43 0%, #07111c 52%, #02060b 100%)" }}>
      <div style={{ position: "absolute", width: 150, height: 150, borderRadius: 28, border: "2px solid rgba(95,205,255,.2)", boxShadow: "0 0 28px rgba(0,145,255,.2)" }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 120, height: 155, background: "linear-gradient(145deg,#e6fbff 0%,#70dcff 22%,#168fff 58%,#063a9e 100%)", clipPath: "polygon(66% 0, 20% 56%, 47% 56%, 35% 100%, 88% 39%, 60% 39%)", filter: "drop-shadow(0 0 12px rgba(30,157,255,.8))" }} />
      </div>
      <div style={{ position: "absolute", top: 76, left: 8, right: 8, height: 38, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg,rgba(4,12,22,.97),rgba(2,7,14,.98))", borderTop: "1.5px solid #8ce4ff", borderBottom: "1.5px solid #8ce4ff", boxShadow: "0 0 14px rgba(0,145,255,.3)" }}>
        <span style={{ color: "#dceef5", fontSize: 37, lineHeight: 1, fontWeight: 900, letterSpacing: 2, fontFamily: "Arial, sans-serif", textShadow: "0 1px 0 #29485d, 0 0 8px rgba(115,213,255,.5)" }}>ECHO</span>
      </div>
    </div>,
    { ...size }
  );
}