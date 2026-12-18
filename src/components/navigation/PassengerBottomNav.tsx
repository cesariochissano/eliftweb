import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Clock, Wallet, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface NavTab {
    id: string;
    label: string;
    path: string;
    icon: LucideIcon;
    matchPrefix: string;
}

const NAV_TABS: NavTab[] = [
    { id: 'home', label: 'Início', path: '/home', icon: Home, matchPrefix: '/home' },
    { id: 'trips', label: 'Viagens', path: '/passenger/trips', icon: Clock, matchPrefix: '/passenger/trips' },
    { id: 'wallet', label: 'Carteira', path: '/passenger/wallet', icon: Wallet, matchPrefix: '/passenger/wallet' },
    { id: 'account', label: 'Conta', path: '/passenger/menu', icon: User, matchPrefix: '/passenger/menu' },
];

interface PassengerBottomNavProps {
    mode?: 'fixed' | 'contained';
    className?: string;
}

export const PassengerBottomNav: React.FC<PassengerBottomNavProps> = ({
    mode = 'fixed',
    className = '',
}) => {
    const navigate = useNavigate();
    const { pathname } = useLocation();

    const positionClass =
        mode === 'contained'
            ? 'w-full shrink-0'
            : 'fixed bottom-0 left-0 right-0 z-40';

    return (
        <nav
            aria-label="Navegação principal do passageiro"
            className={`${positionClass} bg-white/95 backdrop-blur-md border-t border-gray-200/75 px-3 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(16,27,13,0.04)] ${className}`}
        >
            <div className="max-w-2xl mx-auto grid grid-cols-4 gap-1.5">
                {NAV_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = pathname === tab.path || pathname.startsWith(`${tab.matchPrefix}/`);

                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => navigate(tab.path)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-full transition-all active:scale-95 ${
                                isActive
                                    ? 'bg-[#10d772]/20 text-[#101b0d]'
                                    : 'text-gray-400 hover:text-[#101b0d] hover:bg-[#f7f8f6]'
                            }`}
                        >
                            <Icon
                                size={19}
                                strokeWidth={isActive ? 2.5 : 1.9}
                                className={isActive ? 'text-[#0a9e52]' : 'text-current'}
                            />
                            <span
                                className={`text-[10.5px] leading-none tracking-tight ${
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
