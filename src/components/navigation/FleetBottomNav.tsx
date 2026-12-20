import React from 'react';
import { LayoutGrid, Truck, MapPin, Wallet, SlidersHorizontal } from 'lucide-react';
import { getMobileBucketForView, type FleetMobileBucket } from '../../services/fleet-core';
import type { FleetViewId } from '../../types/fleet';

interface FleetBottomNavProps {
    activeView: FleetViewId;
    onSelectView: (view: FleetViewId) => void;
    operationsAlertCount?: number;
    managementAlertCount?: number;
}

export const FleetBottomNav: React.FC<FleetBottomNavProps> = ({
    activeView,
    onSelectView,
    operationsAlertCount = 0,
    managementAlertCount = 0,
}) => {
    const activeBucket = getMobileBucketForView(activeView);

    const tabs: Array<{
        id: FleetMobileBucket;
        label: string;
        targetView: FleetViewId;
        icon: typeof LayoutGrid;
        badgeCount?: number;
    }> = [
        { id: 'overview', label: 'Início', targetView: 'overview', icon: LayoutGrid },
        {
            id: 'operations',
            label: 'Frota',
            targetView: activeBucket === 'operations' ? activeView : 'drivers',
            icon: Truck,
            badgeCount: operationsAlertCount,
        },
        { id: 'map', label: 'Mapa', targetView: 'map', icon: MapPin },
        { id: 'financials', label: 'Finanças', targetView: 'financials', icon: Wallet },
        {
            id: 'management',
            label: 'Gestão',
            targetView: activeBucket === 'management' ? activeView : 'documents',
            icon: SlidersHorizontal,
            badgeCount: managementAlertCount,
        },
    ];

    return (
        <nav
            aria-label="Navegação principal do frotista"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200/75 px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(16,27,13,0.05)]"
        >
            <div className="max-w-2xl mx-auto grid grid-cols-5 gap-1">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeBucket === tab.id;
                    const hasBadge = (tab.badgeCount ?? 0) > 0;

                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => onSelectView(tab.targetView)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-full transition-all active:scale-95 ${
                                isActive
                                    ? 'bg-[#10d772]/20 text-[#101b0d]'
                                    : 'text-gray-400 hover:text-[#101b0d] hover:bg-[#f7f8f6]'
                            }`}
                        >
                            <div className="relative">
                                <Icon
                                    size={19}
                                    strokeWidth={isActive ? 2.5 : 1.9}
                                    className={isActive ? 'text-[#0a9e52]' : 'text-current'}
                                />
                                {hasBadge && (
                                    <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center tabular-nums">
                                        {(tab.badgeCount ?? 0) > 9 ? '9+' : tab.badgeCount}
                                    </span>
                                )}
                            </div>
                            <span
                                className={`text-[10px] leading-none tracking-tight ${
                                    isActive ? 'font-extrabold text-[#101b0d]' : 'font-semibold'
                                }`}
                            >
                                {tab.label}
                            </span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
};
