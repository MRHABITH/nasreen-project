/// <reference types="vite/client" />
import axios from 'axios';

const envUrl = import.meta.env.VITE_API_URL;
const API_URL = (envUrl && envUrl.trim() !== '') ? envUrl : 'http://localhost:8000';
const api = axios.create({ baseURL: API_URL });

export interface SmartSettings {
    skip_citations: boolean;
    skip_quotes: boolean;
    skip_bibliographies: boolean;
}

// ── Status / results ─────────────────────────────────────────────────────────
export const pollStatus = async (taskId: string) =>
    (await api.get(`/api/status/${taskId}`)).data as { task_id: string; status: string; progress: number; message: string };

export const getResults = async (taskId: string) =>
    (await api.get(`/api/results/${taskId}`)).data;

export const getFileInfo = async (taskId: string) =>
    (await api.get(`/api/file-info/${taskId}`)).data as { task_id: string; file_format: string };

export const downloadReport = async (taskId: string): Promise<Blob> =>
    (await api.get(`/api/download-report/${taskId}`, { responseType: 'blob' })).data;

// ── Async analysis ────────────────────────────────────────────────────────────
export const analyzeText = async (text: string, sources?: string[]) => {
    const fd = new FormData();
    fd.append('text', text);
    sources?.forEach(s => fd.append('sources', s));
    return (await api.post('/api/analyze', fd)).data as { task_id: string; status: string };
};

export const analyzeFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return (await api.post('/api/analyze-file', fd)).data as { task_id: string; status: string };
};

export const compareFiles = async (fileA: File, fileB: File) => {
    const fd = new FormData();
    fd.append('file_a', fileA); fd.append('file_b', fileB);
    return (await api.post('/api/compare', fd)).data as { task_id: string; status: string };
};

// ── Smart-exclusion sync endpoints ────────────────────────────────────────────
export const checkText = async (text: string, settings?: SmartSettings, sources?: string[]) => {
    const fd = new FormData();
    fd.append('text', text);
    sources?.forEach(s => fd.append('sources', s));
    if (settings) {
        fd.append('skip_citations', String(settings.skip_citations));
        fd.append('skip_quotes', String(settings.skip_quotes));
        fd.append('skip_bibliographies', String(settings.skip_bibliographies));
    }
    return (await api.post('/api/check-text', fd)).data as { task_id: string; result: any };
};

export const uploadFile = async (file: File, settings?: SmartSettings) => {
    const fd = new FormData();
    fd.append('file', file);
    if (settings) {
        fd.append('skip_citations', String(settings.skip_citations));
        fd.append('skip_quotes', String(settings.skip_quotes));
        fd.append('skip_bibliographies', String(settings.skip_bibliographies));
    }
    return (await api.post('/api/upload-file', fd)).data as { task_id: string; result: any; file_format: string };
};

// ── Groq rewrite ─────────────────────────────────────────────────────────────
export const rewriteFlagged = async (taskId: string) =>
    (await api.post('/api/rewrite-flagged', { task_id: taskId })).data as { rewrites: Record<string, string>; count?: number };

export const rewriteFull = async (taskId: string, mode: string = 'academic') =>
    (await api.post('/api/rewrite-full', { task_id: taskId, mode })).data as {
        rewritten_text: string; cached: boolean; file_format: string;
    };

// ── Downloads ─────────────────────────────────────────────────────────────────
const triggerDownload = (url: string) => {
    const a = document.createElement('a');
    a.href = `${API_URL}${url}`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
};

/** Download in the SAME format as the originally uploaded file */
export const downloadOriginalFormat = (taskId: string, mode: string) =>
    triggerDownload(`/api/download-original-format/${taskId}?mode=${mode}`);

export const downloadCleanPDF = (taskId: string, mode: string) =>
    triggerDownload(`/api/download-clean-pdf/${taskId}?mode=${mode}`);
export const downloadCleanDOCX = (taskId: string, mode: string) =>
    triggerDownload(`/api/download-clean-docx/${taskId}?mode=${mode}`);
export const downloadCleanTXT = (taskId: string, mode: string) =>
    triggerDownload(`/api/download-clean-txt/${taskId}?mode=${mode}`);

// ── Other ─────────────────────────────────────────────────────────────────────
export const rewriteText = async (text: string, mode: string) =>
    (await api.post('/api/rewrite', { text, mode })).data as { rewritten_text: string };

export const setGroqKey = async (apiKey: string) =>
    (await api.post('/api/set-groq-key', { api_key: apiKey })).data;

export const generatePDF = async (text: string): Promise<Blob> =>
    (await api.post('/api/generate-pdf', { text, mode: 'academic' }, { responseType: 'blob' })).data;

export default api;
