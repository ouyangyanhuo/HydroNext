type SettingReader = (key: string) => unknown;

/** Return only local paths, including after URL dot-segment normalization. */
export function localRedirect(value: unknown, origin: string) {
    if (typeof value !== 'string' || !value || /[\\\p{Cc}]/u.test(value)) return '';
    try {
        const url = value.startsWith('/') ? new URL(value, origin) : new URL(value);
        if (url.origin !== origin || url.username || url.password || url.pathname.startsWith('//')) return '';
        return url.pathname + url.search + url.hash;
    } catch {
        return '';
    }
}

export function isRegistrationEnabled(get: SettingReader) {
    return get('server.allowRegister') !== false;
}

export function isPasswordResetEnabled(get: SettingReader) {
    return get('server.login') !== false
        && ['smtp.host', 'smtp.user', 'smtp.pass', 'smtp.from'].every((key) => {
            const value = get(key);
            return typeof value === 'string' && value.trim().length > 0;
        });
}

export function getAccountCapabilities(get: SettingReader) {
    return {
        registrationEnabled: isRegistrationEnabled(get),
        passwordResetEnabled: isPasswordResetEnabled(get),
    };
}
