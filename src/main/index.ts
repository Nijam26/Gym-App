import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { app, BrowserWindow, dialog, Menu } from 'electron';
import { closeDatabase, openDatabase } from './database/connection';
import { registerIpcHandlers } from './ipc/register';

let mainWindow: BrowserWindow | null = null;

if (process.env.GYMFLOW_DATA_DIR) {
  const dataDirectory = resolve(process.env.GYMFLOW_DATA_DIR);
  mkdirSync(dataDirectory, { recursive: true });
  app.setPath('userData', dataDirectory);
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
}

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    title: 'GYMFlow',
    backgroundColor: '#111318',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged || process.env.GYMFLOW_DEVTOOLS === '1'
    }
  });

  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
    }
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    void window.loadURL(rendererUrl);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return window;
}

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    try {
      if (app.isPackaged) app.setAppUserModelId('com.gymflow.desktop');
      Menu.setApplicationMenu(null);
      const dataDirectory = app.getPath('userData');
      mkdirSync(dataDirectory, { recursive: true });
      const databasePath = process.env.GYMFLOW_DB_PATH
        ? resolve(process.env.GYMFLOW_DB_PATH)
        : join(dataDirectory, 'gymflow.db');
      openDatabase(databasePath);
      registerIpcHandlers(() => mainWindow);
      mainWindow = createMainWindow();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
      });
    } catch (error) {
      console.error('[gymflow] startup failed:', error);
      dialog.showErrorBox(
        'GYMFlow could not start',
        error instanceof Error ? error.message : 'The database could not be opened.'
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    try {
      closeDatabase();
    } catch (error) {
      console.error('[gymflow] failed to close database:', error);
    }
  });
}
