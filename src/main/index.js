const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const { Downloader } = require('./downloader');
const { registerIpcHandlers } = require('./ipc');

let mainWindow = null;
let downloader = null;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 900,
        height: 800,
        title: 'Video Downloader',
        webPreferences: {
            preload: path.join(__dirname, '..', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    });

    mainWindow.loadFile(
        path.join(__dirname, '..', '..', 'renderer', 'index.html')
    );

    if (!app.isPackaged) mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    downloader = new Downloader();
    createWindow();
    registerIpcHandlers({ mainWindow, downloader });

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    downloader?.killAll();
    if (process.platform !== 'darwin') app.quit();
});