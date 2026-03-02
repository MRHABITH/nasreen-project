import React, { useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import {
    CloudUpload, FileText, CheckCircle, AlertCircle, GitCompare,
    Loader2, X, ShieldCheck, ArrowLeft, Sparkles, Settings, BookOpen, Quote, Library
} from 'lucide-react';
import { SmartSettings, checkText, uploadFile, compareFiles, pollStatus } from '../services/api';

type Mode = 'single' | 'compare';

const ACCEPTED = {
    'application/pdf': ['.pdf'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
    'text/plain': ['.txt'],
};

const DEFAULT_SETTINGS: SmartSettings = { skip_citations: false, skip_quotes: false, skip_bibliographies: false };

export default function CheckPage() {
    const [mode, setMode] = useState<Mode>('single');
    const [text, setText] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [isChecking, setIsChecking] = useState(false);
    const [progress, setProgress] = useState(0);
    const [progressMsg, setProgressMsg] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [showSettings, setShowSettings] = useState(false);
    const [settings, setSettings] = useState<SmartSettings>(DEFAULT_SETTINGS);
    const navigate = useNavigate();

    const toggleSetting = (k: keyof SmartSettings) =>
        setSettings(s => ({ ...s, [k]: !s[k] }));

    const pollUntilDone = async (taskId: string) => {
        for (let i = 0; i < 120; i++) {
            await new Promise(r => setTimeout(r, 1500));
            const s = await pollStatus(taskId);
            setProgress(s.progress);
            setProgressMsg(s.message);
            if (s.status === 'done') return;
            if (s.status === 'error') throw new Error(s.message || 'Analysis failed.');
        }
        throw new Error('Analysis timed out.');
    };

    const handleCheck = async () => {
        const empty = mode === 'single' ? (!text.trim() && !files.length) : files.length < 2;
        if (empty) return;
        setIsChecking(true); setError(null); setProgress(5); setProgressMsg('Uploading…');
        try {
            let taskId: string;
            if (mode === 'compare') {
                const r = await compareFiles(files[0], files[1]);
                taskId = r.task_id;
                setProgress(15);
                await pollUntilDone(taskId);
            } else if (files.length) {
                const r = await uploadFile(files[0], settings) as any;
                taskId = r.task_id;
            } else {
                const r = await checkText(text, settings) as any;
                taskId = r.task_id;
            }
            navigate(`/results/${taskId}`);
        } catch (e: any) {
            setError(e.response?.data?.detail || e.message || 'Analysis failed.');
        } finally {
            setIsChecking(false); setProgress(0);
        }
    };

    const onDrop = useCallback((accepted: File[]) => {
        setFiles(mode === 'compare' ? accepted.slice(0, 2) : accepted.slice(0, 1));
    }, [mode]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop, accept: ACCEPTED, multiple: mode === 'compare'
    });

    const canSubmit = mode === 'compare' ? files.length === 2 : (text.trim().length > 0 || files.length > 0);

    const SMART_TOGGLES = [
        { key: 'skip_citations' as const, label: 'Citations', desc: 'Skip (Author, Year) style references', icon: BookOpen, color: 'blue' },
        { key: 'skip_quotes' as const, label: 'Quotes', desc: 'Skip directly quoted passages', icon: Quote, color: 'purple' },
        { key: 'skip_bibliographies' as const, label: 'Bibliographies', desc: 'Skip reference list entries', icon: Library, color: 'indigo' },
    ];

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/30 to-purple-50/20">
            <nav className="glass border-b border-white/60 sticky top-0 z-40">
                <div className="container-app h-14 flex items-center justify-between">
                    <Link to="/" className="flex items-center gap-2 group">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center group-hover:scale-110 transition-transform shadow-md">
                            <ShieldCheck className="w-4 h-4 text-white" />
                        </div>
                        <span className="font-black text-gray-900">GoGenix<span className="text-gradient">-AI</span></span>
                    </Link>
                    <Link to="/" className="flex items-center gap-1 text-gray-500 hover:text-indigo-600 text-sm font-medium transition-colors">
                        <ArrowLeft className="w-4 h-4" /> Home
                    </Link>
                </div>
            </nav>

            <div className="container-app py-10 max-w-3xl mx-auto">
                {/* Header */}
                <div className="text-center mb-8 animate-fade-in-up">
                    <div className="inline-flex items-center gap-2 bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-semibold px-4 py-1.5 rounded-full mb-4">
                        <Sparkles className="w-3.5 h-3.5" /> 5-Layer AI + GoGenix LLM Detection
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-black text-gray-900 mb-2">Check for Plagiarism</h1>
                    <p className="text-gray-500">Paste text or upload a file get instant AI results with full report</p>
                </div>

                {/* Mode switcher */}
                <div className="animate-fade-in-up delay-100 flex gap-1 mb-6 bg-white border border-gray-100 rounded-2xl p-1.5 shadow-sm w-fit mx-auto">
                    {([['single', 'Single Document', CheckCircle], ['compare', 'Cross-Document', GitCompare]] as const).map(([m, label, Icon]) => (
                        <button key={m} onClick={() => { setMode(m); setFiles([]); setError(null); }}
                            className={`flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${mode === m ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}>
                            <Icon className="w-4 h-4" /> {label}
                        </button>
                    ))}
                </div>

                {/* Main card */}
                <div className="animate-fade-in-up delay-200 bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden">

                    {/* Text input */}
                    {mode === 'single' && (
                        <div className="p-6 border-b border-gray-50">
                            <label className="block text-sm font-semibold text-gray-700 mb-2">Paste Text</label>
                            <textarea rows={7}
                                className="w-full rounded-2xl border-2 border-gray-100 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50 p-4 text-sm text-gray-800 placeholder-gray-400 outline-none transition-all resize-none"
                                placeholder="Paste your text here… (minimum 50 characters recommended)"
                                value={text} onChange={e => setText(e.target.value)} />
                            {text.length > 0 && (
                                <p className="text-xs text-gray-400 mt-1 text-right">{text.length} chars · {text.trim().split(/\s+/).length} words</p>
                            )}
                        </div>
                    )}

                    {/* Drop zone */}
                    <div className="p-6">
                        <div {...getRootProps()} className={`relative border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 ${isDragActive ? 'border-indigo-400 bg-indigo-50 scale-[1.01]' : 'border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/30'}`}>
                            <input {...getInputProps()} />
                            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-all ${isDragActive ? 'bg-indigo-100 scale-110' : 'bg-slate-50'}`}>
                                <CloudUpload className={`w-8 h-8 transition-colors ${isDragActive ? 'text-indigo-500' : 'text-gray-300'}`} />
                            </div>
                            <p className="text-sm font-semibold text-gray-700 mb-1">
                                {isDragActive ? '✨ Drop here!' : mode === 'compare' ? 'Drop 2 files to compare' : 'Drag & drop, or click to browse'}
                            </p>
                            <p className="text-xs text-gray-400">PDF · DOCX · TXT · Up to 200k words</p>
                        </div>

                        {/* File chips */}
                        {files.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-4">
                                {files.map((f, i) => (
                                    <div key={i} className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 text-sm font-medium text-indigo-700 animate-scale-in">
                                        <FileText className="w-3.5 h-3.5 shrink-0" />
                                        <span className="max-w-[160px] truncate">{f.name}</span>
                                        <span className="text-indigo-400 text-xs">({(f.size / 1024).toFixed(0)}KB)</span>
                                        <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="hover:text-red-500 transition-colors"><X className="w-3.5 h-3.5" /></button>
                                    </div>
                                ))}
                                {mode === 'compare' && files.length === 1 && (
                                    <div className="flex items-center gap-2 border-2 border-dashed border-gray-200 rounded-xl px-4 py-2 text-xs text-gray-400">+ Drop second file</div>
                                )}
                            </div>
                        )}

                        {/* Smart Settings */}
                        {mode === 'single' && (
                            <div className="mt-4">
                                <button onClick={() => setShowSettings(s => !s)}
                                    className={`flex items-center gap-2 text-xs font-semibold px-4 py-2 rounded-xl border transition-all duration-200 ${showSettings ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'border-gray-200 text-gray-500 hover:border-indigo-200 hover:text-indigo-600'}`}>
                                    <Settings className="w-3.5 h-3.5" /> Smart Exclusions
                                    <span className={`ml-1 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black ${Object.values(settings).some(Boolean) ? 'bg-indigo-500 text-white' : 'bg-gray-200 text-gray-500'}`}>
                                        {Object.values(settings).filter(Boolean).length || '·'}
                                    </span>
                                </button>

                                {showSettings && (
                                    <div className="mt-3 p-4 bg-slate-50 rounded-2xl border border-gray-100 animate-scale-in">
                                        <p className="text-xs text-gray-400 mb-3 font-medium">Skip these sentence types from plagiarism analysis (they won't affect your score)</p>
                                        <div className="space-y-2">
                                            {SMART_TOGGLES.map(({ key, label, desc, icon: Icon, color }) => (
                                                <div key={key} className="flex items-center justify-between bg-white rounded-xl px-4 py-3 border border-gray-100">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-8 h-8 rounded-lg bg-${color}-50 flex items-center justify-center text-${color}-500`}>
                                                            <Icon className="w-4 h-4" />
                                                        </div>
                                                        <div>
                                                            <p className="text-sm font-semibold text-gray-800">{label}</p>
                                                            <p className="text-xs text-gray-400">{desc}</p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        onClick={() => toggleSetting(key)}
                                                        className={`relative w-10 h-5.5 rounded-full transition-all duration-300 ${settings[key] ? 'bg-indigo-600' : 'bg-gray-200'}`}
                                                        style={{ height: '22px' }}
                                                    >
                                                        <span className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 bg-white rounded-full shadow transition-transform duration-300 ${settings[key] ? 'translate-x-4.5' : 'translate-x-0'}`}
                                                            style={{ width: '18px', height: '18px', transform: settings[key] ? 'translateX(18px)' : 'translateX(0)' }} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Progress */}
                        {isChecking && (
                            <div className="mt-5 space-y-2">
                                <div className="flex justify-between text-xs font-medium text-gray-500">
                                    <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />{progressMsg || 'Analyzing…'}</span>
                                    <span>{progress}%</span>
                                </div>
                                <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                                    <div className="h-2 rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500"
                                        style={{ width: `${progress}%` }} />
                                </div>
                            </div>
                        )}

                        {/* Error */}
                        {error && (
                            <div className="mt-4 flex items-center gap-2 bg-red-50 border border-red-100 rounded-2xl p-4 text-sm text-red-700 animate-scale-in">
                                <AlertCircle className="w-5 h-5 shrink-0" />
                                <div><p className="font-semibold">Analysis Failed</p><p className="text-xs mt-0.5 text-red-500">{error}</p></div>
                            </div>
                        )}

                        {/* Submit */}
                        <div className="mt-6 flex flex-col sm:flex-row justify-between items-center gap-4">
                            <p className="text-xs text-gray-400">
                                {mode === 'compare' ? '⬆ Upload 2 docs to compare' : '📄 Text or file — cite-free analysis'}
                            </p>
                            <button onClick={handleCheck} disabled={isChecking || !canSubmit}
                                className={`flex items-center gap-2 font-bold px-10 py-3.5 rounded-2xl text-sm transition-all duration-200 shadow-lg ${isChecking || !canSubmit ? 'bg-gray-100 text-gray-400 cursor-not-allowed shadow-none' : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-indigo-200 hover:shadow-indigo-300 hover:scale-[1.03] active:scale-95'}`}>
                                {isChecking ? <><Loader2 className="w-4 h-4 animate-spin" />Analyzing…</> : <><CheckCircle className="w-4 h-4" />{mode === 'compare' ? 'Compare Docs' : 'Analyze Now'}</>}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Pills */}
                <div className="animate-fade-in delay-400 flex flex-wrap justify-center gap-3 mt-6 text-xs text-gray-400 font-medium">
                    {['🔒 100% private', '⚡ 5-layer AI', '📄 PDF report', '✂️ Smart exclusions', '🤖 GoGenix-AI rewrite'].map(t => (
                        <span key={t} className="bg-white border border-gray-100 rounded-full px-3 py-1.5 shadow-sm">{t}</span>
                    ))}
                </div>
            </div>
        </div>
    );
}
