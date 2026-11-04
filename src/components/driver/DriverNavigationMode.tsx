import { motion } from 'framer-motion';
import { MessageSquare, Navigation, AlertTriangle, User, Phone, Shield } from 'lucide-react';
import type { TripDetails } from '../../types/trip';

interface DriverNavigationModeProps {
    trip: TripDetails;
    status: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS';
    isActionLoading?: boolean;
    actionError?: string | null;
    passengerName?: string;
    passengerPhone?: string | null;
    onAction: (action: string, payload?: any) => void;
    onNavigate: () => void;
}

export function DriverNavigationMode({ trip, status, isActionLoading = false, actionError, passengerName = 'Passageiro', passengerPhone, onAction, onNavigate }: DriverNavigationModeProps) {
    const isInProgress = status === 'IN_PROGRESS';

    return (
        <div className="fixed bottom-0 left-0 right-0 z-[600] pointer-events-none flex flex-col justify-end h-screen">

            {/* Top Info Cards (Floating) */}
            <div className="w-full p-4 pointer-events-auto mb-auto pt-16">
                {/* Navigation Strip */}
                <div className="bg-black text-white p-4 rounded-2xl shadow-lg flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                            <Navigation size={20} className="text-white" />
                        </div>
                        <div>
                            <p className="text-xs text-gray-400 uppercase font-bold">
                                {isInProgress ? 'Destino' : 'Recolha'}
                            </p>
                            <h3 className="font-bold text-lg line-clamp-1">
                                {isInProgress ? trip.destination.split(',')[0] : trip.origin.split(',')[0]}
                            </h3>
                        </div>
                    </div>
                    <button
                        onClick={onNavigate}
                        className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-blue-900/50"
                    >
                        Navegar
                    </button>
                </div>
            </div>

            {/* Bottom Controls */}
            <motion.div
                initial={{ y: 100 }}
                animate={{ y: 0 }}
                className="bg-white rounded-t-[2rem] shadow-[0_-10px_40px_rgba(0,0,0,0.15)] p-6 pointer-events-auto"
            >
                {/* Passenger Info */}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center">
                            <User size={20} className="text-gray-500" />
                        </div>
                        <div>
                            <h3 className="font-bold text-lg">{passengerName}</h3>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        {passengerPhone && (
                            <a href={`tel:${passengerPhone}`} aria-label="Ligar ao passageiro" className="w-12 h-12 bg-green-100 text-green-700 rounded-2xl flex items-center justify-center">
                                <Phone size={24} />
                            </a>
                        )}
                        <button
                            onClick={() => onAction('chat')}
                            className="w-12 h-12 bg-blue-100 text-blue-700 rounded-2xl flex items-center justify-center"
                        >
                            <MessageSquare size={24} />
                        </button>
                    </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-3">
                    {actionError && <p role="alert" className="text-sm text-red-600">{actionError}</p>}
                    {/* Primary Action Button (Slide Simulation) */}
                    <button
                        disabled={isActionLoading}
                        onClick={() => {
                            if (status === 'ACCEPTED') onAction('arrive');
                            else if (status === 'ARRIVED') onAction('start');
                            else if (status === 'IN_PROGRESS') onAction('complete');
                        }}
                        className={`
                            h-16 w-full rounded-2xl font-bold text-white text-xl shadow-lg
                            active:scale-95 transition-transform flex items-center justify-center gap-2
                            disabled:opacity-60 disabled:cursor-not-allowed
                            ${status === 'ACCEPTED' ? 'bg-blue-600' :
                                status === 'ARRIVED' ? 'bg-green-600' :
                                    'bg-black'}
                        `}
                    >
                        {isActionLoading ? 'A actualizar…' : status === 'ACCEPTED' ? '📍 Confirmar Chegada' : status === 'ARRIVED' ? '🚀 Iniciar Viagem' : '🏁 Finalizar Viagem'}
                    </button>

                    {/* Secondary Actions */}
                    <div className="grid grid-cols-2 gap-3 mt-2">
                        <button
                            disabled={isActionLoading}
                            onClick={() => onAction('cancel')}
                            className="h-12 rounded-xl bg-gray-50 text-red-500 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                            <AlertTriangle size={16} />
                            Cancelar
                        </button>
                        <a href="tel:112" className="h-12 rounded-xl bg-red-50 text-red-600 font-bold text-sm flex items-center justify-center gap-2">
                            <Shield size={16} />
                            SOS · 112
                        </a>
                    </div>
                </div>

            </motion.div>
        </div>
    );
}
