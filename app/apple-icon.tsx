import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 42%, #102b43 0%, #07111c 48%, #02060b 100%)" }}>
      <div style={{ position: "absolute", width: 148, height: 148, borderRadius: 999, border: "2px solid rgba(72,190,255,.27)", boxShadow: "0 0 30px rgba(0,145,255,.2), inset 0 0 25px rgba(0,145,255,.08)" }} />
      <div style={{ position: "absolute", top: 23, left: 70, width: 40, height: 82, background: "linear-gradient(180deg,#d9f8ff,#39baff 48%,#0872df)", clipPath: "polygon(58% 0, 100% 0, 70% 39%, 100% 39%, 20% 100%, 42% 54%, 8% 54%)", filter: "drop-shadow(0 0 9px rgba(38,169,255,.85))" }} />
      <div style={{ position: "absolute", bottom: 36, display: "flex", alignItems: "center", justifyContent: "center", padding: "7px 10px", borderRadius: 10, border: "1px solid rgba(111,211,255,.55)", background: "linear-gradient(180deg,rgba(8,25,40,.96),rgba(3,10,17,.98))", boxShadow: "0 0 15px rgba(0,145,255,.25)" }}>
        <span style={{ color: "#e8f9ff", fontSize: 33, lineHeight: 1, fontWeight: 900, letterSpacing: 2, fontFamily: "Arial, sans-serif", textShadow: "0 0 8px rgba(60,183,255,.55)" }}>ECHO</span>
      </div>
    </div>,
    { ...size }
  );
}