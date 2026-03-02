import React from 'react';

interface Props {
    sentences: Array<{
        sentence_id: number;
        sentence: string;
        final_score: number;
        label: string;
        matched_source?: string;
        explanation?: string;
    }>;
}

function getScoreStyle(score: number): string {
    if (score >= 75) return 'bg-red-200 border-l-4 border-red-500 text-red-900';
    if (score >= 55) return 'bg-orange-100 border-l-4 border-orange-400 text-orange-900';
    if (score >= 35) return 'bg-yellow-50 border-l-4 border-yellow-400 text-yellow-900';
    if (score >= 18) return 'bg-blue-50 border-l-4 border-blue-300 text-blue-900';
    return 'bg-white border-l-4 border-green-300 text-gray-800';
}

function getBadgeStyle(label: string): string {
    if (label === 'HIGH') return 'bg-red-500 text-white';
    if (label === 'MEDIUM') return 'bg-orange-400 text-white';
    if (label === 'LOW') return 'bg-yellow-400 text-gray-800';
    return 'bg-green-400 text-white';
}

export default function SimilarityHeatmap({ sentences }: Props) {
    const [tooltip, setTooltip] = React.useState<{ idx: number; visible: boolean }>({ idx: -1, visible: false });

    if (!sentences || sentences.length === 0) {
        return <p className="text-gray-400 text-sm text-center py-8">No sentence data available.</p>;
    }

    return (
        <div className="space-y-1">
            {/* Legend */}
            <div className="flex flex-wrap gap-3 mb-4 text-xs font-medium">
                {[
                    { label: 'Identical (≥75%)', cls: 'bg-red-200 border border-red-400' },
                    { label: 'High (55–75%)', cls: 'bg-orange-100 border border-orange-400' },
                    { label: 'Medium (35–55%)', cls: 'bg-yellow-50 border border-yellow-400' },
                    { label: 'Low (18–35%)', cls: 'bg-blue-50 border border-blue-300' },
                    { label: 'Original', cls: 'bg-white border border-green-300' },
                ].map(l => (
                    <span key={l.label} className={`px-2 py-0.5 rounded ${l.cls}`}>{l.label}</span>
                ))}
            </div>

            {/* Heatmap rows */}
            {sentences.map((item, idx) => (
                <div
                    key={item.sentence_id ?? idx}
                    className={`relative rounded p-3 cursor-pointer transition-all hover:shadow-md ${getScoreStyle(item.final_score)}`}
                    onMouseEnter={() => setTooltip({ idx, visible: true })}
                    onMouseLeave={() => setTooltip({ idx: -1, visible: false })}
                >
                    <div className="flex items-start gap-3">
                        {/* Score badge */}
                        <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${getBadgeStyle(item.label)}`}>
                            {item.final_score.toFixed(0)}%
                        </span>
                        {/* Sentence */}
                        <p className="text-sm leading-relaxed">{item.sentence}</p>
                    </div>

                    {/* Tooltip */}
                    {tooltip.visible && tooltip.idx === idx && item.matched_source && (
                        <div className="absolute z-50 left-0 top-full mt-1 w-full bg-gray-900 text-white text-xs p-3 rounded-lg shadow-xl">
                            <p className="font-bold mb-1 text-yellow-300">Matched Source:</p>
                            <p className="italic leading-relaxed">{item.matched_source.slice(0, 200)}{item.matched_source.length > 200 ? '...' : ''}</p>
                            <p className="mt-1 text-gray-400">{item.explanation}</p>
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}
