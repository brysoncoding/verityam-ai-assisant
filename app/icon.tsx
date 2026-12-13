import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 42%, #102b43 0%, #07111c 48%, #02060b 100%)" }}>
      <div style={{ position: "absolute", width: 420, height: 420, borderRadius: 999, border: "3px solid rgba(72,190,255,.24)", boxShadow: "0 0 85px rgba(0,145,255,.2), inset 0 0 65px rgba(0,145,255,.08)" }} />
      <div style={{ position: "absolute", width: 370, height: 370, borderRadius: 999, border: "2px solid rgba(124,222,255,.12)" }} />
      <div style={{ position: "absolute", top: 75, left: 203, width: 105, height: 220, background: "linear-gradient(180deg,#d9f8ff,#39baff 48%,#0872df)", clipPath: "polygon(58% 0, 100% 0, 70% 39%, 100% 39%, 20% 100%, 42% 54%, 8% 54%)", filter: "drop-shadow(0 0 22px rgba(38,169,255,.85))" }} />
      <div style={{ position: "absolute", bottom: 108, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px 28px", borderRadius: 24, border: "2px solid rgba(111,211,255,.52)", background: "linear-gradient(180deg,rgba(8,25,40,.96),rgba(3,10,17,.98))", boxShadow: "0 0 36px rgba(0,145,255,.28)" }}>
        <span style={{ color: "#e8f9ff", fontSize: 86, lineHeight: 1, fontWeight: 900, letterSpacing: 12, fontFamily: "Arial, sans-serif", textShadow: "0 0 20px rgba(60,183,255,.55)" }}>ECHO</span>
      </div>
      <div style={{ position: "absolute", bottom: 76, color: "#69cfff", fontSize: 15, fontWeight: 800, letterSpacing: 9, fontFamily: "Arial, sans-serif" }}>AI ASSISTANT</div>
    </div>,
    { ...size }
  );
}