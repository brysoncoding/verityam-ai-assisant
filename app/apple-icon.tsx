import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", background: "linear-gradient(145deg, #101923, #05090e 58%, #020407)", borderRadius: 38, border: "3px solid #238acb" }}>
      <div style={{ position: "absolute", width: 132, height: 132, borderRadius: 999, border: "3px solid rgba(66,186,255,.55)", boxShadow: "0 0 35px rgba(0,140,255,.35)" }} />
      <div style={{ position: "absolute", top: 39, display: "flex", width: 88, height: 30, clipPath: "polygon(0 70%, 22% 0, 50% 50%, 78% 0, 100% 70%, 88% 100%, 12% 100%)", background: "linear-gradient(135deg,#f2fcff,#79a9c2,#d8f6ff)" }} />
      <div style={{ display: "flex", marginTop: 14, fontSize: 116, lineHeight: 1, fontWeight: 900, fontFamily: "Arial", color: "#8bdfff", textShadow: "0 0 22px rgba(22,143,255,.8)" }}>V</div>
      <div style={{ position: "absolute", right: 20, bottom: 36, width: 35, height: 27, borderRadius: 9, border: "3px solid #168fff", background: "#07121d", color: "#b9f1ff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, fontWeight: 800 }}>•••</div>
    </div>,
    { ...size }
  );
}