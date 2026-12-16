import React from 'react';
import { MapPinOff, RotateCcw } from 'lucide-react';

interface MapErrorBoundaryProps {
    children: React.ReactNode;
    compact?: boolean;
}

interface MapErrorBoundaryState {
    hasError: boolean;
}

export class MapErrorBoundary extends React.Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
    constructor(props: MapErrorBoundaryProps) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError(): MapErrorBoundaryState {
        return { hasError: true };
    }

    componentDidCatch(error: Error) {
        console.error('Map rendering error:', error);
    }

    handleReset = () => {
        this.setState({ hasError: false });
    };

    render() {
        if (this.state.hasError) {
            return (
                <div
                    role="alert"
                    className={`w-full h-full bg-[#eef1ed] flex flex-col items-center justify-center text-center px-4 ${
                        this.props.compact ? 'py-6 gap-2' : 'py-12 gap-3'
                    }`}
                >
                    <div className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center text-gray-600">
                        <MapPinOff size={20} />
                    </div>
                    <div>
                        <p className="text-sm font-bold text-[#101b0d]">Não foi possível carregar o mapa</p>
                        {!this.props.compact && (
                            <p className="text-xs text-gray-500 mt-1">A sua viagem e controlos continuam activos em baixo.</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={this.handleReset}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#101b0d] hover:bg-gray-50 shadow-sm"
                    >
                        <RotateCcw size={13} />
                        Tentar mapa novamente
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}
