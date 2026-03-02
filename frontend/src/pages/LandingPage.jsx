/* eslint-disable no-unused-vars */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ShieldCheck, FileText, Zap, BarChart2, ArrowRight, CheckCircle,
    Globe, Layers, Brain, Lock, ChevronRight, Star, Users, FileSearch
} from 'lucide-react';

/* ── Intersection-observer hook for scroll-reveal ── */
function useInView(threshold = 0.15) {
    const ref = useRef(null);
    const [inView, setInView] = useState(false);
    useEffect(() => {
        const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setInView(true); obs.disconnect(); } }, { threshold });
        if (ref.current) obs.observe(ref.current);
        return () => obs.disconnect();
    }, [threshold]);
    return { ref, inView };
}

/* ── Animated counter ── */
function Counter({ to, suffix = '%', duration = 1500 }) {
    const [val, setVal] = useState(0);
    const { ref: nodeRef, inView } = useInView(0.5);
    useEffect(() => {
        if (!inView) return;
        let start = 0; const step = Math.ceil(to / (duration / 16));
        const id = setInterval(() => {
            start = Math.min(start + step, to);
            setVal(start);
            if (start >= to) clearInterval(id);
        }, 16);
        return () => clearInterval(id);
    }, [inView, to, duration]);
    return <span ref={nodeRef}>{val}{suffix}</span>;
}

const FEATURES = [
    { icon: Layers, title: '5-Layer Detection', desc: 'Exact match · N-gram · TF-IDF · Semantic AI · Context analysis working in unison.', color: 'indigo' },
    { icon: Brain, title: 'Semantic AI', desc: 'Goes beyond keywords — understands meaning, detects smart paraphrasing and AI-rewritten content.', color: 'purple' },
    { icon: FileText, title: 'Multi-Format', desc: 'PDF · DOCX · TXT drag-and-drop. Up to 200 000 words per document.', color: 'blue' },
    { icon: Globe, title: 'Web Search', desc: 'Live comparison against internet sources to expose copied material from online pages.', color: 'green' },
    { icon: BarChart2, title: 'Detailed Reports', desc: 'Downloadable PDF with heatmap, chunk breakdown, per-layer scores and writing metrics.', color: 'orange' },
    { icon: Lock, title: 'Private & Secure', desc: 'Your documents are never stored. Analysis happens in-memory and results expire automatically.', color: 'pink' },
];

const STATS = [
    { value: 99, suffix: '%', label: 'Detection Accuracy' },
    { value: 5, suffix: ' layers', label: 'Detection Layers', duration: 800 },
    { value: 200, suffix: 'k+', label: 'Words Supported', duration: 1200 },
    { value: 3, suffix: ' formats', label: 'File Types', duration: 600 },
];

const HOW = [
    { step: '01', title: 'Upload Your Document', desc: 'Drag & drop or paste text. We accept PDF, DOCX and TXT files.', icon: FileSearch },
    { step: '02', title: 'AI Analyzes Content', desc: '5 detection layers run in parallel — semantic, exact, n-gram, TF-IDF and context.', icon: Brain },
    { step: '03', title: 'Review Results', desc: 'Interactive heatmap, sentence scores, chunk breakdown and layer-by-layer confidence.', icon: BarChart2 },
];

/* ── Icon color map ── */
const clrMap = {
    indigo: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100',
    purple: 'bg-purple-50 text-purple-600 group-hover:bg-purple-100',
    blue: 'bg-blue-50 text-blue-600 group-hover:bg-blue-100',
    green: 'bg-green-50 text-green-600 group-hover:bg-green-100',
    orange: 'bg-orange-50 text-orange-600 group-hover:bg-orange-100',
    pink: 'bg-pink-50 text-pink-600 group-hover:bg-pink-100',
};

