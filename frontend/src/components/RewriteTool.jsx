import React, { useState, useEffect } from 'react';
import { Button } from './ui/Button';
import {
    Loader2, RefreshCw, Copy, Download, Check, Wand2,
    FileText, Settings, KeyRound, CheckCircle2, XCircle
} from 'lucide-react';
import { rewriteText, generatePDF, setGroqKey } from '../services/api';

const STORAGE_KEY = 'groq_api_key';

export default function RewriteTool() {
    const [text, setText] = useState('');
    const [mode, setMode] = useState('academic');
    const [result, setResult] = useState('');
    const [loading, setLoading] = useState(false);
    const [pdfLoading, setPdfLoading] = useState(false);
    const [copied, setCopied] = useState(false);

    // Groq key state
    const [showKeyPanel, setShowKeyPanel] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [keyStatus, setKeyStatus] = useState(null); // null | 'saving' | 'saved' | 'error'
    const [keyMsg, setKeyMsg] = useState('');

    // On mount: auto-send stored key to backend
    useEffect(() => {
        const storedKey = localStorage.getItem(STORAGE_KEY);
        if (storedKey) {
            setApiKeyInput(storedKey);
            // Silently push stored key to backend (backend may have restarted)
            setGroqKey(storedKey).catch(() => {/* silent fail */ });
        }
    }, []);

    const handleSaveKey = async () => {
        const trimmed = apiKeyInput.trim();
        if (!trimmed || trimmed.length < 10) {
            setKeyStatus('error');
            setKeyMsg('Key looks too short. Please paste a valid Groq API key.');
            return;
        }
        setKeyStatus('saving');
        setKeyMsg('');
        try {
            await setGroqKey(trimmed);
            localStorage.setItem(STORAGE_KEY, trimmed);
            setKeyStatus('saved');
            setKeyMsg('Key saved & activated! Rewriting is now enabled.');
        } catch (err) {
            setKeyStatus('error');
            const detail = err.response?.data?.detail || err.message || 'Failed to update key.';
            setKeyMsg(detail);
        }
    };

    const handleRewrite = async () => {
        if (!text.trim()) return;
        setLoading(true);
        try {
            const data = await rewriteText(text, mode);
            setResult(data.rewritten_text);
        } catch (err) {
            console.error(err);
            const detail = err.response?.data?.detail || err.message;
            alert(`Rewrite failed: ${detail || 'Please check the backend connection.'}`);
        } finally {
            setLoading(false);
        }
    };

    const handleAIGenerate = async () => {
        if (!text.trim()) return;
        setLoading(true);
        try {
            const data = await rewriteText(text, 'comprehensive');
            setResult(data.rewritten_text);
        } catch (err) {
            console.error(err);
            alert('AI Generation failed.');
        } finally {
            setLoading(false);
        }
    };

    const handleDownloadPDF = async () => {
        if (!result) return;
        setPdfLoading(true);
        try {
            const blob = await generatePDF(result);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ai_generated_document.pdf';
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (err) {
            console.error('PDF download failed:', err);
            alert('Failed to download PDF.');
        } finally {
            setPdfLoading(false);
        }
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(result);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleDownloadDoc = () => {
        const header =
            "<html xmlns:o='urn:schemas-microsoft-com:office:office' " +
            "xmlns:w='urn:schemas-microsoft-com:office:word' " +
            "xmlns='http://www.w3.org/TR/REC-html40'>" +
            "<head><meta charset='utf-8'><title>Rewritten Text</title></head><body>";
        const footer = '</body></html>';
        const sourceHTML = header + `<p>${result.replace(/\n/g, '<br>')}</p>` + footer;
        const source = 'data:application/vnd.ms-word;charset=utf-8,' + encodeURIComponent(sourceHTML);
        const a = document.createElement('a');
        document.body.appendChild(a);
        a.href = source;
        a.download = 'rewritten_text.doc';
        a.click();
        document.body.removeChild(a);
    };

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mt-8">

            {/* Header with Settings Toggle */}
            <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900 flex items-center">
                    <RefreshCw className="w-5 h-5 mr-2 text-indigo-600" />
                    AI Smart Rewriter
                </h3>
                <button
                    onClick={() => setShowKeyPanel(prev => !prev)}
                    title="Groq API Key Settings"
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${showKeyPanel
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                            : 'border-gray-200 text-gray-500 hover:border-gray-300 hover:text-gray-700'
                        }`}
                >
                    <Settings className="w-4 h-4" />
                    Groq API Key
                </button>
            </div>

            {/* ── API Key Settings Panel ── */}
            {showKeyPanel && (
                <div className="mb-5 p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex items-center gap-2 mb-3">
                        <KeyRound className="w-4 h-4 text-indigo-600" />
                        <span className="text-sm font-semibold text-gray-700">
                            Groq API Key
                        </span>
                        <span className="text-xs text-gray-400">
                            (get yours free at <a href="https://console.groq.com" target="_blank" rel="noreferrer" className="text-indigo-500 hover:underline">console.groq.com</a>)
                        </span>
                    </div>

                    <div className="flex gap-2">
                        <input
                            type="password"
                            value={apiKeyInput}
                            onChange={e => { setApiKeyInput(e.target.value); setKeyStatus(null); setKeyMsg(''); }}
                            placeholder="gsk_..."
                            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-400 focus:outline-none bg-white font-mono"
                        />
                        <Button
                            onClick={handleSaveKey}
                            disabled={keyStatus === 'saving'}
                            size="sm"
                            className="shrink-0"
                        >
                            {keyStatus === 'saving' ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : 'Save Key'}
                        </Button>
                    </div>

                    {/* Status message */}
                    {keyStatus === 'saved' && (
                        <p className="mt-2 text-sm text-green-600 flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> {keyMsg}
                        </p>
                    )}
                    {keyStatus === 'error' && (
                        <p className="mt-2 text-sm text-red-600 flex items-center gap-1">
                            <XCircle className="w-4 h-4" /> {keyMsg}
                        </p>
                    )}
                    <p className="mt-2 text-xs text-gray-400">
                        Your key is saved locally in your browser and sent directly to the backend. It is never stored on any server.
                    </p>
                </div>
            )}

            {/* ── Main Rewrite Area ── */}
            <div className="flex flex-col gap-4">
                <textarea
                    className="w-full p-4 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent min-h-[150px]"
                    placeholder="Paste text here to rewrite..."
                    value={text}
                    onChange={e => setText(e.target.value)}
                />

                <div className="flex flex-wrap gap-4 items-center justify-between">
                    <div className="flex items-center gap-2">
                        <label className="text-sm font-medium text-gray-700">Mode:</label>
                        <select
                            className="p-2 border border-gray-200 rounded-md text-sm bg-gray-50"
                            value={mode}
                            onChange={e => setMode(e.target.value)}
                        >
                            <option value="academic">Academic / Technical (Remove Plagiarism)</option>
                            <option value="humanize">Humanize / Natural Flow</option>
                            <option value="fix">Fix Errors &amp; Logic</option>
                        </select>
                    </div>

                    <div className="flex gap-2">
                        <Button onClick={handleRewrite} disabled={loading || !text.trim()} variant="outline">
                            {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Rewrite
                        </Button>
                        <Button
                            onClick={handleAIGenerate}
                            disabled={loading || !text.trim()}
                            className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700"
                        >
                            {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wand2 className="w-4 h-4 mr-2" />}
                            AI Generate (Fix All)
                        </Button>
                    </div>
                </div>

                {result && (
                    <div className="mt-6 bg-indigo-50 rounded-lg p-6 border border-indigo-100 animate-in fade-in slide-in-from-bottom-4">
                        <div className="flex justify-between items-center mb-3">
                            <h4 className="text-sm font-bold text-indigo-900 uppercase">Rewritten Result</h4>
                            <div className="flex gap-2">
                                <button onClick={handleCopy} className="p-2 hover:bg-white rounded-md transition-colors text-indigo-600" title="Copy">
                                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                </button>
                                <button onClick={handleDownloadDoc} className="p-2 hover:bg-white rounded-md transition-colors text-indigo-600" title="Download Word Doc">
                                    <FileText className="w-4 h-4" />
                                </button>
                                <Button onClick={handleDownloadPDF} disabled={pdfLoading} size="sm" variant="outline" className="border-indigo-200 text-indigo-700 hover:bg-indigo-50">
                                    {pdfLoading ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Download className="w-3 h-3 mr-1" />}
                                    PDF
                                </Button>
                            </div>
                        </div>
                        <p className="text-gray-800 whitespace-pre-wrap leading-relaxed">{result}</p>
                    </div>
                )}
            </div>
        </div>
    );
}
