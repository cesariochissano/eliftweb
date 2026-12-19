const VOICE_STORAGE_KEY = 'elift_driver_voice_enabled';

function pickPortugueseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
    const exactMz = voices.find((v) => v.lang.toLowerCase().startsWith('pt-mz'));
    if (exactMz) return exactMz;
    const exactPt = voices.find((v) => v.lang.toLowerCase().startsWith('pt-pt'));
    if (exactPt) return exactPt;
    const anyPt = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
    return anyPt ?? null;
}

class VoiceGuidanceController {
    private spokenMilestones = new Set<string>();

    isEnabled(): boolean {
        try {
            if (typeof window === 'undefined') return false;
            return window.localStorage.getItem(VOICE_STORAGE_KEY) !== 'false';
        } catch {
            return true;
        }
    }

    setEnabled(enabled: boolean): void {
        try {
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(VOICE_STORAGE_KEY, enabled ? 'true' : 'false');
            }
        } catch {
            // Ignore storage issues
        }
        if (!enabled) this.stop();
    }

    stop(): void {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore browser speech errors
            }
        }
    }

    resetMilestones(): void {
        this.spokenMilestones.clear();
    }

    speak(text: string, options?: { interrupt?: boolean; milestoneKey?: string }): void {
        if (!this.isEnabled() || typeof window === 'undefined' || !text.trim()) return;
        if (options?.milestoneKey) {
            if (this.spokenMilestones.has(options.milestoneKey)) return;
            this.spokenMilestones.add(options.milestoneKey);
        }

        if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') {
            return;
        }

        try {
            if (options?.interrupt) {
                window.speechSynthesis.cancel();
            }
            const utterance = new window.SpeechSynthesisUtterance(text);
            utterance.lang = 'pt-PT';
            utterance.rate = 1.02;
            utterance.pitch = 1.0;

            const voices = window.speechSynthesis.getVoices();
            const ptVoice = pickPortugueseVoice(voices);
            if (ptVoice) utterance.voice = ptVoice;

            window.speechSynthesis.speak(utterance);
        } catch {
            // Ignore speech synthesis restrictions on unsupported browsers
        }
    }

    playOfferChime(): void {
        if (typeof window === 'undefined') return;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        try {
            const ctx = new AudioCtx();
            const playTone = (freq: number, startOffset: number, duration: number) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
                gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
                gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + startOffset + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(ctx.currentTime + startOffset);
                osc.stop(ctx.currentTime + startOffset + duration + 0.02);
            };
            playTone(660, 0, 0.14);
            playTone(880, 0.16, 0.2);
            window.setTimeout(() => {
                void ctx.close().catch(() => undefined);
            }, 600);
        } catch {
            // Ignore browser AudioContext autoplay restrictions
        }
    }

    unlockAudio(): void {
        if (typeof window === 'undefined') return;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
            try {
                const ctx = new AudioCtx();
                if (ctx.state === 'suspended') {
                    void ctx.resume().catch(() => undefined);
                }
                const buffer = ctx.createBuffer(1, 1, 22050);
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(ctx.destination);
                source.start(0);
                window.setTimeout(() => {
                    void ctx.close().catch(() => undefined);
                }, 150);
            } catch {
                // Ignore restricted autoplay context
            }
        }
        if ('speechSynthesis' in window) {
            try {
                window.speechSynthesis.getVoices();
            } catch {
                // Ignore speech synthesis errors
            }
        }
    }
}

export const VoiceGuidanceService = new VoiceGuidanceController();
