import React, { useState, useRef } from 'react';
import { History, ArrowUpRight, Home as HomeIcon, Briefcase, MapPin } from 'lucide-react';
import { ServiceGrid } from './ServiceGrid';
import { RecentActivityList } from './RecentActivityList';
import type { RepeatTripPayload } from './RecentActivityList';
import { motion } from 'framer-motion';
import { DynamicHeader } from './DynamicHeader';
import type { SavedPlace } from '../../types/trip';

interface HomeDashboardProps {
    userName: string;
    greeting: string;
    userAvatar: string | null;
    currentAddress: string;
    onMenuClick: () => void;
    onServiceSelect: (id: string) => void;
    onHistoryClick: () => void;
    onRequestClick: () => void;
    savedPlaces?: SavedPlace[];
    onSavedPlaceSelect?: (place: SavedPlace) => void;
    onRepeatTrip?: (trip: RepeatTripPayload) => void;
    selectedService?: string;
}

const containerVariants = {
    hidden: { opacity: 0 },
    show: {
        opacity: 1,
        transition: {
            staggerChildren: 0.1,
            delayChildren: 0.1
        }
    }
};

const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 }
};

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
    userName,
    userAvatar,
    currentAddress,
    greeting,
    onMenuClick,
    onServiceSelect,
    onHistoryClick,
    onRequestClick,
    savedPlaces = [],
    onSavedPlaceSelect,
    onRepeatTrip,
    selectedService = 'drive'
}) => {
    const [scrollY, setScrollY] = useState(0);
    const [isScrollingDown, setIsScrollingDown] = useState(false);
    const lastScrollY = useRef(0);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const current = e.currentTarget.scrollTop;
        const diff = current - lastScrollY.current;

        if (Math.abs(diff) > 5) {
            setIsScrollingDown(diff > 0);
        }

        setScrollY(current);
        lastScrollY.current = current;
    };

    const getPlaceIcon = (type: SavedPlace['type']) => {
        if (type === 'home') return <HomeIcon size={14} className="text-[#10d772]" />;
        if (type === 'work') return <Briefcase size={14} className="text-[#10d772]" />;
        return <MapPin size={14} className="text-[#10d772]" />;
    };

    return (
        <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="flex flex-col bg-[#f7f8f6] relative overflow-hidden h-full"
        >
            {/* Dynamic Header (Fixed Overlay) */}
            <DynamicHeader
                userAvatar={userAvatar}
                userName={userName}
                onMenuClick={onMenuClick}
                currentScrollY={scrollY}
                isScrollingDown={isScrollingDown}
            />

            {/* Scrollable Content */}
            <div
                className="flex-1 flex flex-col overflow-y-auto overscroll-contain no-scrollbar pb-28 w-full pt-[safe-top-h] mt-16"
                onScroll={handleScroll}
            >
                <div className="w-full max-w-[1200px] mx-auto flex flex-col">

                    {/* HERO TITLE */}
                    <motion.div variants={itemVariants} className="px-5 mt-1 mb-4">
                        <span className="text-sm text-gray-500 font-medium block mb-0.5">{greeting},</span>
                        <h1 className="font-bold text-[#101b0d] text-3xl leading-tight">
                            {userName}
                        </h1>
                    </motion.div>

                    {/* Dominant Banner Item */}
                    <motion.div variants={itemVariants} className="px-5 mb-5">
                        <button
                            type="button"
                            onClick={onRequestClick}
                            className="w-full min-h-[148px] sm:min-h-[172px] bg-[#101b0d] rounded-[26px] relative overflow-hidden flex flex-col items-start justify-between p-5 sm:p-6 shadow-lg shadow-green-900/10 group active:scale-[0.985] transition-transform text-left"
                        >
                            <div className="absolute inset-0 bg-gradient-to-br from-[#122817] via-[#0b1a10] to-[#06100a]" />
                            <div className="absolute -right-8 -top-14 w-44 h-44 rounded-full bg-[#10d772]/10 blur-3xl" />
                            <div className="relative z-10 w-full flex items-center justify-between gap-4">
                                <div className="min-w-0">
                                    <span className="inline-flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-full mb-3 border border-white/10 max-w-full">
                                        <div className="w-2 h-2 bg-[#10d772] rounded-full shrink-0" />
                                        <span className="text-xs font-medium text-white/90 truncate max-w-[220px]">
                                            {currentAddress.split(',')[0]}
                                        </span>
                                    </span>
                                    <h2 className="text-white text-[22px] sm:text-2xl font-bold leading-tight">
                                        Para onde vamos?<br /><span className="text-[#10d772]">A sua próxima viagem começa aqui.</span>
                                    </h2>
                                </div>
                                <div className="w-12 h-12 shrink-0 bg-white rounded-full flex items-center justify-center shadow-lg group-hover:translate-x-1 transition-transform">
                                    <ArrowUpRight className="text-[#101b0d] w-6 h-6" />
                                </div>
                            </div>
                        </button>
                    </motion.div>

                    {/* Saved Places Quick Chips */}
                    {savedPlaces.length > 0 && onSavedPlaceSelect && (
                        <motion.div variants={itemVariants} className="px-5 mb-4">
                            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                {savedPlaces.map((place) => (
                                    <button
                                        key={place.id}
                                        type="button"
                                        onClick={() => onSavedPlaceSelect(place)}
                                        className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white border border-gray-100 shadow-sm text-xs font-bold text-[#101b0d] hover:border-[#10d772] transition-colors active:scale-95"
                                    >
                                        {getPlaceIcon(place.type)}
                                        <span>{place.name}</span>
                                    </button>
                                ))}
                            </div>
                        </motion.div>
                    )}

                    {/* Service Grid */}
                    <motion.div variants={itemVariants} className="px-5 mb-6">
                        <ServiceGrid onSelectService={onServiceSelect} selectedService={selectedService} />
                    </motion.div>

                    {/* Recent Activity */}
                    <motion.div variants={itemVariants} className="px-5 pb-4">
                        <RecentActivityList onRepeatTrip={onRepeatTrip} />
                    </motion.div>
                </div>
            </div>

            {/* Bottom Action Bar */}
            <motion.div
                initial={{ y: 50, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="absolute bottom-0 left-0 right-0 z-50 flex gap-2 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#f7f8f6] via-[#f7f8f6]/95 to-transparent max-w-[1200px] mx-auto"
            >
                <button
                    type="button"
                    onClick={onHistoryClick}
                    aria-label="Histórico de viagens"
                    title="Minhas viagens"
                    className="w-12 h-12 bg-white rounded-2xl shadow-sm flex items-center justify-center active:scale-90 transition-all border border-gray-100"
                >
                    <History className="w-5 h-5 text-gray-900" />
                </button>

                <button
                    type="button"
                    onClick={onRequestClick}
                    className="flex-1 bg-white rounded-2xl shadow-sm h-12 px-4 flex items-center gap-3 active:scale-[0.98] transition-all border border-[#10d772]"
                >
                    <div className="w-2.5 h-2.5 bg-[#10d772] rounded-full shrink-0 shadow-sm" />
                    <span className="text-[15px] font-semibold text-gray-700 truncate text-left w-full">Definir destino</span>
                    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-gray-900 w-4 h-4"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    </div>
                </button>
            </motion.div>
        </motion.div>
    );
};
