const $ = (id) => document.getElementById(id);

export const els = {
    urlInput: $('url-input'),
    pasteBtn: $('paste-btn'),
    typeSegmented: $('type-segmented'),
    qualitySelect: $('quality-select'),
    browseBtn: $('browse-btn'),
    folderPathText: $('folder-path-text'),
    downloadBtn: $('download-btn'),
    cancelBtn: $('cancel-btn'),
    statusText: $('status-text'),
    percentText: $('percent-text'),
    progressFill: $('progress-fill'),
    metaSize: $('meta-size'),
    metaEta: $('meta-eta'),
    metaSpeed: $('meta-speed'),
};