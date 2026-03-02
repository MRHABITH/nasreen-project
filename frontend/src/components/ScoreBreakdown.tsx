import React from 'react';

interface LayerScores {
    exact_match: number;
    semantic: number;
    structural: number;
}

interface Props {
    layerScores: LayerScores;
    overallScore: number;
}

const LAYERS = [
    { key: 'exact_match', label: 'L1 — Exact Match', weight: '40%', color: 'bg-red-500' },
    { key: 'semantic', label: 'L2 — Semantic Sim (AI)', weight: '50%', color: 'bg-indigo-500' },
    { key: 'structural', label: 'L3 — Structural Context', weight: '10%', color: 'bg-yellow-500' },
] as const;

export default function ScoreBreakdown({ layerScores, overallScore }: Props) {
    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <h3 className="text-base font-bold text-gray-800 mb-1">Hybrid Detection Breakdown</h3>
            <p className="text-xs text-gray-400 mb-5">
                Final score = (Exact Match × 0.4) + (Semantic Sim × 0.5) + (Structural Context × 0.1)
            </p>

            <div className="space-y-4">
                {LAYERS.map(layer => {
                    const score = layerScores[layer.key] ?? 0;
                    return (
                        <div key={layer.key}>
                            <div className="flex justify-between items-center mb-1">
                                <div>
                                    <span className="text-sm font-semibold text-gray-700">{layer.label}</span>
                                    <span className="ml-2 text-xs text-gray-400">weight {layer.weight}</span>
                                </div>
                                <span className={`text-sm font-bold ${score >= 55 ? 'text-red-600' : score >= 30 ? 'text-orange-500' : 'text-green-600'}`}>
                                    {score.toFixed(1)}%
                                </span>
                            </div>
                            <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                                <div
                                    className={`h-2.5 rounded-full transition-all duration-700 ${layer.color}`}
                                    style={{ width: `${Math.min(score, 100)}%` }}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Overall composite */}
            <div className="mt-6 pt-4 border-t border-gray-100">
                <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-bold text-gray-800">Overall Composite Score</span>
                    <span className={`text-lg font-extrabold ${overallScore >= 40 ? 'text-red-600' : overallScore >= 20 ? 'text-orange-500' : 'text-green-600'}`}>
                        {overallScore.toFixed(1)}%
                    </span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
                    <div
                        className={`h-3 rounded-full transition-all duration-700 ${overallScore >= 40 ? 'bg-red-500' : overallScore >= 20 ? 'bg-orange-400' : 'bg-green-500'}`}
                        style={{ width: `${Math.min(overallScore, 100)}%` }}
                    />
                </div>
            </div>
        </div>
    );
}
