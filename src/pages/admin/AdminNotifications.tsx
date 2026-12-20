import { NotificationsPanel } from '../../components/notifications/NotificationsPanel';

export default function AdminNotifications() {
    return (
        <div className="space-y-6 max-w-3xl">
            <div>
                <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Notificações Admin</h1>
                <p className="text-sm text-gray-500">
                    Alertas SOS, respostas de utilizadores a tickets e eventos operacionais.
                </p>
            </div>
            <NotificationsPanel embedded />
        </div>
    );
}
