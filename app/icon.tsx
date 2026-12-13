import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", background: "linear-gradient(145deg, #101923, #05090e 58%, #020407)", borderRadius: 112, border: "7px solid #238acb" }}>
      <div style={{ position: "absolute", width: 390, height: 390, borderRadius: 999, border: "6px solid rgba(66,186,255,.55)", boxShadow: "0 0 70px rgba(0,140,255,.35)" }} />
      <div style={{ position: "absolute", top: 105, display: "flex", width: 250, height: 86, clipPath: "polygon(0 70%, 22% 0, 50% 50%, 78% 0, 100% 70%, 88% 100%, 12% 100%)", background: "linear-gradient(135deg,#f2fcff,#79a9c2,#d8f6ff)" }} />
      <div style={{ display: "flex", marginTop: 35, fontSize: 330, lineHeight: 1, fontWeight: 900, fontFamily: "Arial", color: "#8bdfff", textShadow: "0 0 50px rgba(22,143,255,.8)" }}>V</div>
      <div style={{ position: "absolute", right: 60, bottom: 95, width: 100, height: 76, borderRadius: 22, border: "7px solid #168fff", background: "#07121d", color: "#b9f1ff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 48, fontWeight: 800 }}>•••</div>
    </div>,
    { ...size }
  );
}