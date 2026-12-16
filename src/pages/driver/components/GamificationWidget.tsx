import { Zap, Trophy, Star, TrendingUp } from 'lucide-react';
import { Progress } from '../../../components/ui/progress';

interface GamificationWidgetProps {
    totalTrips: number;
    tripsToday?: number;
    earningsToday?: number;
    rating: number | null;
    acceptanceRate?: number | null;
}

export default function GamificationWidget({
    totalTrips = 0,
    tripsToday = 0,
    earningsToday = 0,
    rating = null,
    acceptanceRate = null,
}: GamificationWidgetProps) {
    let level = 'Bronze';
    let nextLevel = 'Prata';
    let target = 50;
    let progress = Math.min(100, (totalTrips / 50) * 100);
    let badgeTone = 'text-amber-700 bg-amber-50 border-amber-200/70';

    if (totalTrips >= 50 && totalTrips < 150) {
        level = 'Prata';
        nextLevel = 'Ouro';
        target = 150;
        progress = ((totalTrips - 50) / (150 - 50)) * 100;
        badgeTone = 'text-slate-700 bg-slate-100 border-slate-200';
    } else if (totalTrips >= 150) {
        level = 'Ouro';
        nextLevel = 'Diamante';
        target = 500;
        progress = Math.min(100, ((totalTrips - 150) / (500 - 150)) * 100);
        badgeTone = 'text-emerald-700 bg-[#10d772]/15 border-[#10d772]/40';
    }

    const isHighPriority = rating !== null && rating >= 4.8 && totalTrips >= 5;

    return (
        <div className="bg-white rounded-3xl p-4 shadow-sm border border-gray-200/80 space-y-4">
            <div className="flex justify-between items-start gap-3">
                <div className="flex items-center gap-3">
                    <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${badgeTone}`}>
                        <Trophy size={21} />
                    </div>
                    <div>
                        <div className="text-[10px] uppercase font-extrabold text-gray-400 tracking-wider">Nível da Conta</div>
                        <div className="font-black text-lg text-[#101b0d] leading-tight">{level}</div>
                    </div>
                </div>

                <div className="text-right">
                    <div className="flex items-center justify-end gap-1 text-[#101b0d] font-extrabold text-base">
                        {rating !== null ? rating.toFixed(2) : 'Novo'}
                        <Star fill={rating !== null ? '#eab308' : 'none'} className="text-amber-500" size={16} />
                    </div>
                    {isHighPriority && (
                        <div className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#0a9e52] bg-[#10d772]/15 px-2 py-0.5 rounded-full mt-1">
                            <Zap size={10} fill="currentColor" /> Prioridade Alta
                        </div>
                    )}
                </div>
            </div>

            <div>
                <div className="flex justify-between text-xs font-bold mb-1.5 text-gray-500">
                    <span>{totalTrips} {totalTrips === 1 ? 'viagem concluída' : 'viagens concluídas'}</span>
                    <span>Próx.: {nextLevel} ({target})</span>
                </div>
                <Progress value={progress} className="h-2 bg-gray-100" />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">Hoje</p>
                    <p className="text-sm font-black text-[#101b0d] mt-0.5">{tripsToday} {tripsToday === 1 ? 'corrida' : 'corridas'}</p>
                </div>
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">Faturado</p>
                    <p className="text-sm font-black text-[#0a9e52] mt-0.5">{earningsToday.toLocaleString('pt-MZ')} MT</p>
                </div>
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center justify-center gap-0.5">
                        <TrendingUp size={10} /> Aceite
                    </p>
                    <p className="text-sm font-black text-[#101b0d] mt-0.5">
                        {acceptanceRate !== null ? `${acceptanceRate}%` : '—'}
                    </p>
                </div>
            </div>
        </div>
    );
}
