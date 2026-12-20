import { PassengerBottomNav } from '../components/navigation/PassengerBottomNav';
import { NotificationsPanel } from '../components/notifications/NotificationsPanel';
import { MobilePageShell } from '../components/navigation/MobilePageShell';
import { useAuthStore } from '../stores/useAuthStore';

export default function NotificationsPage() {
    const role = useAuthStore((s) => s.profile?.role);
    const isPassenger = role === 'PASSENGER';

    return (
        <MobilePageShell
            title="Notificações"
            maxWidthClass="max-w-2xl"
            bottomNav={isPassenger ? <PassengerBottomNav mode="contained" /> : undefined}
        >
            <NotificationsPanel />
        </MobilePageShell>
    );
}
