const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

/**
 * Safely send a message to the main window.
 * Checks that the window exists and hasn't been destroyed first.
 * This prevents the "Object has been destroyed" crash when clicking
 * menu items after the window has closed.
 */
function sendToWindow(channel) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel);
  }
}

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

  // When the window closes, clear the reference so sendToWindow()
  // doesn't try to use a destroyed object.
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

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
          click: () => sendToWindow('menu-open-audio')
        },
        {
          label: 'Open Timeline...',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendToWindow('menu-open-timeline')
        },
        { type: 'separator' },
        {
          label: 'Save Timeline',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendToWindow('menu-save-timeline')
        },
        {
          label: 'Save Timeline As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendToWindow('menu-save-timeline-as')
        },
        { type: 'separator' },
        {
          label: 'Export as HTML...',
          click: () => sendToWindow('menu-export-html')
        },
        { type: 'separator' },
        {
          label: 'Copy Audio to Project Folder',
          click: () => sendToWindow('menu-copy-audio-to-project')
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
          click: () => sendToWindow('edit-undo')
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: () => sendToWindow('edit-redo')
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
          click: () => sendToWindow('timeline-add-timepoint')
        },
        {
          label: 'Add Marker',
          accelerator: 'M',
          click: () => sendToWindow('timeline-add-marker')
        },
        {
          label: 'Delete Selected',
          accelerator: 'Backspace',
          click: () => sendToWindow('timeline-delete-selected')
        },
        { type: 'separator' },
        {
          label: 'Move Up a Level',
          accelerator: 'CmdOrCtrl+Up',
          click: () => sendToWindow('timeline-move-up')
        },
        {
          label: 'Move Down a Level',
          accelerator: 'CmdOrCtrl+Down',
          click: () => sendToWindow('timeline-move-down')
        },
        { type: 'separator' },
        {
          label: 'Group Selected',
          accelerator: 'CmdOrCtrl+G',
          click: () => sendToWindow('timeline-group')
        },
        { type: 'separator' },
        {
          label: 'Zoom In',
          accelerator: 'Plus',
          click: () => sendToWindow('timeline-zoom-in')
        },
        {
          label: 'Zoom Out',
          accelerator: '-',
          click: () => sendToWindow('timeline-zoom-out')
        },
        {
          label: 'Fit to Window',
          accelerator: 'CmdOrCtrl+0',
          click: () => sendToWindow('timeline-fit-window')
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

// Copy a file from src to dest without deleting the original
ipcMain.handle('fs:copyFile', async (event, src, dest) => {
  try {
    await fs.promises.copyFile(src, dest);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Get just the filename from a full path (e.g. "/foo/bar/song.mp3" → "song.mp3")
ipcMain.handle('path:basename', async (event, filePath) => {
  return path.basename(filePath);
});

// Get the directory portion of a path (e.g. "/foo/bar/song.mp3" → "/foo/bar")
ipcMain.handle('path:dirname', async (event, filePath) => {
  return path.dirname(filePath);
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
