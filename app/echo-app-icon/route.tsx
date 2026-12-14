import { ImageResponse } from "next/og";

export const runtime = "edge";

export async function GET() {
  const size = 512;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(ellipse at 50% 45%, #092b61 0%, #031126 48%, #01040b 100%)" }}>
      <div style={{ position: "absolute", inset: "4%", borderRadius: "20%", border: "2px solid rgba(76,190,255,.45)", boxShadow: "0 0 30px rgba(0,115,255,.35), inset 0 0 35px rgba(0,115,255,.16)" }} />
      <div style={{ position: "absolute", width: "88%", height: "112%", top: "-6%", left: "6%", background: "linear-gradient(145deg,#e9fcff 0%,#64d7ff 23%,#087bff 58%,#063a9e 100%)", clipPath: "polygon(60% 0%, 17% 51%, 43% 51%, 31% 100%, 87% 39%, 60% 39%, 82% 0%)", filter: "drop-shadow(0 0 18px #168fff)" }} />
      <div style={{ position: "absolute", left: "5%", right: "5%", top: "40%", height: "21%", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg,#06101e,#01050c)", borderTop: "3px solid #8de7ff", borderBottom: "3px solid #8de7ff", boxShadow: "0 0 20px rgba(0,150,255,.55)" }}>
        <div style={{ display: "flex", color: "#edfaff", fontSize: size === 512 ? 91 : 32, fontWeight: 900, letterSpacing: size === 512 ? 7 : 2, lineHeight: 1, textShadow: "0 3px 0 #254a68, 0 0 14px #4dbdff" }}>ECHO</div>
      </div>
    </div>,
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=0, must-revalidate" } }
  );
}
