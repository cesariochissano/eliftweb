import { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import { Button } from '../ui/button';
import car3d from '../../assets/3d/car_3d.png';
import { supabase } from '../../lib/supabase';

export interface RepeatTripPayload {
    origin: string;
    originLat?: number;
    originLng?: number;
    destination: string;
    destLat?: number;
    destLng?: number;
    serviceType?: string;
}

interface RecentActivityListProps {
    onRepeatTrip?: (trip: RepeatTripPayload) => void;
}

const SERVICE_LABELS: Record<string, string> = {
    drive: 'Lift Drive',
    txopela: 'Lift Txopela',
    bike: 'Lift Bike',
    carga: 'Lift Carga'
};

const timeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (seconds < 60) return 'Agora';
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min atrás`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h atrás`;
    return `${Math.floor(seconds / 86400)}d atrás`;
};

interface FormattedRecentTrip {
    id: string;
    driver: string;
    serviceLabel: string;
    serviceType: string;
    pickup: string;
    dest: string;
    originLat?: number;
    originLng?: number;
    destLat?: number;
    destLng?: number;
    avatar: string | null;
    date: string;
}

interface RawRecentTripRow {
    id: string;
    service_type?: string | null;
    origin_address: string;
    destination_address: string;
    origin_lat?: number | null;
    origin_lng?: number | null;
    dest_lat?: number | null;
    dest_lng?: number | null;
    created_at: string;
    driver?: {
        profiles?: {
            first_name?: string | null;
            last_name?: string | null;
            avatar_url?: string | null;
        } | null;
    } | null;
}

export const RecentActivityList = ({ onRepeatTrip }: RecentActivityListProps) => {
    const [trips, setTrips] = useState<FormattedRecentTrip[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchRecent = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                let rows: RawRecentTripRow[] | null = null;
                const relationalQuery = await supabase
                    .from('trips')
                    .select('*, driver:drivers(id, profiles(first_name, last_name, avatar_url))')
                    .eq('passenger_id', user.id)
                    .eq('status', 'COMPLETED')
                    .order('created_at', { ascending: false })
                    .limit(2);

                if (relationalQuery.error) {
                    const fallbackQuery = await supabase
                        .from('trips')
                        .select('*')
                        .eq('passenger_id', user.id)
                        .eq('status', 'COMPLETED')
                        .order('created_at', { ascending: false })
                        .limit(2);
                    rows = fallbackQuery.data as RawRecentTripRow[] | null;
                } else {
                    rows = relationalQuery.data as RawRecentTripRow[] | null;
                }

                if (rows) {
                    const formatted = rows.map((t): FormattedRecentTrip => {
                        const driverProfile = t.driver?.profiles;
                        const driverName = [driverProfile?.first_name, driverProfile?.last_name]
                            .filter(Boolean)
                            .join(' ')
                            .trim();
                        return {
                            id: t.id,
                            driver: driverName || 'Motorista eLift',
                            serviceLabel: SERVICE_LABELS[t.service_type || 'drive'] || 'Lift Drive',
                            serviceType: t.service_type || 'drive',
                            pickup: t.origin_address,
                            dest: t.destination_address,
                            originLat: typeof t.origin_lat === 'number' ? t.origin_lat : undefined,
                            originLng: typeof t.origin_lng === 'number' ? t.origin_lng : undefined,
                            destLat: typeof t.dest_lat === 'number' ? t.dest_lat : undefined,
                            destLng: typeof t.dest_lng === 'number' ? t.dest_lng : undefined,
                            avatar: driverProfile?.avatar_url || null,
                            date: t.created_at
                        };
                    });
                    setTrips(formatted);
                }
            } catch (err) {
                console.error('Error loading recent activity:', err);
            } finally {
                setLoading(false);
            }
        };
        void fetchRecent();
    }, []);

    if (loading || trips.length === 0) return null;

    return (
        <div className="w-full mt-4 px-1">
            <h3 className="text-lg font-bold text-[#101b0d] mb-3">Viagens recentes</h3>
            <div className="flex flex-col gap-3">
                {trips.map((item) => (
                    <div key={item.id} className="bg-white rounded-[1.2rem] p-4 shadow-sm border border-gray-100 relative overflow-hidden">
                        <div className="flex justify-between items-start mb-3 gap-2">
                            <div className="flex gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-full bg-gray-100 overflow-hidden flex items-center justify-center text-gray-500 shrink-0">
                                    {item.avatar ? (
                                        <img src={item.avatar} alt={item.driver} className="w-full h-full object-cover" />
                                    ) : (
                                        <User size={18} />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="font-extrabold text-[#101b0d] truncate">{item.serviceLabel}</span>
                                        <span className="text-[10px] text-gray-400 font-normal shrink-0">• {timeAgo(item.date)}</span>
                                    </div>
                                    <p className="text-xs text-gray-400 truncate">{item.driver}</p>
                                </div>
                            </div>
                            {onRepeatTrip && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onRepeatTrip({
                                        origin: item.pickup,
                                        originLat: item.originLat,
                                        originLng: item.originLng,
                                        destination: item.dest,
                                        destLat: item.destLat,
                                        destLng: item.destLng,
                                        serviceType: item.serviceType
                                    })}
                                    className="bg-green-50 text-[#10d772] hover:bg-green-100 hover:text-[#0eb35b] h-8 rounded-full text-[10px] font-bold px-3 shrink-0"
                                >
                                    Pedir novamente
                                </Button>
                            )}
                        </div>

                        {/* Route Info */}
                        <div className="grid grid-cols-2 gap-4 relative z-10 w-[75%]">
                            <div>
                                <p className="text-[10px] text-gray-400 mb-0.5">De</p>
                                <p className="text-sm font-bold text-[#101b0d] truncate">{item.pickup}</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-gray-400 mb-0.5">Para</p>
                                <p className="text-sm font-bold text-[#101b0d] truncate">{item.dest}</p>
                            </div>
                        </div>

                        <img
                            src={car3d}
                            alt=""
                            aria-hidden="true"
                            className="absolute -right-6 -bottom-6 w-32 h-32 object-contain opacity-20 pointer-events-none"
                        />
                    </div>
                ))}
            </div>
        </div>
    );
};
