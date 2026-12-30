export const authChangedEvent = "auth-changed";

export function notifyAuthChanged() {
    window.dispatchEvent(new Event(authChangedEvent));
}

const backendUrl = import.meta.env.VITE_BACKEND_URL as string | undefined;

export type Profile = {
    id: string;
    displayName: string;
    email?: string | null;
    avatar: string | null;
    discordLinked: boolean;
    googleLinked: boolean;
    hasPasskey: boolean;
    hasPassword: boolean;
};

export type AuthConfig = {
    googleClientId: string | null;
    discordClientId: string | null;
    googleEnabled: boolean;
    discordEnabled: boolean;
};

export type RankingEntry = {
    userId: string;
    displayName: string;
    games: number;
    wins: number;
    scoreSum: number;
    averageScore: number;
};

export type MatchSeat = {
    nickname: string;
    team: string;
    finalScore: number;
    isWinner: boolean;
    isBot: boolean;
};

export type MyMatch = {
    gameId: string;
    roomCode: string;
    gameMode: string;
    endedAt: string;
    finalScore: number;
    won: boolean;
    team: string;
    seats: MatchSeat[];
};

type CeremonyOptions = Record<string, unknown>;

const api = (path: string) => {
    if (!backendUrl) {
        throw new Error("VITE_BACKEND_URL is not defined");
    }
    return `${backendUrl}${path}`;
};

async function readError(response: Response): Promise<string> {
    try {
        const body = await response.json() as {
            error?: string;
            title?: string;
            errors?: Record<string, string[]>;
        };
        if (body.error) {
            return body.error;
        }
        const details = body.errors ? Object.values(body.errors).flat().filter(Boolean) : [];
        if (details.length > 0) {
            return details.join(" ");
        }
        return body.title || `Błąd ${response.status}`;
    } catch {
        return `Błąd ${response.status}`;
    }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
    return fetch(api(path), {
        credentials: "include",
        cache: "no-store",
        headers: {
            "Content-Type": "application/json",
            ...(init?.headers ?? {})
        },
        ...init
    });
}

