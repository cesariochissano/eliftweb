import { DriverAccountPanel } from '../../components/driver/DriverAccountPanel';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function DriverProfile() {
    return (
        <MobilePageShell title="Conta do Motorista" maxWidthClass="max-w-xl">
            <DriverAccountPanel />
        </MobilePageShell>
    );
}
