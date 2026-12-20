import { useRef, useState } from 'react';
import { ArrowRight, MapPinned, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from '../ui/logo';
import { Button } from '../ui/button';
import { resolveHorizontalSwipeDelta, stepCarouselIndex } from '../../lib/carousel-helpers';
import car3d from '../../assets/3d/car_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

interface WelcomeOnboardingProps {
    onFinish: () => void;
}

const SLIDES = [
    {
        id: 'services',
        badge: 'Mobilidade & Entregas',
        title: 'Escolha como quer viajar ou enviar em Moçambique',
        description:
            'Drive, Txopela, Bike e Lift Carga num único aplicativo rápido, claro e pensado para o seu dia-a-dia.',
    },
    {
        id: 'safety',
        badge: 'Confiança Real',
        title: 'Código PIN no embarque e Central SOS dedicada',
        description:
            'Confirme cada viagem com PIN de 4 dígitos, partilhe alertas com até 3 contactos de confiança e avalie com transparência.',
    },
    {
        id: 'map',
        badge: 'Mapa Feito por Si',
        title: 'Guarde os seus locais e melhore o mapa da cidade',
        description:
            'Pesquise referências reais além de nomes de ruas, salve Casa e Trabalho privados e colabore para um mapa mais preciso.',
    },
] as const;

export function WelcomeOnboarding({ onFinish }: WelcomeOnboardingProps) {
    const [step, setStep] = useState(0);
    const touchStartRef = useRef<{ x: number; y: number } | null>(null);
    const current = SLIDES[step];
    const isLast = step === SLIDES.length - 1;

    return (
        <div className="min-h-dvh bg-[#101b0d] text-white flex flex-col justify-between px-5 sm:px-8 pt-header-safe pb-[max(24px,env(safe-area-inset-bottom))]">
            <header className="max-w-md w-full mx-auto pt-3 flex items-center justify-between">
                <Logo variant="dark" className="h-6" showRegisteredMark={false} />
                <button
                    type="button"
                    onClick={onFinish}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-extrabold text-gray-200 transition-colors"
                >
                    Saltar
                </button>
            </header>

            <main
                className="max-w-md w-full mx-auto my-auto py-8 space-y-8 touch-pan-y select-none"
                onTouchStart={(e) => {
                    const touch = e.touches[0];
                    if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
                }}
                onTouchEnd={(e) => {
                    const start = touchStartRef.current;
                    touchStartRef.current = null;
                    const touch = e.changedTouches[0];
                    if (!start || !touch) return;
                    const delta = resolveHorizontalSwipeDelta(start.x, start.y, touch.clientX, touch.clientY);
                    if (delta !== 0) {
                        setStep((prev) => stepCarouselIndex(prev, delta, SLIDES.length));
                    }
                }}
            >
                {/* Visual Illustration Area */}
                <div className="bg-white/5 border border-white/10 rounded-[2rem] p-6 min-h-[210px] flex items-center justify-center relative overflow-hidden">
                    <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-[#10d772]/20 blur-2xl pointer-events-none" />
                    {step === 0 && (
                        <div className="grid grid-cols-2 gap-4 w-full max-w-[260px] items-center justify-items-center">
                            <img src={car3d} alt="Lift Drive" className="w-24 h-16 object-contain" />
                            <img src={bike3d} alt="Lift Bike" className="w-20 h-16 object-contain" />
                            <img src={tuktuk3d} alt="Lift Txopela" className="w-20 h-16 object-contain" />
                            <img src={truck3d} alt="Lift Carga" className="w-24 h-16 object-contain" />
                        </div>
                    )}
                    {step === 1 && (
                        <div className="text-center space-y-3">
                            <div className="w-16 h-16 rounded-3xl bg-[#10d772] text-[#101b0d] flex items-center justify-center mx-auto shadow-lg">
                                <ShieldCheck size={32} />
                            </div>
                            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-black/50 border border-white/10 font-mono text-lg font-black tracking-[0.35em] text-[#10d772]">
                                4829
                            </div>
                            <p className="text-xs font-bold text-gray-300">
                                PIN de embarque · SOS 112 + 3 contactos
                            </p>
                        </div>
                    )}
                    {step === 2 && (
                        <div className="text-center space-y-3">
                            <div className="w-16 h-16 rounded-3xl bg-[#10d772]/20 border border-[#10d772]/40 text-[#10d772] flex items-center justify-center mx-auto">
                                <MapPinned size={30} />
                            </div>
                            <div className="flex flex-wrap justify-center gap-2 text-xs font-extrabold">
                                <span className="px-3 py-1.5 rounded-full bg-white text-[#101b0d]">Casa</span>
                                <span className="px-3 py-1.5 rounded-full bg-white text-[#101b0d]">Trabalho</span>
                                <span className="px-3 py-1.5 rounded-full bg-[#10d772] text-[#101b0d] inline-flex items-center gap-1">
                                    <Sparkles size={12} /> Melhorar Mapa
                                </span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Copy */}
                <div className="space-y-2.5">
                    <span className="inline-flex px-3 py-1 rounded-full bg-[#10d772]/15 text-[#10d772] text-[11px] font-extrabold uppercase tracking-wider">
                        {current.badge}
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-black leading-tight tracking-tight">
                        {current.title}
                    </h1>
                    <p className="text-sm text-gray-300 leading-relaxed">{current.description}</p>
                </div>
            </main>

            <footer className="max-w-md w-full mx-auto space-y-5">
                <div className="flex items-center justify-center gap-2">
                    {SLIDES.map((s, idx) => (
                        <button
                            key={s.id}
                            type="button"
                            aria-label={`Ir para ecrã ${idx + 1}`}
                            onClick={() => setStep(idx)}
                            className={`h-2 rounded-full transition-all ${
                                idx === step ? 'w-7 bg-[#10d772]' : 'w-2 bg-white/25'
                            }`}
                        />
                    ))}
                </div>

                <Button
                    type="button"
                    onClick={() => (isLast ? onFinish() : setStep((prev) => prev + 1))}
                    className="w-full h-14 rounded-full bg-white hover:bg-gray-100 text-[#101b0d] font-extrabold text-base justify-between px-5"
                >
                    <span>{isLast ? 'Começar na eLift' : 'Continuar'}</span>
                    <span className="w-9 h-9 rounded-full bg-[#10d772] text-[#101b0d] flex items-center justify-center">
                        <ArrowRight size={18} />
                    </span>
                </Button>
            </footer>
        </div>
    );
}