export default function LandingPage() {
    const [scrolled, setScrolled] = useState(false);
    useEffect(() => {
        const h = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', h, { passive: true });
        return () => window.removeEventListener('scroll', h);
    }, []);

    const { ref: featuresNode, inView: featuresInView } = useInView();
    const { ref: howNode, inView: howInView } = useInView();
    const { ref: statsNode, inView: statsInView } = useInView();
    const { ref: heroNode, inView: heroInView } = useInView();

    return (
        <div className="min-h-screen bg-white overflow-x-hidden">

            {/* ── Navbar ── */}
            <header className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${scrolled ? 'glass shadow-lg shadow-indigo-100/50' : 'bg-transparent'}`}>
                <div className="container-app flex items-center justify-between h-16">
                    <Link to="/" className="flex items-center gap-2 group">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center shadow-md group-hover:scale-110 transition-transform">
                            <ShieldCheck className="h-5 w-5 text-white" />
                        </div>
                        <span className="text-xl font-black text-gray-900 tracking-tight">GoGenix<span className="text-gradient">-AI</span></span>
                    </Link>
                    <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-600">
                        <a href="#features" className="hover:text-indigo-600 transition-colors">Features</a>
                        <a href="#how" className="hover:text-indigo-600 transition-colors">How it Works</a>
                        <a href="#stats" className="hover:text-indigo-600 transition-colors">Stats</a>
                    </nav>
                    <Link to="/check">
                        <button className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-lg shadow-indigo-200 hover:shadow-indigo-300 transition-all duration-200 hover:scale-[1.03] active:scale-95">
                            Get Started <ArrowRight className="w-4 h-4" />
                        </button>
                    </Link>
                </div>
            </header>

            {/* ── Hero ── */}
            <section className="relative min-h-screen flex items-center overflow-hidden">
                {/* Background blobs */}
                <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute top-1/4 -left-32 w-96 h-96 rounded-full bg-indigo-200/40 blur-3xl animate-float" />
                    <div className="absolute bottom-1/4 -right-32 w-96 h-96 rounded-full bg-purple-200/40 blur-3xl animate-float delay-400" />
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-pink-100/20 blur-3xl" />
                </div>

                {/* Subtle grid */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(99,102,241,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(99,102,241,0.03)_1px,transparent_1px)] bg-[size:48px_48px]" />

                <div className="container-app relative pt-24 pb-20 text-center">
                    {/* Badge */}
                    <div ref={heroNode} className={`inline-flex items-center gap-2 bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-semibold px-4 py-1.5 rounded-full mb-6 shadow-sm transition-all duration-1000 ${heroInView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
                        <Star className="w-3.5 h-3.5 fill-current" />
                        5-Layer AI Detection · Turnitin-Grade Accuracy
                    </div>

                    {/* Headline */}
                    <h1 className={`text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight text-gray-900 leading-[1.05] mb-6 transition-all duration-1000 delay-100 ${heroInView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
                        Detect Plagiarism<br />
                        <span className="text-gradient">with AI Precision</span>
                    </h1>

                    <p className={`text-lg sm:text-xl text-gray-500 max-w-2xl mx-auto mb-10 leading-relaxed transition-all duration-1000 delay-200 ${heroInView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
                        Production-grade detection across <strong className="text-gray-700">5 layers</strong> — exact match, n-gram, TF-IDF, semantic embeddings, and context analysis. Real-time reports for students, researchers &amp; professionals.
                    </p>

                    {/* CTAs */}
                    <div className={`flex flex-col sm:flex-row gap-4 justify-center items-center mb-16 transition-all duration-1000 delay-300 ${heroInView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
                        <Link to="/check">
                            <button className="group flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold px-8 py-4 rounded-2xl shadow-xl shadow-indigo-200 hover:shadow-indigo-300 transition-all duration-200 hover:scale-[1.04] active:scale-95 text-base">
                                Start Checking Free
                                <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                            </button>
                        </Link>
                        <a href="#features">
                            <button className="flex items-center gap-2 border-2 border-gray-200 hover:border-indigo-300 text-gray-700 hover:text-indigo-700 font-semibold px-8 py-4 rounded-2xl transition-all duration-200 hover:bg-indigo-50 text-base">
                                See Features
                            </button>
                        </a>
                    </div>

                    {/* Trust badges */}
                    <div className="animate-fade-in delay-500 flex flex-wrap justify-center gap-6 text-sm text-gray-400 font-medium">
                        {['No registration required', 'PDF/DOCX/TXT support', 'Instant results', 'Downloadable report'].map(t => (
                            <span key={t} className="flex items-center gap-1.5"><CheckCircle className="w-4 h-4 text-green-500" />{t}</span>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── Stats ── */}
            <section id="stats" className="py-16 bg-gradient-to-br from-indigo-600 to-purple-700">
                <div ref={statsNode} className={`container-app grid grid-cols-2 lg:grid-cols-4 gap-8 text-center text-white transition-all duration-700 ${statsInView ? 'animate-fade-in-up' : 'opacity-0'}`}>
                    {STATS.map(({ value, suffix, label, duration }) => (
                        <div key={label}>
                            <div className="text-4xl sm:text-5xl font-black mb-1">
                                <Counter to={value} suffix={suffix} duration={duration || 1500} />
                            </div>
                            <p className="text-indigo-200 text-sm font-medium">{label}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Features ── */}
            <section id="features" className="py-24 bg-slate-50">
                <div className="container-app">
                    <div ref={featuresNode} className={`text-center mb-16 transition-all duration-700 ${featuresInView ? 'animate-fade-in-up' : 'opacity-0'}`}>
                        <span className="text-indigo-600 text-sm font-bold uppercase tracking-widest">Features</span>
                        <h2 className="mt-2 text-4xl sm:text-5xl font-black text-gray-900">Everything You Need</h2>
                        <p className="mt-4 text-gray-500 text-lg max-w-xl mx-auto">Built to compete with Turnitin and Copyscape — without the subscription.</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {FEATURES.map(({ icon: IconComponent, title, desc, color }, i) => (
                            <div
                                key={title}
                                className={`group bg-white rounded-3xl p-7 border border-gray-100 hover-lift cursor-default transition-all duration-500 ${featuresInView ? 'animate-fade-in-up' : 'opacity-0'}`}
                                style={{ animationDelay: `${i * 80}ms` }}
                            >
                                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-5 transition-colors ${clrMap[color]}`}>
                                    {/* eslint-disable-next-line */}
                                    <IconComponent className="w-7 h-7" />
                                </div>
                                <h3 className="text-lg font-bold text-gray-900 mb-2">{title}</h3>
                                <p className="text-gray-500 text-sm leading-relaxed">{desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── How it Works ── */}
            <section id="how" className="py-24 bg-white">
                <div className="container-app">
                    <div ref={howNode} className={`text-center mb-16 transition-all duration-700 ${howInView ? 'animate-fade-in-up' : 'opacity-0'}`}>
                        <span className="text-purple-600 text-sm font-bold uppercase tracking-widest">How it Works</span>
                        <h2 className="mt-2 text-4xl sm:text-5xl font-black text-gray-900">Three Simple Steps</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
                        {/* Connector line */}
                        <div className="hidden md:block absolute top-12 left-1/3 right-1/3 h-0.5 bg-gradient-to-r from-indigo-200 via-purple-200 to-indigo-200" />
                        {HOW.map(({ step, title, desc, icon: IconComponent }, i) => (
                            <div
                                key={step}
                                className={`relative text-center transition-all duration-700 ${howInView ? 'animate-scale-in' : 'opacity-0'}`}
                                style={{ animationDelay: `${i * 150}ms` }}
                            >
                                <div className="relative inline-flex items-center justify-center w-24 h-24 rounded-3xl bg-gradient-to-br from-indigo-600 to-purple-600 shadow-xl shadow-indigo-200 mb-6 mx-auto">
                                    {/* eslint-disable-next-line */}
                                    <IconComponent className="w-10 h-10 text-white" />
                                    <span className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white border-2 border-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center shadow">{step}</span>
                                </div>
                                <h3 className="text-xl font-bold text-gray-900 mb-3">{title}</h3>
                                <p className="text-gray-500 text-sm leading-relaxed max-w-xs mx-auto">{desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── CTA Banner ── */}
            <section className="py-20 bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 animate-gradient">
                <div className="container-app text-center">
                    <h2 className="text-4xl sm:text-5xl font-black text-white mb-4">Ready to Detect Plagiarism?</h2>
                    <p className="text-indigo-200 text-lg mb-8 max-w-lg mx-auto">Upload your document in seconds. No sign-up. No credit card. Instantly.</p>
                    <Link to="/check">
                        <button className="inline-flex items-center gap-2 bg-white text-indigo-700 font-extrabold px-10 py-4 rounded-2xl shadow-2xl hover:bg-indigo-50 transition-all duration-200 hover:scale-[1.04] active:scale-95 text-lg">
                            <ShieldCheck className="w-6 h-6" /> Check My Document
                        </button>
                    </Link>
                </div>
            </section>

            {/* ── Footer ── */}
            <footer className="bg-slate-900 text-slate-400 py-10">
                <div className="container-app flex flex-col md:flex-row justify-between items-center gap-4">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center">
                            <ShieldCheck className="w-4 h-4 text-white" />
                        </div>
                        <span className="text-white font-bold">GoGenix-AI</span>
                    </div>
                    <p className="text-sm">&copy; {new Date().getFullYear()} AI Plagiarism Checker. Created by Nasreen &amp; team. All rights reserved.</p>
                    <div className="flex items-center gap-1 text-xs">
                        <Users className="w-3.5 h-3.5" />
                        <span>Students · Researchers · Professionals</span>
                    </div>
                </div>
            </footer>
        </div>
    );
}
