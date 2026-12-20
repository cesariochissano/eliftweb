import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Phone, ShieldAlert, FileText } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { EmergencySosModal } from '../../components/safety/EmergencySosModal';
import { useTripStore } from '../../stores/useTripStore';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function ReportAccident() {
    const navigate = useNavigate();
    const location = useLocation();
    const tripId = (location.state as { tripId?: string } | null)?.tripId;
    const tripDetails = useTripStore((state) => state.tripDetails);
    const userRole = useTripStore((state) => state.userRole);
    const [sosOpen, setSosOpen] = useState(false);

    return (
        <>
            <MobilePageShell title="Central SOS e Segurança" maxWidthClass="max-w-md">
                <div className="pt-2 flex flex-col items-center text-center">
                    <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mb-5">
                        <div className="w-14 h-14 bg-red-600 rounded-full flex items-center justify-center text-white">
                            <ShieldAlert size={28} />
                        </div>
                    </div>

                    <h2 className="text-2xl font-black text-[#101b0d] mb-2">Precisa de ajuda imediata?</h2>
                    <p className="text-sm text-gray-500 mb-6">
                        Contacte o 112 ou envie alerta rápido com a sua localização para os seus contactos de confiança e equipa eLift.
                    </p>

                    <div className="w-full space-y-3">
                        <a href="tel:112" className="block w-full">
                            <Button className="w-full h-14 rounded-full bg-red-600 hover:bg-red-700 text-white font-extrabold text-base shadow-lg shadow-red-600/20 flex items-center justify-center gap-2.5">
                                <Phone size={20} />
                                Ligar Emergência (112)
                            </Button>
                        </a>

                        <Button
                            type="button"
                            onClick={() => setSosOpen(true)}
                            className="w-full h-[52px] rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-sm flex items-center justify-center gap-2"
                        >
                            <ShieldAlert size={18} className="text-[#10d772]" />
                            Alertar Contactos de Emergência + Central
                        </Button>

                        <div className="relative py-3">
                            <div className="absolute inset-0 flex items-center">
                                <span className="w-full border-t border-gray-200" />
                            </div>
                            <div className="relative flex justify-center text-[11px] uppercase">
                                <span className="bg-[#f7f8f6] px-2 text-gray-400 font-bold">ou</span>
                            </div>
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            className="w-full h-12 rounded-full border border-gray-200 bg-white font-bold text-[#101b0d] hover:bg-gray-50 flex items-center justify-center gap-2"
                            onClick={() => navigate('/passenger/contact', {
                                state: {
                                    tripId,
                                    reportType: 'accident',
                                    initialSubject: 'Relato de Acidente em Viagem'
                                }
                            })}
                        >
                            <FileText size={16} />
                            Enviar Relato Escrito ao Suporte
                        </Button>
                    </div>
                </div>
            </MobilePageShell>

            <EmergencySosModal
                isOpen={sosOpen}
                onClose={() => setSosOpen(false)}
                trip={tripDetails}
                userRole={userRole === 'DRIVER' ? 'DRIVER' : 'PASSENGER'}
            />
        </>
    );
}
