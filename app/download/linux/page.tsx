import Link from "next/link";

const releaseUrl = "https://github.com/brysoncoding/verityam-ai-assisant/releases/latest";

export default function LinuxDownloadPage() {
  return (
    <main style={{ minHeight: "100dvh", background: "#050607", color: "#e9fbff", fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", padding: "clamp(28px, 7vw, 88px) 22px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <Link href="/download" style={{ color: "#8ed8ff", textDecoration: "none", fontSize: 12 }}>← ECHO DOWNLOADS</Link>
        <p style={{ marginTop: 72, color: "#62cfff", fontSize: 11, fontWeight: 800, letterSpacing: ".16em" }}>ECHO ASSISTANT FOR LINUX</p>
        <h1 style={{ margin: "14px 0", fontSize: "clamp(38px, 7vw, 64px)", lineHeight: 1, letterSpacing: "-.05em" }}>ECHO on your desktop.</h1>
        <p style={{ maxWidth: 600, color: "rgba(210,235,245,.72)", fontSize: 16, lineHeight: 1.7 }}>
          Download the Linux desktop app for 64-bit systems. It opens ECHO Assistant in a dedicated window and connects to your ECHO account.
        </p>
        <a href={releaseUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", marginTop: 25, padding: "15px 20px", borderRadius: 10, background: "#62cfff", color: "#041015", textDecoration: "none", fontSize: 12, fontWeight: 900, letterSpacing: ".08em" }}>
          DOWNLOAD LINUX BUILD
        </a>
        <p style={{ color: "#78909b", fontSize: 12, lineHeight: 1.6 }}>Choose the AppImage for a portable download, or the .deb package for Debian and Ubuntu.</p>
        <section style={{ marginTop: 58, paddingTop: 28, borderTop: "1px solid rgba(98,207,255,.14)" }}>
          <h2 style={{ fontSize: 19 }}>Install the .deb</h2>
          <p style={{ color: "rgba(210,235,245,.68)", lineHeight: 1.7 }}>After downloading the package, open a terminal in your Downloads folder and run:</p>
          <pre style={{ overflowX: "auto", padding: 16, borderRadius: 10, background: "#101619", color: "#bdefff" }}>sudo apt install ./ECHO-Assistant-*.deb</pre>
          <h2 style={{ marginTop: 30, fontSize: 19 }}>Run the AppImage</h2>
          <p style={{ color: "rgba(210,235,245,.68)", lineHeight: 1.7 }}>Make the downloaded file executable in its file properties, then double-click it. If needed, use:</p>
          <pre style={{ overflowX: "auto", padding: 16, borderRadius: 10, background: "#101619", color: "#bdefff" }}>chmod +x ECHO-Assistant-*.AppImage<br />./ECHO-Assistant-*.AppImage</pre>
        </section>
        <p style={{ marginTop: 52, color: "#78909b", fontSize: 12 }}>ECHO’s Linux desktop app needs an internet connection. <Link href="/" style={{ color: "#8ed8ff" }}>Open ECHO in your browser</Link>.</p>
      </div>
    </main>
  );
}
