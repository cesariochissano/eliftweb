export function buildUserPinElement(options: { isRequesting: boolean }): HTMLElement {
    const root = document.createElement('div');
    if (options.isRequesting) {
        root.style.cssText = 'position:relative;width:48px;height:48px;display:flex;align-items:center;justify-content:center;pointer-events:none;';
        root.innerHTML = `
            <div class="elift-radar-halo"></div>
            <div class="elift-radar-halo" style="animation-delay:0.95s;"></div>
            <div style="position:relative;z-index:2;width:22px;height:22px;border-radius:9999px;background:#10d772;border:4px solid #ffffff;box-shadow:0 4px 14px rgba(16,215,114,0.5);"></div>
        `;
        return root;
    }

    root.style.cssText = 'position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;pointer-events:none;';
    root.innerHTML = `
        <div style="position:absolute;inset:0;border-radius:9999px;background:rgba(16,215,114,0.22);"></div>
        <div style="position:relative;width:18px;height:18px;border-radius:9999px;background:#10d772;border:3.5px solid #ffffff;box-shadow:0 3px 10px rgba(16,27,13,0.32);"></div>
    `;
    return root;
}

export function buildPickupPinElement(label?: string): HTMLElement {
    const root = document.createElement('div');
    root.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none;';
    const pill = label
        ? `<div style="margin-bottom:4px;background:#ffffff;color:#101b0d;border:1px solid rgba(16,27,13,0.12);border-radius:9999px;padding:2px 8px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(16,27,13,0.16);">${label}</div>`
        : '';

    root.innerHTML = `
        ${pill}
        <svg width="32" height="36" viewBox="0 0 32 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 4px 8px rgba(16,27,13,0.28));">
            <ellipse cx="16" cy="33" rx="6.5" ry="2.5" fill="rgba(16,27,13,0.22)"/>
            <circle cx="16" cy="15" r="11" fill="#ffffff" stroke="#101b0d" stroke-width="2.5"/>
            <circle cx="16" cy="15" r="6" fill="#10d772"/>
            <path d="M16 26L16 32" stroke="#101b0d" stroke-width="2.6" stroke-linecap="round"/>
        </svg>
    `;
    return root;
}

export function buildDestinationPinElement(label?: string): HTMLElement {
    const root = document.createElement('div');
    root.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none;';
    const pill = label
        ? `<div style="margin-bottom:4px;background:#101b0d;color:#ffffff;border-radius:9999px;padding:2px 9px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(16,27,13,0.24);">${label}</div>`
        : '';

    root.innerHTML = `
        ${pill}
        <svg width="34" height="44" viewBox="0 0 34 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 5px 10px rgba(16,27,13,0.28));">
            <ellipse cx="17" cy="40.5" rx="7" ry="2.6" fill="rgba(16,27,13,0.24)"/>
            <path d="M17 3C9.8203 3 4 8.8203 4 16C4 24.85 13.78 34.95 16.22 37.33C16.65 37.75 17.35 37.75 17.78 37.33C20.22 34.95 30 24.85 30 16C30 8.8203 24.1797 3 17 3Z" fill="#101b0d" stroke="#ffffff" stroke-width="2.4"/>
            <circle cx="17" cy="16" r="6.2" fill="#10d772"/>
            <circle cx="17" cy="16" r="2.3" fill="#ffffff"/>
        </svg>
    `;
    return root;
}

export function buildMapPickPinElement(): HTMLElement {
    const root = document.createElement('div');
    root.style.cssText = 'position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none;';
    root.innerHTML = `
        <svg width="38" height="48" viewBox="0 0 38 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 6px 12px rgba(16,215,114,0.36));">
            <ellipse cx="19" cy="44" rx="7.5" ry="2.8" fill="rgba(16,27,13,0.26)"/>
            <path d="M19 4C11.268 4 5 10.268 5 18C5 27.6 15.65 38.4 18.2 40.88C18.64 41.31 19.36 41.31 19.8 40.88C22.35 38.4 33 27.6 33 18C33 10.268 26.732 4 19 4Z" fill="#10d772" stroke="#101b0d" stroke-width="2.6"/>
            <circle cx="19" cy="18" r="6.5" fill="#ffffff"/>
            <circle cx="19" cy="18" r="2.6" fill="#101b0d"/>
        </svg>
    `;
    return root;
}

export function buildEtaPillElement(minutes: number): HTMLElement {
    const root = document.createElement('div');
    root.style.cssText = `
        background:#ffffff;
        color:#101b0d;
        border:1px solid rgba(16,27,13,0.12);
        border-radius:9999px;
        padding:5px 11px;
        font-size:11px;
        font-weight:800;
        white-space:nowrap;
        box-shadow:0 4px 14px rgba(16,27,13,0.18);
        display:inline-flex;
        align-items:center;
        gap:6px;
        pointer-events:none;
    `;
    root.innerHTML = `
        <span style="width:7px;height:7px;border-radius:9999px;background:#10d772;display:inline-block;box-shadow:0 0 0 3px rgba(16,215,114,0.2);"></span>
        <span>${minutes} min</span>
    `;
    return root;
}
