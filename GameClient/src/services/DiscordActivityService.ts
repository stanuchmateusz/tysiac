import type { DiscordSDK } from "@discord/embedded-app-sdk";
import AccountService, { notifyAuthChanged } from "./AccountService";

const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;
const backendUrl = import.meta.env.VITE_BACKEND_URL as string | undefined;
const redirectUri = (import.meta.env.VITE_DISCORD_REDIRECT_URI as string | undefined) || window.location.origin;

type DiscordAuthResponse = {
    access_token: string;
    expires_in: number;
    token_type: string;
    scope: string;
};

type DiscordUser = {
    id: string;
    username: string;
    discriminator?: string;
    avatar?: string;
};

/** Discord never answers when the client id is not the one of the running Activity. */
const READY_LIMIT = 10_000;

let sdk: DiscordSDK | null = null;
let cachedUser: DiscordUser | null = null;
let cachedToken: string | null = null;
let initPromise: Promise<DiscordUser | null> | null = null;
let embedded = false;
let cachedChannelId: string | null = null;

const exchangeCodeForToken = async (code: string): Promise<DiscordAuthResponse> => {
    if (!backendUrl) {
        throw new Error("VITE_BACKEND_URL is not defined");
    }

    const response = await fetch(`${backendUrl}/api/token`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            code,
            redirectUri
        })
    });

    if (!response.ok) {
        const body = await response.text();
        throw new Error(`Discord token exchange failed: ${response.status} ${body}`);
    }

    return response.json() as Promise<DiscordAuthResponse>;
};

const getState = () => {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
        return crypto.randomUUID();
    }
    return Math.random().toString(36).slice(2);
};

const hasDiscordFrame = (): boolean =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).has("frame_id");

export const DiscordActivityService = {
    isAvailable: (): boolean => !!clientId && hasDiscordFrame(),

    isEmbedded: (): boolean => embedded,

    initialize: async (): Promise<DiscordUser | null> => {
        if (initPromise) {
            return initPromise;
        }

        initPromise = (async () => {
            if (!clientId || !hasDiscordFrame()) {
                return null;
            }

            if (!sdk) {
                // Large, and needed only inside Discord.
                const { DiscordSDK } = await import("@discord/embedded-app-sdk");
                sdk = new DiscordSDK(clientId);
            }

            await Promise.race([
                sdk.ready(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("Discord does not answer")), READY_LIMIT)),
            ]);
            embedded = true;
            cachedChannelId = sdk.channelId;
            window.dispatchEvent(new Event("discord-layout-change"));

            const { code } = await sdk.commands.authorize({
                client_id: clientId,
                response_type: "code",
                scope: ["identify"],
                prompt: "none",
                state: getState()
            });

            const tokenResponse = await exchangeCodeForToken(code);
            cachedToken = tokenResponse.access_token;

            try {
                await AccountService.loginDiscord(tokenResponse.access_token);
                notifyAuthChanged();
            } catch (error) {
                console.error("Discord account login failed:", error);
            }

            const auth = await sdk.commands.authenticate({
                access_token: tokenResponse.access_token
            });

            cachedUser = auth.user as DiscordUser;
            window.dispatchEvent(new Event("discord-layout-change"));
            return cachedUser;
        })().catch(error => {
            console.error("Discord Activity init failed:", error);
            embedded = false;
            return null;
        });

        return initPromise;
    },

    getUser: () => cachedUser,
    getUserId: () => cachedUser?.id ?? null,
    getToken: () => cachedToken,

    getChannelId: async (): Promise<string | null> => {
        if (!sdk || !embedded) {
            return null;
        }

        if (cachedChannelId) {
            return cachedChannelId;
        }

        if (sdk.channelId) {
            cachedChannelId = sdk.channelId;
            return cachedChannelId;
        }

        return null;
    },

    getInstanceId: (): string | null => sdk?.instanceId ?? null,
};

export default DiscordActivityService;
