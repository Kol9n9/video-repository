const IPC = Object.freeze({
    SELECT_FOLDER: 'select-folder',
    GET_DEFAULT_PATH: 'get-default-path',
    FETCH_FORMATS: 'fetch-formats',
    START_DOWNLOAD: 'start-download',
    CANCEL_DOWNLOAD: 'cancel-download',
    DOWNLOAD_PROGRESS: 'download-progress',
    DOWNLOAD_STATUS: 'download-status',
});

module.exports = { IPC };