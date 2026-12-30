const { app, BrowserWindow, shell } = require("electron");

const appUrl = process.env.ECHO_APP_URL || "https://verityam-ai-assisant.vercel.app";
const appOrigin = new URL(appUrl).origin;

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      shell.openExternal(parsed.toString());
    }
  } catch {
    // Ignore malformed links.
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 560,
    title: "ECHO Assistant",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin !== appOrigin) openExternal(url);
    else window.loadURL(url);
    return { action: "deny" };
  });

  window.loadURL(appUrl);
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
