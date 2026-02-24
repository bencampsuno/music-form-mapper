const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods to renderer
contextBridge.exposeInMainWorld('electronAPI', {
  // File dialogs
  openAudioDialog: () => ipcRenderer.invoke('dialog:openAudio'),
  openTimelineDialog: () => ipcRenderer.invoke('dialog:openTimeline'),
  saveTimelineDialog: (defaultName) => ipcRenderer.invoke('dialog:saveTimeline', defaultName),
  exportHtmlDialog: (defaultName) => ipcRenderer.invoke('dialog:exportHtml', defaultName),

  // File operations
  readFile: (filePath) => ipcRenderer.invoke('fs:readFile', filePath),
  writeFile: (filePath, data) => ipcRenderer.invoke('fs:writeFile', filePath, data),
  readAudioFile: (filePath) => ipcRenderer.invoke('fs:readAudioFile', filePath),
  resolvePath: (basePath, relativePath) => ipcRenderer.invoke('fs:resolvePath', basePath, relativePath),
  fileExists: (filePath) => ipcRenderer.invoke('fs:fileExists', filePath),
  // Copy a file without deleting the original
  copyFile: (src, dest) => ipcRenderer.invoke('fs:copyFile', src, dest),
  // Path helpers
  pathBasename: (filePath) => ipcRenderer.invoke('path:basename', filePath),
  pathDirname: (filePath) => ipcRenderer.invoke('path:dirname', filePath),

  // Menu event listeners
  onMenuOpenAudio: (callback) => ipcRenderer.on('menu-open-audio', callback),
  onMenuOpenTimeline: (callback) => ipcRenderer.on('menu-open-timeline', callback),
  onMenuSaveTimeline: (callback) => ipcRenderer.on('menu-save-timeline', callback),
  onMenuSaveTimelineAs: (callback) => ipcRenderer.on('menu-save-timeline-as', callback),
  onMenuExportHtml: (callback) => ipcRenderer.on('menu-export-html', callback),

  // Timeline event listeners
  onTimelineAddTimepoint: (callback) => ipcRenderer.on('timeline-add-timepoint', callback),
  onTimelineAddMarker: (callback) => ipcRenderer.on('timeline-add-marker', callback),
  onTimelineDeleteSelected: (callback) => ipcRenderer.on('timeline-delete-selected', callback),
  onTimelineMoveUp: (callback) => ipcRenderer.on('timeline-move-up', callback),
  onTimelineMoveDown: (callback) => ipcRenderer.on('timeline-move-down', callback),
  onTimelineGroup: (callback) => ipcRenderer.on('timeline-group', callback),
  onTimelineZoomIn: (callback) => ipcRenderer.on('timeline-zoom-in', callback),
  onTimelineZoomOut: (callback) => ipcRenderer.on('timeline-zoom-out', callback),
  onTimelineFitWindow: (callback) => ipcRenderer.on('timeline-fit-window', callback),

  // Edit event listeners
  onEditUndo: (callback) => ipcRenderer.on('edit-undo', callback),
  onEditRedo: (callback) => ipcRenderer.on('edit-redo', callback),

  // Copy audio to project folder
  onMenuCopyAudioToProject: (callback) => ipcRenderer.on('menu-copy-audio-to-project', callback)
});
