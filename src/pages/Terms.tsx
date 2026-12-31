import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    Car,
    FileText,
    KeyRound,
    Lock,
    Mail,
    Percent,
    ShieldCheck,
    Truck,
    UserCheck,
    Users,
} from 'lucide-react';
import { MobilePageShell } from '../components/navigation/MobilePageShell';
import {
    ELIFT_LEGAL_SECTIONS,
    resolveLegalSection,
    type LegalSectionId,
} from './terms-sections';

const SECTION_ICON: Record<LegalSectionId, typeof FileText> = {
    termos: FileText,
    tipos: Car,
    comissoes: Percent,
    motoristas: UserCheck,
    passageiros: Users,
    frotas: Truck,
    privacidade: Lock,
    seguranca: ShieldCheck,
    protecao: KeyRound,
};

export default function Terms() {
    const [searchParams, setSearchParams] = useSearchParams();
    const activeId = resolveLegalSection(searchParams.get('sec'));
    const activeSection =
        ELIFT_LEGAL_SECTIONS.find((section) => section.id === activeId) ?? ELIFT_LEGAL_SECTIONS[0];
    const cardTopRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        cardTopRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, [activeId]);

    const handleSelectSection = (id: LegalSectionId) => {
        setSearchParams({ sec: id }, { replace: true });
    };

    const tabsHero = (
        <div
            role="tablist"
            aria-label="Documentos legais e segurança da eLift"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
            {ELIFT_LEGAL_SECTIONS.map((section) => {
                const isActive = section.id === activeId;
                const Icon = SECTION_ICON[section.id];
                return (
                    <button
                        key={section.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => handleSelectSection(section.id)}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-extrabold transition-all border ${
                            isActive
                                ? 'bg-[#10d772] text-[#101b0d] border-[#10d772] shadow-sm'
                                : 'bg-white/10 text-gray-200 border-white/15 hover:bg-white/15'
                        }`}
                    >
                        <Icon size={13} />
                        <span>{section.label}</span>
                    </button>
                );
            })}
        </div>
    );

    const ActiveIcon = SECTION_ICON[activeSection.id];

    return (
        <MobilePageShell
            title="Legal & Segurança"
            subtitle="Documentação oficial da plataforma eLift"
            maxWidthClass="max-w-2xl"
            heroContent={tabsHero}
        >
            <div ref={cardTopRef} className="space-y-4 pb-4">
                <div className="bg-white rounded-3xl border border-gray-200/80 p-5 sm:p-6 shadow-sm space-y-5">
                    <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
                        <div className="w-10 h-10 rounded-2xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                            <ActiveIcon size={19} />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-lg font-black text-[#101b0d] tracking-tight">
                                    {activeSection.title}
                                </h2>
                                <span className="text-[11px] font-bold text-gray-500 bg-[#f7f8f6] border border-gray-200/80 px-2.5 py-0.5 rounded-full">
                                    Atualizado em {activeSection.updatedAt}
                                </span>
                            </div>
                            <p className="text-xs sm:text-sm text-gray-600 mt-1.5 leading-relaxed">
                                {activeSection.summary}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-5">
                        {activeSection.articles.map((article) => (
                            <section key={article.heading} className="space-y-2">
                                <h3 className="text-sm sm:text-[15px] font-extrabold text-[#101b0d]">
                                    {article.heading}
                                </h3>
                                {article.paragraphs?.map((paragraph) => (
                                    <p
                                        key={paragraph}
                                        className="text-xs sm:text-sm text-gray-700 leading-relaxed"
                                    >
                                        {paragraph}
                                    </p>
                                ))}
                                {article.bullets && article.bullets.length > 0 && (
                                    <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-gray-700 leading-relaxed">
                                        {article.bullets.map((bullet) => (
                                            <li key={bullet}>{bullet}</li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        ))}
                    </div>

                    <div className="pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                            <Mail size={14} className="text-[#0a9e52] shrink-0" />
                            <span>
                                Dúvidas legais ou privacidade:{' '}
                                <a
                                    href="mailto:suporte@elift.co.mz"
                                    className="font-bold text-[#0a9e52] hover:underline"
                                >
                                    suporte@elift.co.mz
                                </a>
                            </span>
                        </div>
                        <span className="text-[11px] font-bold text-gray-400">
                            República de Moçambique
                        </span>
                    </div>
                </div>
            </div>
        </MobilePageShell>
    );
}
