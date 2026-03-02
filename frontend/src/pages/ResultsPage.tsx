import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
    getResults, downloadReport, rewriteFlagged,
    rewriteFull, downloadOriginalFormat, downloadCleanPDF, downloadCleanDOCX, downloadCleanTXT,
    setGroqKey, getFileInfo,
} from '../services/api';
import { Doughnut } from 'react-chartjs-2';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import {
    AlertTriangle, CheckCircle, Download, ArrowLeft, Loader2,
    Type, AlignLeft, AlertCircle, Layers, FileText, Thermometer,
    ShieldCheck, Star, Wand2, Sparkles, BookOpen, Copy,
    FileDown, FileType2, ChevronDown, Eye, PenLine,
    GraduationCap, User, Wrench, Zap, Key,
    MapPin, Hash, ChevronRight, Info, X,
} from 'lucide-react';
import SimilarityHeatmap from '../components/SimilarityHeatmap';
import ScoreBreakdown from '../components/ScoreBreakdown';

ChartJS.register(ArcElement, Tooltip, Legend);

// ── Types ─────────────────────────────────────────────────────────────────────
type Tab = 'overview' | 'errors' | 'heatmap' | 'chunks' | 'breakdown';

const TYPE_META: Record<string, { label: string; color: string; bg: string; dot: string; border: string }> = {
    IDENTICAL: { label: 'Identical', color: 'text-red-700', bg: 'bg-red-50', dot: 'bg-red-500', border: 'border-red-300' },
    MINOR_CHANGE: { label: 'Minor change', color: 'text-orange-700', bg: 'bg-orange-50', dot: 'bg-orange-400', border: 'border-orange-300' },
    PARAPHRASED: { label: 'Paraphrased', color: 'text-yellow-700', bg: 'bg-yellow-50', dot: 'bg-yellow-400', border: 'border-yellow-300' },
    UNIQUE: { label: 'Unique', color: 'text-green-700', bg: 'bg-green-50', dot: 'bg-green-500', border: 'border-green-300' },
    EXCLUDED: { label: 'Excluded', color: 'text-gray-500', bg: 'bg-gray-50', dot: 'bg-gray-400', border: 'border-gray-200' },
};

const REWRITE_MODES = [
    { id: 'academic', icon: GraduationCap, label: 'Academic', desc: 'Formal academic tone', color: 'indigo' },
    { id: 'humanize', icon: User, label: 'Humanize', desc: 'Natural, fluid style', color: 'purple' },
    { id: 'fix', icon: Wrench, label: 'Fix Grammar', desc: 'Correct errors only', color: 'blue' },
    { id: 'comprehensive', icon: Zap, label: 'Comprehensive', desc: 'Full edit + plagiarism removal', color: 'violet' },
];

const FMT_LABEL: Record<string, { icon: string; label: string }> = {
    pdf: { icon: '📄', label: 'PDF' },
    docx: { icon: '📝', label: 'Word DOCX' },
    txt: { icon: '📃', label: 'TXT' },
    text: { icon: '📃', label: 'TXT' },
};

// ── Sub-components ────────────────────────────────────────────────────────────

