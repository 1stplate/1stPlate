// Electron shell: starts the host, shows a small status window and a tray menu.
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, nativeImage, shell, Tray, utilityProcess } from "electron";
import { devResources, startHost } from "./host.js";

let host;
let tray;
let quitting = false;

function statusWindow(url) {
  const win = new BrowserWindow({ width: 420, height: 240, resizable: false, title: "1stplate" });
  const html = `<body style="font: 15px system-ui; padding: 28px; color-scheme: light dark">
    <h2 style="margin: 0 0 8px">1stplate is running</h2>
    <p>Open it in your browser:</p>
    <p><a href="${url}" target="_blank">${url}</a></p>
    <p style="opacity: .6; font-size: 13px">Quit this app to stop the server.</p>
  </body>`;
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    shell.openExternal(target);
    return { action: "deny" };
  });
}

app.whenReady().then(async () => {
  try {
    host = await startHost({
      dataDir: process.env.DATA_DIR ?? path.join(app.getPath("userData"), "data"),
      port: Number(process.env.PORT ?? 3210),
      host: process.env.HOST,
      resources: app.isPackaged ? process.resourcesPath : devResources,
      fork: (script, options) => utilityProcess.fork(script, [], { ...options, stdio: "inherit" }),
    });
  } catch (error) {
    dialog.showErrorBox("1stplate could not start", String(error?.message ?? error));
    app.exit(1);
    return;
  }
  console.log(`1stplate is running at ${host.url} (database ${host.dbReadyMs} ms, total ${host.readyMs} ms)`);

  // Placeholder tray: a text title on macOS. A real icon is needed for Windows and Linux.
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle("1stplate");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open 1stplate", click: () => shell.openExternal(host.url) },
      { type: "separator" },
      { label: "Quit", click: () => app.quit() },
    ]),
  );
  statusWindow(host.url);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) statusWindow(host.url);
  });
});

// Closing the window leaves the server running in the tray.
app.on("window-all-closed", () => {});

// Stop the server and close the database cleanly before the process goes away.
app.on("before-quit", async (event) => {
  if (quitting || !host) return;
  event.preventDefault();
  quitting = true;
  await host.stop().catch((error) => console.error(error));
  app.quit();
});
