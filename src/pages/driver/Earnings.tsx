import { DriverEarningsPanel } from '../../components/driver/DriverEarningsPanel';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function DriverEarnings() {
    return (
        <MobilePageShell title="Ganhos & Carteira" maxWidthClass="max-w-xl">
            <DriverEarningsPanel />
        </MobilePageShell>
    );
}