function base64UrlToBuffer(value: string): ArrayBuffer {
    const pad = "=".repeat((4 - (value.length % 4)) % 4);
    const b64 = (value + pad).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

function bufferToBase64Url(value: ArrayBuffer): string {
    const bytes = new Uint8Array(value);
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function asString(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function prepareCreation(options: CeremonyOptions): PublicKeyCredentialCreationOptions {
    const user = (options.user ?? {}) as CeremonyOptions;
    const exclude = (options.excludeCredentials ?? []) as CeremonyOptions[];
    return {
        ...options,
        challenge: base64UrlToBuffer(asString(options.challenge)),
        user: {
            ...user,
            id: base64UrlToBuffer(asString(user.id)),
        },
        excludeCredentials: exclude.map((item) => ({
            ...item,
            id: base64UrlToBuffer(asString(item.id)),
        })),
    } as PublicKeyCredentialCreationOptions;
}

function prepareAssertion(options: CeremonyOptions): PublicKeyCredentialRequestOptions {
    const allow = (options.allowCredentials ?? []) as CeremonyOptions[];
    return {
        ...options,
        challenge: base64UrlToBuffer(asString(options.challenge)),
        allowCredentials: allow.map((item) => ({
            ...item,
            id: base64UrlToBuffer(asString(item.id)),
        })),
    } as PublicKeyCredentialRequestOptions;
}

function attestationPayload(credential: PublicKeyCredential) {
    const response = credential.response as AuthenticatorAttestationResponse;
    return {
        id: credential.id,
        rawId: bufferToBase64Url(credential.rawId),
        type: credential.type,
        clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
        response: {
            attestationObject: bufferToBase64Url(response.attestationObject),
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            transports: typeof response.getTransports === "function" ? response.getTransports() : []
        }
    };
}

function assertionPayload(credential: PublicKeyCredential) {
    const response = credential.response as AuthenticatorAssertionResponse;
    const userHandle = response.userHandle && response.userHandle.byteLength > 0
        ? bufferToBase64Url(response.userHandle)
        : undefined;
    return {
        id: credential.id,
        rawId: bufferToBase64Url(credential.rawId),
        type: credential.type,
        clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
        response: {
            authenticatorData: bufferToBase64Url(response.authenticatorData),
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            signature: bufferToBase64Url(response.signature),
            ...(userHandle ? { userHandle } : {})
        }
    };
}

async function ceremony(path: string, body: unknown): Promise<{ requestId: string; options: CeremonyOptions }> {
    const response = await send(path, { method: "POST", body: JSON.stringify(body) });
    if (!response.ok) {
        throw new Error(await readError(response));
    }
    return response.json() as Promise<{ requestId: string; options: CeremonyOptions }>;
}

export const AccountService = {
    getMe: async (): Promise<Profile | null> => {
        const response = await send("/api/me");
        if (response.status === 401) {
            return null;
        }
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    },

    updateDisplayName: async (displayName: string): Promise<Profile> => {
        const response = await send("/api/me", {
            method: "PATCH",
            body: JSON.stringify({ displayName })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    },

    /** One page of finished games, newest first. `before` is the last game we already have. */
    getMatches: async (before?: string): Promise<MyMatch[]> => {
        const response = await send("/api/me/matches" + (before ? `?before=${encodeURIComponent(before)}` : ""));
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<MyMatch[]>;
    },

    getRanking: async (): Promise<RankingEntry[]> => {
        const response = await send("/api/ranking");
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<RankingEntry[]>;
    },

    registerPasskey: async (displayName: string): Promise<Profile> => {
        const started = await ceremony("/api/auth/register/options", { displayName });
        const credential = await navigator.credentials.create({
            publicKey: prepareCreation(started.options)
        }) as PublicKeyCredential | null;
        if (!credential) {
            throw new Error("Anulowano tworzenie klucza");
        }
        const response = await send("/api/auth/register", {
            method: "POST",
            body: JSON.stringify({
                requestId: started.requestId,
                attestation: attestationPayload(credential)
            })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    },

    loginPasskey: async (): Promise<Profile> => {
        const started = await ceremony("/api/auth/login/options", {});
        const credential = await navigator.credentials.get({
            publicKey: prepareAssertion(started.options)
        }) as PublicKeyCredential | null;
        if (!credential) {
            throw new Error("Anulowano logowanie");
        }
        const response = await send("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({
                requestId: started.requestId,
                assertion: assertionPayload(credential)
            })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    },

    addPasskey: async (): Promise<Profile> => {
        const started = await ceremony("/api/auth/passkeys/options", {});
        const credential = await navigator.credentials.create({
            publicKey: prepareCreation(started.options)
        }) as PublicKeyCredential | null;
        if (!credential) {
            throw new Error("Anulowano tworzenie klucza");
        }
        const response = await send("/api/auth/passkeys", {
            method: "POST",
            body: JSON.stringify({
                requestId: started.requestId,
                attestation: attestationPayload(credential)
            })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    },

    getConfig: async (): Promise<AuthConfig> => {
        const response = await send("/api/auth/config");
        if (!response.ok) {
            return {
                googleClientId: null,
                discordClientId: null,
                googleEnabled: false,
                discordEnabled: false
            };
        }
        return response.json() as Promise<AuthConfig>;
    },

    registerPassword: async (displayName: string, password: string, email?: string): Promise<Profile> => {
        const response = await send("/api/auth/register/password", {
            method: "POST",
            body: JSON.stringify({ displayName, password, email: email?.trim() || undefined })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    loginPassword: async (login: string, password: string): Promise<Profile> => {
        const response = await send("/api/auth/login/password", {
            method: "POST",
            body: JSON.stringify({ login, password })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    loginGoogle: async (payload: { code?: string; redirectUri?: string; idToken?: string; accessToken?: string }): Promise<Profile> => {
        const response = await send("/api/auth/google", {
            method: "POST",
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    setPassword: async (newPassword: string, currentPassword?: string): Promise<Profile> => {
        const response = await send("/api/me/password", {
            method: "POST",
            body: JSON.stringify({
                newPassword,
                currentPassword: currentPassword || undefined
            })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    updateEmail: async (email: string | null): Promise<Profile> => {
        const response = await send("/api/me", {
            method: "PATCH",
            body: JSON.stringify({ email })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    updateAvatar: async (avatar: string | null): Promise<Profile> => {
        const response = await send("/api/me", {
            method: "PATCH",
            body: JSON.stringify({ avatar, clearAvatar: avatar === null })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    deleteAvatar: async (): Promise<Profile> => {
        const response = await send("/api/me/avatar", {
            method: "DELETE"
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        const profile = await response.json() as Profile;
        notifyAuthChanged();
        return profile;
    },

    deleteAccount: async (): Promise<void> => {
        const response = await send("/api/me", {
            method: "DELETE"
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        notifyAuthChanged();
    },

    logout: async (): Promise<void> => {
        const response = await send("/api/auth/logout", { method: "POST" });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        notifyAuthChanged();
    },

    loginDiscord: async (accessToken: string): Promise<Profile> => {
        const response = await send("/api/auth/discord", {
            method: "POST",
            body: JSON.stringify({ accessToken })
        });
        if (!response.ok) {
            throw new Error(await readError(response));
        }
        return response.json() as Promise<Profile>;
    }
};

export default AccountService;