function TypeBreakdownBar({ breakdown }: { breakdown: any }) {
    if (!breakdown) return null;
    const { identical = 0, minor_change = 0, paraphrased = 0, unique = 0 } = breakdown;
    const rows = [
        { label: 'Identical', val: identical, dot: 'bg-red-500', bar: 'bg-red-500' },
        { label: 'Minor changes', val: minor_change, dot: 'bg-orange-400', bar: 'bg-orange-400' },
        { label: 'Paraphrased', val: paraphrased, dot: 'bg-yellow-400', bar: 'bg-yellow-400' },
        { label: 'Unique text', val: unique, dot: 'bg-green-500', bar: 'bg-green-500' },
    ];
    return (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-100 shadow-sm p-4 sm:p-5">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Plagiarism Type Breakdown</p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                {rows.map(({ label, val, dot, bar }) => (
                    <div key={label} className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                        <span className="text-xs text-gray-600 truncate flex-1">{label}</span>
                        <span className="text-xs font-bold text-gray-800 w-10 text-right shrink-0">{val > 0 && val < 0.5 ? '<1' : val.toFixed(1)}%</span>
                        <div className="w-12 sm:w-20 bg-gray-100 rounded-full h-1.5 overflow-hidden shrink-0">
                            <div className={`h-1.5 ${bar} rounded-full transition-all duration-700`} style={{ width: `${val}%` }} />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ── Detailed Error Report panel ── */
function ErrorDetailPanel({ sentences }: { sentences: any[] }) {
    const flagged = sentences.filter(s => (s.final_score ?? 0) >= 20);
    const [expanded, setExpanded] = useState<number | null>(null);

    if (flagged.length === 0) return (
        <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
            <div className="w-16 h-16 rounded-2xl bg-green-50 flex items-center justify-center">
                <CheckCircle className="w-8 h-8 text-green-500" />
            </div>
            <p className="font-bold text-gray-800">No issues found!</p>
            <p className="text-sm text-gray-400">All sentences appear original.</p>
        </div>
    );

    return (
        <div className="space-y-2 animate-fade-in">
            <div className="flex items-center gap-2 mb-4 flex-wrap">
                <span className="flex items-center gap-1.5 bg-red-50 text-red-700 text-xs font-bold px-3 py-1.5 rounded-full border border-red-200">
                    <AlertCircle className="w-3.5 h-3.5" /> {flagged.length} issues found
                </span>
                <span className="text-xs text-gray-400">Click any row to expand details</span>
            </div>
            {flagged.map((item, i) => {
                const s = item.final_score ?? 0;
                const tm = TYPE_META[item.plagiarism_type ?? (s >= 55 ? 'IDENTICAL' : s >= 35 ? 'MINOR_CHANGE' : 'PARAPHRASED')] ?? TYPE_META.PARAPHRASED;
                const isOpen = expanded === i;
                return (
                    <div key={i} className={`rounded-2xl border transition-all duration-200 ${tm.bg} ${tm.border} overflow-hidden`}>
                        <button
                            onClick={() => setExpanded(isOpen ? null : i)}
                            className="w-full flex items-center gap-3 p-3 sm:p-4 text-left"
                        >
                            {/* Score */}
                            <span className={`shrink-0 text-xs font-black px-2.5 py-1.5 rounded-xl min-w-[46px] text-center ${s >= 55 ? 'bg-red-500 text-white' : s >= 35 ? 'bg-orange-400 text-white' : 'bg-yellow-400 text-white'}`}>
                                {s.toFixed(0)}%
                            </span>
                            {/* Type badge */}
                            <span className={`shrink-0 hidden xs:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/70 ${tm.color}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${tm.dot}`} />{tm.label}
                            </span>
                            {/* Location */}
                            <div className="flex items-center gap-2 shrink-0 text-xs text-gray-500">
                                <Hash className="w-3 h-3" />
                                <span>S{item.sentence_idx ?? i + 1}</span>
                                <span className="hidden sm:inline">·</span>
                                <MapPin className="w-3 h-3 hidden sm:block" />
                                <span className="hidden sm:inline">¶{item.paragraph_idx ?? '?'}</span>
                            </div>
                            {/* Sentence preview */}
                            <p className="flex-1 text-sm text-gray-700 truncate min-w-0">{item.sentence}</p>
                            <ChevronRight className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                        </button>

                        {isOpen && (
                            <div className="px-4 pb-4 space-y-3 animate-fade-in">
                                {/* Full sentence */}
                                <div className="bg-white/70 rounded-xl p-3 border border-white">
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Full Sentence</p>
                                    <p className="text-sm text-gray-800 leading-relaxed">{item.sentence}</p>
                                </div>
                                {/* Error info grid */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {[
                                        { label: 'Type', val: tm.label, icon: Info },
                                        { label: 'Sentence #', val: item.sentence_idx ?? i + 1, icon: Hash },
                                        { label: 'Paragraph', val: `¶ ${item.paragraph_idx ?? '?'}`, icon: MapPin },
                                        { label: 'Words', val: `${item.word_start ?? '?'}–${item.word_end ?? '?'}`, icon: Type },
                                    ].map(({ label, val, icon: Icon }) => (
                                        <div key={label} className="bg-white/80 rounded-xl p-2.5 border border-white">
                                            <div className="flex items-center gap-1 mb-0.5">
                                                <Icon className="w-3 h-3 text-gray-400" />
                                                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
                                            </div>
                                            <p className="text-xs font-bold text-gray-800">{String(val)}</p>
                                        </div>
                                    ))}
                                </div>
                                {/* Error summary */}
                                <div className="bg-white/70 rounded-xl p-3 border border-white">
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Issue Description</p>
                                    <p className="text-sm text-gray-700 leading-relaxed">{item.error_summary || 'Plagiarism detected.'}</p>
                                </div>
                                {/* Matched source */}
                                {item.matched_source && (
                                    <div className="bg-white/70 rounded-xl p-3 border border-red-200">
                                        <p className="text-[10px] font-bold text-red-500 uppercase tracking-wider mb-1">Matched Source Text</p>
                                        <p className="text-xs text-gray-600 italic leading-relaxed">"{item.matched_source.slice(0, 280)}{item.matched_source.length > 280 ? '…' : ''}"</p>
                                    </div>
                                )}
                                {/* Layer scores */}
                                {item.layer_scores && (
                                    <div className="bg-white/70 rounded-xl p-3 border border-white">
                                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Detection Layers</p>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                            {Object.entries(item.layer_scores).map(([k, v]) => (
                                                <div key={k} className="flex items-center justify-between bg-white rounded-lg px-2 py-1.5 border border-gray-100">
                                                    <span className="text-[10px] text-gray-500 capitalize">{k.replace(/_/g, ' ')}</span>
                                                    <span className="text-[10px] font-bold text-gray-800">{typeof v === 'number' ? v.toFixed(0) + '%' : String(v)}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

/* ── AI Smart Rewriter Studio ── */
function RewriteStudio({ taskId, fileFormat }: { taskId: string; fileFormat: string }) {
    const [mode, setMode] = useState('academic');
    const [rewrittenText, setRewrittenText] = useState('');
    const [detectedFmt, setDetectedFmt] = useState(fileFormat);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [dlOpen, setDlOpen] = useState(false);
    const [groqKey, setGroqKeyInput] = useState(localStorage.getItem('groq_api_key') || '');
    const [keyOpen, setKeyOpen] = useState(false);
    const [keySaved, setKeySaved] = useState(false);

    const fmtInfo = FMT_LABEL[detectedFmt] || FMT_LABEL.txt;

    const handleSaveKey = async () => {
        try { await setGroqKey(groqKey); localStorage.setItem('groq_api_key', groqKey); setKeySaved(true); setTimeout(() => setKeySaved(false), 2500); }
        catch { /* ignore */ }
    };

    const handleRewrite = async () => {
        setLoading(true); setError(null); setRewrittenText('');
        try {
            const r = await rewriteFull(taskId, mode);
            setRewrittenText(r.rewritten_text);
            setDetectedFmt(r.file_format || detectedFmt);
        } catch (e: any) {
            setError(e.response?.data?.detail || e.message || 'Rewrite failed. Check your Groq API key.');
        } finally { setLoading(false); }
    };

    const handleCopy = () => { navigator.clipboard.writeText(rewrittenText); setCopied(true); setTimeout(() => setCopied(false), 1800); };

    const handleDl = (fmt: 'original' | 'pdf' | 'docx' | 'txt') => {
        setDlOpen(false);
        if (fmt === 'original') downloadOriginalFormat(taskId, mode);
        if (fmt === 'pdf') downloadCleanPDF(taskId, mode);
        if (fmt === 'docx') downloadCleanDOCX(taskId, mode);
        if (fmt === 'txt') downloadCleanTXT(taskId, mode);
    };

    return (
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
            {/* Header bar */}
            <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-violet-600 p-4 sm:p-6">
                <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                            <Wand2 className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <p className="font-black text-white text-base sm:text-lg leading-tight">AI Smart Rewriter</p>
                            <p className="text-white/70 text-xs">GoGenix AI-3.3 · Rewrite entire document in original format</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {detectedFmt && detectedFmt !== 'text' && (
                            <span className="flex items-center gap-1 bg-white/20 text-white text-xs font-bold px-3 py-1.5 rounded-xl border border-white/20">
                                {fmtInfo.icon} {fmtInfo.label} detected
                            </span>
                        )}
                        <button onClick={() => setKeyOpen(k => !k)}
                            className="flex items-center gap-1.5 bg-white/20 hover:bg-white/30 text-white text-xs font-bold px-3 py-1.5 rounded-xl transition-all">
                            <Key className="w-3.5 h-3.5" /> API Key
                        </button>
                    </div>
                </div>
                {keyOpen && (
                    <div className="mt-4 flex gap-2 animate-scale-in">
                        <input type="password" value={groqKey} onChange={e => setGroqKeyInput(e.target.value)}
                            placeholder="gsk_... paste your Groq API key"
                            className="flex-1 bg-white/10 border border-white/30 text-white placeholder-white/50 text-xs rounded-xl px-4 py-2.5 outline-none focus:bg-white/20 transition-all min-w-0" />
                        <button onClick={handleSaveKey}
                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${keySaved ? 'bg-green-400 text-white' : 'bg-white text-indigo-700 hover:bg-indigo-50'}`}>
                            {keySaved ? '✓ Saved' : 'Save'}
                        </button>
                    </div>
                )}
            </div>

            <div className="p-4 sm:p-6 space-y-5">
                {/* Mode selector */}
                <div>
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Choose Rewrite Mode</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                        {REWRITE_MODES.map(({ id, icon: Icon, label, desc, color }) => (
                            <button key={id} onClick={() => setMode(id)}
                                className={`flex flex-col items-center gap-2 p-3 sm:p-4 rounded-2xl border-2 text-center transition-all duration-200 hover-lift ${mode === id ? `border-${color}-400 bg-${color}-50` : 'border-gray-100 hover:border-gray-200'}`}>
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${mode === id ? `bg-${color}-100 text-${color}-600` : 'bg-gray-50 text-gray-400'}`}>
                                    <Icon className="w-4 h-4" />
                                </div>
                                <div>
                                    <p className={`text-xs font-bold ${mode === id ? `text-${color}-700` : 'text-gray-700'}`}>{label}</p>
                                    <p className="text-[10px] text-gray-400 mt-0.5 leading-tight hidden sm:block">{desc}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Action row */}
                <div className="flex flex-wrap gap-2 sm:gap-3 items-center">
                    <button onClick={handleRewrite} disabled={loading}
                        className={`flex items-center gap-2 font-bold px-6 sm:px-8 py-3 sm:py-3.5 rounded-2xl text-sm transition-all shadow-lg flex-1 sm:flex-none justify-center ${loading ? 'bg-gray-100 text-gray-400 cursor-not-allowed shadow-none' : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-indigo-200 hover:shadow-indigo-300 hover:scale-[1.03] active:scale-95'}`}>
                        {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Rewriting…</> : <><Sparkles className="w-4 h-4" />Rewrite Full Document</>}
                    </button>
                    {rewrittenText && (
                        <>
                            <button onClick={handleCopy}
                                className="flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-semibold border-2 border-gray-200 hover:border-indigo-300 text-gray-600 hover:text-indigo-700 bg-white transition-all">
                                {copied ? <CheckCircle className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                                <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy'}</span>
                            </button>
                            {/* Download in original format — primary */}
                            <button onClick={() => handleDl('original')}
                                className="flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-bold bg-gray-900 hover:bg-gray-800 text-white transition-all shadow-md hover:scale-[1.02] shrink-0">
                                <FileDown className="w-4 h-4" />
                                <span>Download {fmtInfo.icon}</span>
                            </button>
                            {/* Other formats dropdown */}
                            <div className="relative">
                                <button onClick={() => setDlOpen(d => !d)}
                                    className="flex items-center gap-1 px-3 py-3 rounded-2xl text-sm font-bold border-2 border-gray-200 hover:border-gray-300 text-gray-600 bg-white transition-all">
                                    <ChevronDown className={`w-4 h-4 transition-transform ${dlOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {dlOpen && (
                                    <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden z-20 animate-scale-in">
                                        {[
                                            { fmt: 'pdf' as const, icon: '📄', label: 'PDF', sub: 'Branded report' },
                                            { fmt: 'docx' as const, icon: '📝', label: 'DOCX', sub: 'Editable Word doc' },
                                            { fmt: 'txt' as const, icon: '📃', label: 'TXT', sub: 'Plain text' },
                                        ].map(({ fmt, icon, label, sub }) => (
                                            <button key={fmt} onClick={() => handleDl(fmt)}
                                                className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0">
                                                <span className="text-lg">{icon}</span>
                                                <div>
                                                    <p className="text-sm font-semibold text-gray-800">{label}</p>
                                                    <p className="text-xs text-gray-400">{sub}</p>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* Error */}
                {error && (
                    <div className="flex items-start gap-3 bg-red-50 border border-red-100 rounded-2xl p-4 animate-scale-in">
                        <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm font-bold text-red-700">Rewrite Failed</p>
                            <p className="text-xs text-red-600 mt-0.5">{error}</p>
                            {(error.includes('key') || error.includes('API')) &&
                                <p className="text-xs text-red-500 mt-1">💡 Click "API Key" above to add your Groq key.</p>}
                        </div>
                    </div>
                )}

                {/* Loading state */}
                {loading && (
                    <div className="bg-indigo-50 border-2 border-dashed border-indigo-200 rounded-2xl p-8 sm:p-12 flex flex-col items-center gap-3 animate-pulse">
                        <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                        <p className="text-sm font-semibold text-indigo-500">GoGenix AI is rewriting your document…</p>
                        <p className="text-xs text-indigo-400">Usually 5–20 seconds depending on document size</p>
                    </div>
                )}

                {/* Preview pane */}
                {rewrittenText && !loading && (
                    <div className="space-y-3 animate-fade-in-up">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                                <Eye className="w-4 h-4 text-gray-400" />
                                <p className="text-sm font-bold text-gray-700">Rewritten Document Preview</p>
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-bold border border-green-200">✓ Plagiarism-Free</span>
                            </div>
                            <span className="text-xs text-gray-400">{rewrittenText.split(/\s+/).filter(Boolean).length} words</span>
                        </div>
                        <div className="relative bg-slate-50 border border-gray-200 rounded-2xl p-4 sm:p-5 max-h-72 overflow-y-auto">
                            <div className="absolute top-3 right-3 flex items-center gap-1 bg-indigo-50 border border-indigo-100 px-2 py-1 rounded-full text-[10px] font-bold text-indigo-600 pointer-events-none">
                                <PenLine className="w-2.5 h-2.5" /> {REWRITE_MODES.find(m => m.id === mode)?.label}
                            </div>
                            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap pr-12 sm:pr-20">{rewrittenText}</p>
                        </div>

                        {/* Quick download strip */}
                        <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs text-gray-400">Also download as:</p>
                            {[
                                { label: '📄 PDF', fn: () => handleDl('pdf') },
                                { label: '📝 DOCX', fn: () => handleDl('docx') },
                                { label: '📃 TXT', fn: () => handleDl('txt') },
                            ].map(({ label, fn }) => (
                                <button key={label} onClick={fn}
                                    className="text-xs font-bold px-3 py-1.5 bg-white border border-gray-200 rounded-xl hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50 transition-all shadow-sm">
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

// ── Main ResultsPage ──────────────────────────────────────────────────────────
export default function ResultsPage() {
    const { taskId } = useParams<{ taskId: string }>();
    const [result, setResult] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [downloading, setDownloading] = useState(false);
    const [activeTab, setActiveTab] = useState<Tab>('overview');
    const [mounted, setMounted] = useState(false);
    const [rewrites, setRewrites] = useState<Record<string, string>>({});
    const [oneClickLoading, setOneClickLoading] = useState(false);
    const [oneClickDone, setOneClickDone] = useState(false);
    const [oneClickError, setOneClickError] = useState<string | null>(null);
    const [fileFormat, setFileFormat] = useState('text');

    useEffect(() => {
        const load = async () => {
            try {
                const [data, info] = await Promise.allSettled([
                    getResults(taskId!),
                    getFileInfo(taskId!),
                ]);
                if (data.status === 'fulfilled') setResult(data.value);
                else setError('Failed to load results.');
                if (info.status === 'fulfilled') setFileFormat(info.value.file_format || 'text');
            } catch { setError('Failed to load results.'); }
            finally { setLoading(false); setTimeout(() => setMounted(true), 50); }
        };
        load();
    }, [taskId]);

    const handleDownloadReport = async () => {
        setDownloading(true);
        try {
            const blob = await downloadReport(taskId!);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = `plagiarism_report_${taskId}.pdf`;
            document.body.appendChild(a); a.click();
            window.URL.revokeObjectURL(url); document.body.removeChild(a);
        } catch { alert('Download failed.'); } finally { setDownloading(false); }
    };

    const handleOneClick = async () => {
        setOneClickLoading(true); setOneClickError(null);
        try {
            const res = await rewriteFlagged(taskId!);
            setRewrites(res.rewrites || {});
            setOneClickDone(true);
            setActiveTab('overview');
        } catch (e: any) { setOneClickError(e.response?.data?.detail || e.message || 'Failed.'); }
        finally { setOneClickLoading(false); }
    };

    if (loading) return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-indigo-50 to-white gap-4 p-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center shadow-xl animate-pulse">
                <ShieldCheck className="w-8 h-8 text-white" />
            </div>
            <p className="text-gray-500 font-medium animate-pulse text-center">Loading analysis results…</p>
        </div>
    );

    if (error) return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
            <div className="text-center max-w-md animate-scale-in">
                <div className="w-20 h-20 rounded-3xl bg-red-50 flex items-center justify-center mx-auto mb-6"><AlertTriangle className="h-10 w-10 text-red-500" /></div>
                <h2 className="text-2xl font-black text-gray-900 mb-3">Something went wrong</h2>
                <p className="text-gray-500 mb-8">{error}</p>
                <Link to="/check"><button className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold px-8 py-3 rounded-2xl hover:scale-[1.03] transition-all shadow-lg">Try Again</button></Link>
            </div>
        </div>
    );

    const r = result?.result || result || {};
    const overall: number = r.overall_similarity ?? 0;
    const verdict: string = r.verdict || 'Unknown';
    const confidence = r.ai_confidence || 'N/A';
    const layers = r.layer_scores || {};
    const sentences: any[] = r.detailed_sentences || [];
    const chunks: any[] = r.chunk_results || [];
    const metrics = r.metrics || {};
    const typeBreakdown = r.type_breakdown;
    const isClean = overall < 40;
    const flaggedCount = sentences.filter(s => (s.final_score ?? 0) >= 40).length;
    const highCount = sentences.filter(s => (s.final_score ?? 0) >= 80).length;
    const errorCount = sentences.filter(s => (s.final_score ?? 0) >= 20).length;
    const displaySentences = sentences.map(s => ({ ...s, rewritten: rewrites[String(s.sentence_id)] }));

    const scoreData = {
        labels: ['Original', 'Plagiarized'],
        datasets: [{ data: [Math.max(0, 100 - overall), overall], backgroundColor: ['#10b981', '#ef4444'], borderWidth: 0, hoverOffset: 4 }],
    };
    const scoreStyle = overall >= 40 ? 'score-gradient-red' : overall >= 20 ? 'score-gradient-orange' : 'score-gradient-green';
    const scoreText = overall >= 40 ? 'text-red-700' : overall >= 20 ? 'text-orange-700' : 'text-green-700';

    const TABS: { id: Tab; label: string; icon: React.ElementType; count?: number }[] = [
        { id: 'overview', label: 'Sentences', icon: FileText, count: sentences.length },
        { id: 'errors', label: 'Issues Found', icon: AlertCircle, count: errorCount },
        { id: 'heatmap', label: 'Heatmap', icon: Thermometer, count: sentences.length },
        { id: 'chunks', label: 'Chunks', icon: AlignLeft, count: chunks.length },
        { id: 'breakdown', label: 'Layer Scores', icon: Layers },
    ];

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50/20 to-white">
            {/* ── Navbar ── */}
            <nav className="glass sticky top-0 z-40 border-b border-white/60">
                <div className="container-app h-14 flex items-center justify-between gap-2">
                    <Link to="/" className="flex items-center gap-1.5 group shrink-0">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center group-hover:scale-110 transition-transform shadow-md">
                            <ShieldCheck className="w-4 h-4 text-white" />
                        </div>
                        <span className="font-black text-gray-900 text-sm hidden xs:block">GoGenix<span className="text-gradient">-AI</span></span>
                    </Link>
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
                        <span className={`flex items-center gap-1 text-xs font-bold px-2.5 sm:px-3 py-1.5 rounded-full ${isClean ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-red-100 text-red-700 border border-red-200'}`}>
                            {isClean ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                            <span className="hidden sm:inline">{verdict}</span>
                            <span className="sm:hidden">{overall.toFixed(0)}%</span>
                        </span>
                        <span className="hidden sm:flex items-center gap-1 bg-indigo-50 text-indigo-700 text-xs font-semibold px-3 py-1.5 rounded-full border border-indigo-100">
                            <Star className="w-3 h-3" /> {confidence}
                        </span>
                        <button onClick={handleDownloadReport} disabled={downloading}
                            className="flex items-center gap-1 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-bold px-3 sm:px-4 py-2 rounded-full shadow-md hover:scale-[1.04] active:scale-95 transition-all">
                            {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                            <span className="hidden sm:inline">Report</span>
                        </button>
                        <Link to="/check" className="flex items-center gap-1 text-gray-500 hover:text-indigo-600 text-xs font-medium transition-colors">
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">New</span>
                        </Link>
                    </div>
                </div>
            </nav>

            <div className={`container-app py-5 sm:py-8 max-w-5xl mx-auto transition-all duration-500 ${mounted ? 'opacity-100' : 'opacity-0 translate-y-4'}`}>

                {/* ── Score + stats ── */}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 mb-5">
                    {/* Score ring */}
                    <div className={`${scoreStyle} rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-row sm:flex-col items-center justify-center gap-4 sm:gap-2 border border-white/60 shadow-lg animate-scale-in hover-lift`}>
                        <div className="relative w-20 sm:w-28 h-20 sm:h-28 shrink-0">
                            <Doughnut data={scoreData} options={{ cutout: '72%', plugins: { legend: { display: false }, tooltip: { enabled: false } } }} />
                            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                                <span className={`text-2xl sm:text-3xl font-black ${scoreText}`}>{overall.toFixed(0)}%</span>
                                <span className={`text-[9px] font-bold ${scoreText} opacity-60`}>{isClean ? 'Clean' : 'Flagged'}</span>
                            </div>
                        </div>
                        <div className="sm:text-center">
                            <p className={`text-sm font-bold ${scoreText}`}>{verdict}</p>
                            <p className="text-xs text-gray-400 mt-0.5">Overall score</p>
                        </div>
                    </div>

                    {/* Quick stats */}
                    <div className="sm:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                            { label: 'Words', val: metrics.word_count ?? 0, icon: Type, color: 'indigo' },
                            { label: 'Sentences', val: sentences.length, icon: AlignLeft, color: 'purple' },
                            { label: 'Issues', val: errorCount, icon: AlertCircle, color: errorCount > 0 ? 'red' : 'gray' },
                            { label: 'High Risk', val: highCount, icon: BookOpen, color: highCount > 0 ? 'orange' : 'gray' },
                        ].map(({ label, val, icon: Icon, color }, i) => (
                            <div key={label} className="bg-white rounded-2xl border border-gray-100 p-3 sm:p-4 shadow-sm hover-lift animate-fade-in-up"
                                style={{ animationDelay: `${i * 70}ms` }}>
                                <div className={`w-8 sm:w-10 h-8 sm:h-10 rounded-xl flex items-center justify-center mb-2 sm:mb-3 bg-${color}-50 text-${color}-500`}>
                                    <Icon className="w-4 sm:w-5 h-4 sm:h-5" />
                                </div>
                                <p className={`text-xl sm:text-2xl font-black ${val > 0 && (color === 'red' || color === 'orange') ? `text-${color}-600` : 'text-gray-800'}`}>{val}</p>
                                <p className="text-xs text-gray-400 font-medium mt-0.5">{label}</p>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Type breakdown */}
                <div className="mb-5">
                    <TypeBreakdownBar breakdown={typeBreakdown} />
                </div>

                {/* One-click remove banner */}
                {flaggedCount > 0 && !oneClickDone && (
                    <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 mb-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 animate-fade-in-up">
                        <div className="w-12 h-12 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0">
                            <Wand2 className="w-6 h-6 text-amber-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="font-bold text-gray-900 text-sm sm:text-base">Remove Plagiarism in One Click</p>
                            <p className="text-xs sm:text-sm text-gray-500">{flaggedCount} flagged sentence{flaggedCount > 1 ? 's' : ''} — GoGenix AI rewrites each one instantly.</p>
                            {oneClickError && <p className="text-xs text-red-600 mt-1">{oneClickError}</p>}
                        </div>
                        <button onClick={handleOneClick} disabled={oneClickLoading}
                            className={`flex items-center gap-2 font-bold px-5 py-2.5 rounded-2xl text-sm transition-all w-full sm:w-auto justify-center ${oneClickLoading ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-200 hover:scale-[1.03] active:scale-95'}`}>
                            {oneClickLoading ? <><Loader2 className="w-4 h-4 animate-spin" />Working…</> : <><Sparkles className="w-4 h-4" />Fix Now</>}
                        </button>
                    </div>
                )}
                {oneClickDone && (
                    <div className="bg-green-50 border border-green-200 rounded-2xl p-3 sm:p-4 mb-5 flex items-center gap-3 animate-scale-in">
                        <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
                        <p className="text-sm font-semibold text-green-800">✅ {Object.keys(rewrites).length} sentences rewritten. Changes visible in Sentences tab.</p>
                    </div>
                )}

                {/* AI explanation */}
                {r.explanation && (
                    <div className="bg-indigo-50 border border-indigo-100 rounded-2xl px-4 py-3 text-sm text-indigo-700 mb-5 animate-fade-in leading-relaxed">
                        <span className="font-semibold">AI Summary: </span>{r.explanation}
                    </div>
                )}

                {/* ── Tabs ── */}
                <div className="bg-white rounded-2xl sm:rounded-3xl shadow-sm border border-gray-100 overflow-hidden mb-5 animate-fade-in-up delay-200">
                    {/* Tab nav — horizontal scroll on mobile */}
                    <div className="flex border-b border-gray-100 overflow-x-auto scrollbar-none">
                        {TABS.map(({ id, label, icon: Icon, count }) => (
                            <button key={id} onClick={() => setActiveTab(id)}
                                className={`flex items-center gap-1.5 px-3 sm:px-5 py-3 sm:py-4 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-all duration-200 shrink-0 ${activeTab === id ? 'border-indigo-500 text-indigo-700 bg-indigo-50/60' : 'border-transparent text-gray-400 hover:text-gray-700 hover:bg-gray-50'}`}>
                                <Icon className="w-3.5 sm:w-4 h-3.5 sm:h-4" />
                                {label}
                                {count !== undefined && count > 0 && (
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${activeTab === id ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-100 text-gray-400'}`}>{count}</span>
                                )}
                            </button>
                        ))}
                    </div>

                    <div className="p-4 sm:p-6">
                        {/* Sentences */}
                        {activeTab === 'overview' && (
                            <div className="space-y-1.5 animate-fade-in">
                                {displaySentences.length === 0 && (
                                    <div className="text-center py-12 text-gray-400"><FileText className="w-10 h-10 mx-auto mb-3 opacity-30" /><p className="text-sm">No sentence data</p></div>
                                )}
                                {displaySentences.map((item: any, idx: number) => {
                                    const s = item.final_score ?? 0;
                                    const tm = TYPE_META[item.plagiarism_type ?? (s >= 55 ? 'IDENTICAL' : s >= 35 ? 'MINOR_CHANGE' : s >= 20 ? 'PARAPHRASED' : 'UNIQUE')] ?? TYPE_META.UNIQUE;
                                    const hasRewrite = Boolean(item.rewritten);
                                    return (
                                        <div key={idx} className={`rounded-2xl p-3 transition-colors ${hasRewrite ? 'ring-1 ring-green-200 bg-green-50/50' : s >= 55 ? 'hover:bg-red-50/40' : s >= 30 ? 'hover:bg-orange-50/40' : 'hover:bg-gray-50'}`}>
                                            <div className="flex items-start gap-2 sm:gap-3">
                                                <span className={`shrink-0 text-xs font-bold px-2 py-1 rounded-xl min-w-[40px] text-center ${s >= 55 ? 'bg-red-500 text-white' : s >= 30 ? 'bg-orange-400 text-white' : s >= 20 ? 'bg-yellow-400 text-white' : 'bg-green-100 text-green-700'}`}>{s.toFixed(0)}%</span>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${tm.bg} ${tm.color}`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${tm.dot}`} />{tm.label}
                                                        </span>
                                                        {item.sentence_idx && <span className="text-[10px] text-gray-400">S{item.sentence_idx}</span>}
                                                        {hasRewrite && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">✏️ Rewritten</span>}
                                                    </div>
                                                    <p className={`text-sm text-gray-800 leading-relaxed ${hasRewrite ? 'line-through text-gray-400' : ''}`}>{item.sentence}</p>
                                                    {hasRewrite && <p className="mt-1.5 text-sm text-green-800 bg-green-100/50 rounded-xl px-3 py-2 border border-green-200 leading-relaxed">✏️ {item.rewritten}</p>}
                                                    {item.matched_source && s >= 25 && !hasRewrite && (
                                                        <div className="mt-2 bg-red-50 border-l-4 border-red-300 rounded-r-xl p-2.5">
                                                            <p className="text-[10px] font-bold text-red-600 mb-0.5">Matched Source</p>
                                                            <p className="text-xs text-gray-600 italic">"{item.matched_source.slice(0, 180)}{item.matched_source.length > 180 ? '…' : ''}"</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Issues Detail */}
                        {activeTab === 'errors' && (
                            <div className="animate-fade-in">
                                <ErrorDetailPanel sentences={displaySentences} />
                            </div>
                        )}

                        {activeTab === 'heatmap' && <div className="animate-fade-in"><SimilarityHeatmap sentences={displaySentences} /></div>}

                        {/* Chunks */}
                        {activeTab === 'chunks' && (
                            <div className="space-y-3 animate-fade-in">
                                {chunks.length === 0 && <div className="text-center py-12 text-gray-400"><AlignLeft className="w-10 h-10 mx-auto mb-3 opacity-30" /><p className="text-sm">No chunk data</p></div>}
                                {chunks.map((c: any, i: number) => {
                                    const s = c.final_score ?? 0;
                                    const tm = TYPE_META[c.label] ?? TYPE_META.UNIQUE;
                                    return (
                                        <div key={c.chunk_id} className="rounded-2xl border p-4 hover-lift animate-fade-in-up"
                                            style={{ animationDelay: `${i * 50}ms`, borderColor: s >= 55 ? '#fca5a5' : s >= 30 ? '#fed7aa' : '#e5e7eb', background: s >= 55 ? '#fff5f5' : s >= 30 ? '#fffbf5' : '#fff' }}>
                                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${tm.bg} ${tm.color}`}>
                                                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${tm.dot} mr-1`} />{tm.label}
                                                </span>
                                                <span className="text-xs text-gray-400">Chunk #{(c.chunk_id ?? i) + 1}</span>
                                                <span className="ml-auto text-base sm:text-lg font-black text-gray-700">{s.toFixed(1)}%</span>
                                            </div>
                                            <p className="text-sm text-gray-700 leading-relaxed line-clamp-4">{c.text}</p>
                                            {c.matched_source && <div className="mt-2 p-2.5 bg-white/80 rounded-xl border border-gray-100 text-xs text-gray-500 italic"><span className="font-bold text-gray-700 not-italic">Match: </span>"{c.matched_source.slice(0, 160)}…"</div>}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* 5-Layer */}
                        {activeTab === 'breakdown' && (
                            <div className="space-y-5 animate-fade-in">
                                <ScoreBreakdown layerScores={layers} overallScore={overall} />
                                {Object.keys(metrics).length > 0 && (
                                    <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-gray-100">
                                        <h4 className="text-sm font-bold text-gray-700 mb-3">Writing Quality</h4>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                                            {[['Words', metrics.word_count], ['Sentences', metrics.sentence_count], ['Readability', metrics.readability_label],
                                            ['Score', typeof metrics.readability_score === 'number' ? metrics.readability_score.toFixed(1) : 'N/A'],
                                            ['Spelling', metrics.spelling_errors ?? 0], ['Grammar', metrics.grammar_issues ?? 0]]
                                                .filter(([, v]) => v !== undefined)
                                                .map(([k, v]) => (
                                                    <div key={String(k)} className="bg-white rounded-xl p-3 border border-gray-100 shadow-sm">
                                                        <p className="text-xs text-gray-400 font-medium">{k}</p>
                                                        <p className="text-sm font-bold text-gray-800 mt-0.5">{String(v ?? '—')}</p>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* ── AI Smart Rewriter Studio ── */}
                <div className="animate-fade-in-up delay-300">
                    <RewriteStudio taskId={taskId!} fileFormat={fileFormat} />
                </div>
            </div>
        </div>
    );
}
