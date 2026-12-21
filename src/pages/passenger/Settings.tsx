import { useState } from 'react';
import { Globe, Shield, ChevronRight, FileText, Lock, KeyRound, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { ConfirmDialog, InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { useAuthStore } from '../../stores/useAuthStore';
import { useTripStore } from '../../stores/useTripStore';
import { supabase } from '../../lib/supabase';
import { OtherSessionsRevokeAction } from '../../components/auth/OtherSessionsRevokeAction';
import { DevicePermissionsSection } from '../../components/permissions/DevicePermissionsSection';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const LEGAL_LINKS = [
    { label: 'Termos e Condições', sec: 'termos', icon: FileText },
    { label: 'Política de Privacidade', sec: 'privacidade', icon: Lock },
    { label: 'Segurança nas Viagens', sec: 'seguranca', icon: Shield },
    { label: 'Protecção de Conta e Dados', sec: 'protecao', icon: KeyRound },
] as const;

export default function PassengerSettings() {
    const navigate = useNavigate();
    const { user, logout: authLogout } = useAuthStore();
    const tripStatus = useTripStore((s) => s.status);

    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const handleLogout = async () => {
        await authLogout('local');
        navigate('/', { replace: true });
    };

    const handleOpenDeleteDialog = () => {
        setFeedback(null);
        if (tripStatus !== 'IDLE') {
            setFeedback({
                type: 'error',
                text: 'Conclua ou cancele a viagem em curso antes de pedir a eliminação da conta.',
            });
            return;
        }
        setDeleteDialogOpen(true);
    };

    const handleConfirmAccountDeletion = async (reason?: string) => {
        setDeleteLoading(true);
        setFeedback(null);
        try {
            const activeUserId = user?.id || (await supabase.auth.getUser()).data.user?.id;
            if (!activeUserId) {
                throw new Error('Sessão expirada. Inicie sessão novamente.');
            }

            const ticketMessage = [
                'O utilizador solicitou o encerramento e eliminação definitiva da sua conta eLift.',
                reason ? `Motivo indicado: ${reason}` : 'Sem motivo adicional informado.',
            ].join('\n\n');

            const basePayload = {
                user_id: activeUserId,
                subject: 'Pedido de Eliminação de Conta',
                message: ticketMessage,
                trip_id: null,
                status: 'OPEN',
            };

            let { error: insertError } = await supabase
                .from('support_tickets')
                .insert({ ...basePayload, type: 'account_deletion' });

            if (insertError && /type|column/i.test(insertError.message || '')) {
                const retry = await supabase.from('support_tickets').insert(basePayload);
                insertError = retry.error;
            }

            if (insertError) throw insertError;

            setDeleteDialogOpen(false);
            setFeedback({
                type: 'ok',
                text: 'Pedido de eliminação registado. A nossa equipa irá processar e confirmar por e-mail.',
            });
        } catch (err) {
            setDeleteDialogOpen(false);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível registar o pedido de eliminação.',
            });
        } finally {
            setDeleteLoading(false);
        }
    };

    return (
        <MobilePageShell title="Definições">
            <div className="space-y-6 pb-4">
                <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

                {/* Real Permissions & GPS Calibration */}
                <DevicePermissionsSection role="passenger" />

                {/* App Preferences */}
                <section>
                    <h2 className="text-xs font-extrabold text-gray-500 mb-3 px-2 uppercase tracking-wider">Preferências da App</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80">
                        <div className="flex items-center justify-between p-4">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#101b0d]">
                                    <Globe size={18} />
                                </div>
                                <span className="font-bold text-sm text-[#101b0d]">Idioma</span>
                            </div>
                            <span className="text-sm font-semibold text-gray-500">Português (MZ)</span>
                        </div>
                    </div>
                </section>

                {/* Legal & Security */}
                <section>
                    <h2 className="text-xs font-extrabold text-gray-500 mb-3 px-2 uppercase tracking-wider">Legal e Segurança</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80 divide-y divide-gray-100">
                        {LEGAL_LINKS.map((item) => {
                            const Icon = item.icon;
                            return (
                                <button
                                    key={item.sec}
                                    type="button"
                                    className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors text-left"
                                    onClick={() => navigate(`/terms?sec=${item.sec}`)}
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600">
                                            <Icon size={17} />
                                        </div>
                                        <span className="font-medium text-sm text-gray-900">{item.label}</span>
                                    </div>
                                    <ChevronRight size={16} className="text-gray-400" />
                                </button>
                            );
                        })}

                        <OtherSessionsRevokeAction variant="row" />
                    </div>
                </section>

                {/* Account Danger / Sign Out */}
                <section className="space-y-3">
                    <h2 className="text-xs font-extrabold text-gray-500 px-2 uppercase tracking-wider">Gestão da Conta</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80">
                        <button
                            type="button"
                            className="w-full flex items-center justify-between p-4 hover:bg-red-50/40 transition-colors text-left"
                            onClick={handleOpenDeleteDialog}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center text-red-600">
                                    <Trash2 size={17} />
                                </div>
                                <div>
                                    <p className="font-bold text-sm text-red-600">Eliminar conta</p>
                                    <p className="text-[11px] text-gray-500">Solicitar encerramento definitivo dos dados</p>
                                </div>
                            </div>
                            <ChevronRight size={16} className="text-gray-400" />
                        </button>
                    </div>

                    <div className="pt-2">
                        <Button
                            variant="outline"
                            className="w-full rounded-full text-red-600 border-red-200 bg-white hover:bg-red-50 h-13 font-bold"
                            onClick={() => void handleLogout()}
                        >
                            Terminar sessão neste dispositivo
                        </Button>
                        <p className="text-center text-xs text-gray-400 mt-4">eLift Passageiro • v1.0</p>
                    </div>
                </section>
            </div>

            <ConfirmDialog
                open={deleteDialogOpen}
                title="Solicitar eliminação da conta?"
                description="Esta acção regista o pedido de encerramento definitivo da sua conta eLift. Perderá o acesso ao histórico de viagens, locais privados guardados e códigos promocionais activos."
                confirmLabel="Confirmar pedido"
                cancelLabel="Manter conta"
                tone="danger"
                loading={deleteLoading}
                promptLabel="Motivo (opcional)"
                promptPlaceholder="Diga-nos brevemente o motivo para melhorarmos o serviço..."
                onConfirm={(reason) => void handleConfirmAccountDeletion(reason)}
                onCancel={() => setDeleteDialogOpen(false)}
            />
        </MobilePageShell>
    );
}
