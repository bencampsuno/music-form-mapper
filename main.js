const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 }
  });

  mainWindow.loadFile('index.html');

  // Open DevTools automatically in development
  mainWindow.webContents.openDevTools();

  // Build application menu
  const menuTemplate = [
    {
      label: 'Audio Timeliner',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Audio File...',
          accelerator: 'CmdOrCtrl+O',
          click: () => mainWindow.webContents.send('menu-open-audio')
        },
        {
          label: 'Open Timeline...',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => mainWindow.webContents.send('menu-open-timeline')
        },
        { type: 'separator' },
        {
          label: 'Save Timeline',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow.webContents.send('menu-save-timeline')
        },
        {
          label: 'Save Timeline As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => mainWindow.webContents.send('menu-save-timeline-as')
        },
        { type: 'separator' },
        {
          label: 'Export as HTML...',
          click: () => mainWindow.webContents.send('menu-export-html')
        },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => mainWindow.webContents.send('edit-undo')
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: () => mainWindow.webContents.send('edit-redo')
        },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Timeline',
      submenu: [
        {
          label: 'Add Timepoint',
          accelerator: 'Enter',
          click: () => mainWindow.webContents.send('timeline-add-timepoint')
        },
        {
          label: 'Add Marker',
          accelerator: 'M',
          click: () => mainWindow.webContents.send('timeline-add-marker')
        },
        {
          label: 'Delete Selected',
          accelerator: 'Backspace',
          click: () => mainWindow.webContents.send('timeline-delete-selected')
        },
        { type: 'separator' },
        {
          label: 'Move Up a Level',
          accelerator: 'CmdOrCtrl+Up',
          click: () => mainWindow.webContents.send('timeline-move-up')
        },
        {
          label: 'Move Down a Level',
          accelerator: 'CmdOrCtrl+Down',
          click: () => mainWindow.webContents.send('timeline-move-down')
        },
        { type: 'separator' },
        {
          label: 'Group Selected',
          accelerator: 'CmdOrCtrl+G',
          click: () => mainWindow.webContents.send('timeline-group')
        },
        { type: 'separator' },
        {
          label: 'Zoom In',
          accelerator: 'Plus',
          click: () => mainWindow.webContents.send('timeline-zoom-in')
        },
        {
          label: 'Zoom Out',
          accelerator: '-',
          click: () => mainWindow.webContents.send('timeline-zoom-out')
        },
        {
          label: 'Fit to Window',
          accelerator: 'CmdOrCtrl+0',
          click: () => mainWindow.webContents.send('timeline-fit-window')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);
}

// IPC handlers for file dialogs
ipcMain.handle('dialog:openAudio', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Audio Files', extensions: ['mp3', 'wav', 'aac', 'aiff', 'm4a', 'ogg', 'flac'] }
    ]
  });
  return result;
});

ipcMain.handle('dialog:openTimeline', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'All Timeline Files', extensions: ['atl', 'tim', 'json'] },
      { name: 'Audio Timeliner (.tim)', extensions: ['tim'] },
      { name: 'Timeline (.atl)', extensions: ['atl'] }
    ]
  });
  return result;
});

ipcMain.handle('dialog:saveTimeline', async (event, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'untitled.atl',
    filters: [
      { name: 'Timeline (.atl)', extensions: ['atl'] },
      { name: 'Audio Timeliner (.tim)', extensions: ['tim'] }
    ]
  });
  return result;
});

ipcMain.handle('dialog:exportHtml', async (event, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'timeline.html',
    filters: [
      { name: 'HTML Files', extensions: ['html'] }
    ]
  });
  return result;
});

ipcMain.handle('fs:readFile', async (event, filePath) => {
  try {
    const data = await fs.promises.readFile(filePath, 'utf-8');
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('fs:writeFile', async (event, filePath, data) => {
  try {
    await fs.promises.writeFile(filePath, data, 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('fs:resolvePath', async (event, basePath, relativePath) => {
  return path.resolve(path.dirname(basePath), relativePath);
});

ipcMain.handle('fs:fileExists', async (event, filePath) => {
  try {
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('fs:readAudioFile', async (event, filePath) => {
  try {
    const data = await fs.promises.readFile(filePath);
    return { success: true, data: data.buffer };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
