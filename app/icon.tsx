import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 50% 45%, #102b43 0%, #07111c 52%, #02060b 100%)" }}>
      <div style={{ position: "absolute", width: "82%", height: "82%", borderRadius: 42, border: "2px solid rgba(95,205,255,.2)", boxShadow: "0 0 70px rgba(0,145,255,.2)" }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 340, height: 430, background: "linear-gradient(145deg,#e6fbff 0%,#70dcff 22%,#168fff 58%,#063a9e 100%)", clipPath: "polygon(66% 0, 20% 56%, 47% 56%, 35% 100%, 88% 39%, 60% 39%)", filter: "drop-shadow(0 0 24px rgba(30,157,255,.8))" }} />
      </div>
      <div style={{ position: "absolute", top: 214, left: 28, right: 28, height: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg,rgba(4,12,22,.97),rgba(2,7,14,.98))", borderTop: "3px solid #8ce4ff", borderBottom: "3px solid #8ce4ff", boxShadow: "0 0 32px rgba(0,145,255,.3)" }}>
        <span style={{ color: "#dceef5", fontSize: 91, lineHeight: 1, fontWeight: 900, letterSpacing: 8, fontFamily: "Arial, sans-serif", textShadow: "0 3px 0 #29485d, 0 0 18px rgba(115,213,255,.5)" }}>ECHO</span>
      </div>
    </div>,
    { ...size }
  );
}