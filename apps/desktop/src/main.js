// Electron shell: starts the host, shows a small status window and a tray menu.
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, nativeImage, shell, Tray, utilityProcess } from "electron";
import { startHost } from "./host.js";

const trayDir = path.join(import.meta.dirname, "../assets/tray");
const mac = process.platform === "darwin";

let host;
let tray;
let window;
let quitting = false;

/** macOS gets a tintable glyph per state; Windows and Linux get the app's small icon. */
function trayImage(state) {
  if (mac) return nativeImage.createFromPath(path.join(trayDir, `${state}Template.png`));
  return nativeImage.createFromPath(path.join(trayDir, process.platform === "win32" ? "tray.ico" : "tray.png"));
}

function setTray(state) {
  const running = state === "running";
  if (!tray) tray = new Tray(trayImage(state));
  else tray.setImage(trayImage(state));
  tray.setToolTip(running ? `1stPlate is running at ${host.url}` : "1stPlate is starting");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: running ? "Open 1stPlate" : "Starting…", enabled: running, click: () => shell.openExternal(host.url) },
      { label: "Show window", click: showWindow },
      { type: "separator" },
      { label: "Quit 1stPlate", click: () => app.quit() },
    ]),
  );
}

function page(body) {
  return `data:text/html;charset=utf-8,${encodeURIComponent(
    `<body style="font: 15px system-ui; padding: 28px; color-scheme: light dark">${body}</body>`,
  )}`;
}

function showWindow() {
  if (window && !window.isDestroyed()) {
    window.show();
    window.focus();
    return;
  }
  window = new BrowserWindow({
    width: 420,
    height: 250,
    resizable: false,
    title: "1stPlate",
    autoHideMenuBar: true,
    // Linux takes the window icon from here; macOS and Windows use the app's own.
    icon: process.platform === "linux" ? path.join(trayDir, "tray.png") : undefined,
  });
  // The window only ever shows our own status page. Links open in the browser,
  // web links only: openExternal would otherwise launch any registered scheme.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  // Not every Linux desktop shows a tray, so there the window minimises
  // instead of closing and stays reachable.
  window.on("close", (event) => {
    if (quitting || process.platform !== "linux") return;
    event.preventDefault();
    window.minimize();
  });
  renderWindow();
}

function renderWindow() {
  if (!window || window.isDestroyed()) return;
  window.loadURL(
    host
      ? page(`<h2 style="margin: 0 0 8px">1stPlate is running</h2>
          <p>Open it in your browser:</p>
          <p><a href="${host.url}" target="_blank">${host.url}</a></p>
          <p style="opacity: .6; font-size: 13px">Quit this app to stop the server.</p>`)
      : page(`<h2 style="margin: 0 0 8px">Starting 1stPlate…</h2>
          <p style="opacity: .6">Getting the database ready. The first start takes a little longer.</p>`),
  );
}

// The user-data folder is named after productName by default. Keep it on the
// original lowercase name so renaming the product to "1stPlate" doesn't move
// anyone's data (Linux paths are case-sensitive). Must run before the lock.
app.setPath("userData", path.join(app.getPath("appData"), "1stplate"));

// Two copies would fight over the data folder and the port.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId("com.1stplate.desktop");
  app.on("second-instance", showWindow);

  app.whenReady().then(async () => {
    setTray("starting");
    showWindow();
    try {
      host = await startHost({
        dataDir: process.env.FIRSTPLATE_DATA_DIR ?? path.join(app.getPath("userData"), "data"),
        port: Number(process.env.FIRSTPLATE_PORT ?? 3210),
        host: process.env.FIRSTPLATE_HOST,
        // Packaged, the server and Postgres sit in the app's Resources folder.
        ...(app.isPackaged && {
          serverDir: path.join(process.resourcesPath, "server"),
          postgresDir: path.join(process.resourcesPath, "postgres"),
        }),
        fork: (script, options) => utilityProcess.fork(script, [], { ...options, stdio: "inherit" }),
      });
    } catch (error) {
      dialog.showErrorBox("1stPlate could not start", String(error?.message ?? error));
      app.exit(1);
      return;
    }
    console.log(`1stPlate is running at ${host.url} (database ${host.dbReadyMs} ms, total ${host.readyMs} ms)`);
    setTray("running");
    renderWindow();
    app.on("activate", showWindow);
  });

  // Closing the window leaves the server running in the tray.
  app.on("window-all-closed", () => {});

  // Stop the server and close the database cleanly before the process goes away.
  app.on("before-quit", async (event) => {
    if (quitting) return;
    quitting = true;
    if (!host) return;
    event.preventDefault();
    await host.stop().catch((error) => console.error(error));
    app.quit();
  });
}
