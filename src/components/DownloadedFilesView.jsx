// src/components/DownloadedFilesView.jsx
import React, { useState, useEffect } from 'react';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import { Capacitor } from '@capacitor/core';
import { Trash2, File, ExternalLink, ArrowLeft, RefreshCw, HardDrive } from 'lucide-react';
import { Card, PageHeader, Button, EmptyState, IS_NATIVE, SkeletonTable } from './CommonComponents';
import { confirmDialog } from './dialogs';
import { useTranslation } from 'react-i18next';
import PaperPdfReader from './PaperPdfReader';

export default function DownloadedFilesView({ onBack, setToast }) {
    const { t } = useTranslation();
    const [files, setFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [reading, setReading] = useState(null); // { title, bytes }

    const loadFiles = async () => {
        if (!Capacitor.isNativePlatform()) {
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            // Ensure the folder matches fileDownloader.js
            try {
                await Filesystem.mkdir({ path: 'NCHP_Downloads', directory: Directory.Documents, recursive: true });
            } catch (e) {
                // Ignore if it already exists
            }

            // Read from the correct directory
            const result = await Filesystem.readdir({
                path: 'NCHP_Downloads',
                directory: Directory.Documents
            });

            const fileDetails = await Promise.all(result.files.map(async (fileInfo) => {
                const name = fileInfo.name || fileInfo; 
                const stat = await Filesystem.stat({
                    path: `NCHP_Downloads/${name}`, 
                    directory: Directory.Documents 
                });
                return {
                    name: name,
                    uri: stat.uri,
                    size: stat.size,
                    mtime: stat.mtime
                };
            }));

            fileDetails.sort((a, b) => b.mtime - a.mtime);
            setFiles(fileDetails);
        } catch (error) {
            console.error("Error loading downloaded files:", error);
            if (error.message.includes('Folder does not exist')) {
                setFiles([]); // No files downloaded yet
            } else {
                setToast({ show: true, message: t('admin_pages.downloaded_files.load_failed', 'Failed to load files.'), type: "error" });
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadFiles();
    }, []);

    const formatBytes = (bytes, decimals = 2) => {
        if (!+bytes) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
    };

    const handleOpenFile = async (file) => {
        // PDFs open in the in-app Paper Mode reader (paper themes,
        // brightness, listen, bookmarks); other files go external.
        if (file.name.toLowerCase().endsWith('.pdf')) {
            try {
                const { data } = await Filesystem.readFile({ path: `NCHP_Downloads/${file.name}`, directory: Directory.Documents });
                const bin = atob(data);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                setReading({ title: file.name, bytes });
                return;
            } catch (error) {
                console.error('In-app reader failed, opening externally:', error);
            }
        }
        try {
            let mimeType = '*/*';
            const lowerName = file.name.toLowerCase();
            if (lowerName.endsWith('.apk')) mimeType = 'application/vnd.android.package-archive';
            else if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';
            else if (lowerName.endsWith('.xlsx')) mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
            else if (lowerName.endsWith('.png')) mimeType = 'image/png';
            else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg';

            await FileOpener.open({
                filePath: file.uri,
                contentType: mimeType,
                openWithDefault: true
            });
        } catch (error) {
            console.error("Error opening file:", error);
            setToast({ show: true, message: t('admin_pages.downloaded_files.open_failed', 'Failed to open file. Device might not support this file type.'), type: "error" });
        }
    };

    const handleDeleteFile = async (fileName) => {
        if (await confirmDialog(t('admin_pages.downloaded_files.confirm_delete', 'Are you sure you want to delete {{name}}?', { name: fileName }))) {
            try {
                // Delete from the correct directory
                await Filesystem.deleteFile({
                    path: `NCHP_Downloads/${fileName}`,
                    directory: Directory.Documents
                });
                setToast({ show: true, message: t('admin_pages.downloaded_files.deleted', 'File deleted successfully.'), type: "success" });
                loadFiles(); 
            } catch (error) {
                console.error("Error deleting file:", error);
                setToast({ show: true, message: t('admin_pages.downloaded_files.delete_failed', 'Failed to delete file.'), type: "error" });
            }
        }
    };

    if (!Capacitor.isNativePlatform()) {
        return (
            <div className="space-y-4">
                <Button variant="secondary" onClick={onBack} className="mb-4 flex items-center gap-2">
                    <ArrowLeft className="w-4 h-4" /> {t('admin_pages.downloaded_files.back', 'Back')}
                </Button>
                <Card>
                    <EmptyState message={t('admin_pages.downloaded_files.native_only', 'File management is only available on the Native App.')} />
                </Card>
            </div>
        );
    }

    return (
        <div className="space-y-4 pb-20">
            {reading && (
                <PaperPdfReader title={reading.title} bytes={reading.bytes} onClose={() => setReading(null)} />
            )}
            <div className={`flex items-center mb-4 ${IS_NATIVE ? 'justify-end' : 'justify-between'}`}>
                {!IS_NATIVE && (
                <Button variant="secondary" onClick={onBack} className="flex items-center gap-2">
                    <ArrowLeft className="w-4 h-4" /> {t('admin_pages.downloaded_files.back', 'Back')}
                </Button>
                )}
                <Button onClick={loadFiles} variant="secondary" className="flex items-center gap-2" disabled={loading}>
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> {t('admin_pages.downloaded_files.refresh', 'Refresh')}
                </Button>
            </div>

            <Card>
                {!IS_NATIVE && (
                <div className="px-3 pt-3 md:p-0">
                <PageHeader title={t('admin_pages.downloaded_files.title', 'Downloaded Files')} subtitle={t('admin_pages.downloaded_files.subtitle', 'Manage APK updates and downloaded reports')} />
                </div>
                )}
                
                <div className="p-3 md:p-4">
                    {loading ? (
                        <SkeletonTable />
                    ) : files.length === 0 ? (
                        <EmptyState message={t('admin_pages.downloaded_files.empty', 'No downloaded files found on this device.')} />
                    ) : (
                        <div className="space-y-3">
                            {files.map((file, index) => (
                                <div key={index} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors">
                                    <div className="flex items-start gap-3 overflow-hidden">
                                        <div className="p-2 bg-sky-100 text-sky-600 rounded-lg shrink-0">
                                            {file.name.toLowerCase().endsWith('.apk') ? <HardDrive className="w-6 h-6" /> : <File className="w-6 h-6" />}
                                        </div>
                                        <div className="min-w-0">
                                            <h4 className="font-semibold text-slate-800 text-sm truncate" title={file.name}>{file.name}</h4>
                                            <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                                                <span>{formatBytes(file.size)}</span>
                                                <span>&bull;</span>
                                                <span>{new Date(file.mtime).toLocaleDateString()} {new Date(file.mtime).toLocaleTimeString()}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 ms-2">
                                        <button 
                                            onClick={() => handleOpenFile(file)}
                                            className="p-2 text-sky-600 hover:bg-sky-100 rounded-md transition-colors"
                                            title={t('admin_pages.downloaded_files.open_file', 'Open File')}
                                        >
                                            <ExternalLink className="w-5 h-5" />
                                        </button>
                                        <button 
                                            onClick={() => handleDeleteFile(file.name)}
                                            className="p-2 text-red-500 hover:bg-red-50 rounded-md transition-colors"
                                            title={t('admin_pages.downloaded_files.delete_file', 'Delete File')}
                                        >
                                            <Trash2 className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </Card>
        </div>
    );
}