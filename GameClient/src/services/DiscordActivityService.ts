import { DiscordSDK } from "@discord/embedded-app-sdk";

const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;
const backendUrl = import.meta.env.VITE_BACKEND_URL as string | undefined;
const redirectUri = (import.meta.env.VITE_DISCORD_REDIRECT_URI as string | undefined) ?? window.location.origin;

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

let sdk: DiscordSDK | null = null;
let cachedUser: DiscordUser | null = null;
let cachedToken: string | null = null;
let initPromise: Promise<DiscordUser | null> | null = null;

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

export const DiscordActivityService = {
    initialize: async (): Promise<DiscordUser | null> => {
        if (initPromise) {
            return initPromise;
        }

        initPromise = (async () => {
            if (!clientId) {
                console.warn("VITE_DISCORD_CLIENT_ID is not defined, skipping Discord Activity initialization");
                return null;
            }

            if (!sdk) {
                sdk = new DiscordSDK(clientId);
            }

            await sdk.ready();

            const { code } = await sdk.commands.authorize({
                client_id: clientId,
                response_type: "code",
                scope: ["identify"],
                prompt: "none",
                state: getState()
            });

            const tokenResponse = await exchangeCodeForToken(code);
            cachedToken = tokenResponse.access_token;

            const auth = await sdk.commands.authenticate({
                access_token: tokenResponse.access_token
            });

            cachedUser = auth.user as DiscordUser;
            console.log("Discord user authenticated:", cachedUser);
            return cachedUser;
        })().catch(error => {
            console.error("Discord Activity init failed:", error);
            return null;
        });

        return initPromise;
    },
    getUser: () => cachedUser,
    getUserId: () => cachedUser?.id ?? null,
    getToken: () => cachedToken,
};

export default DiscordActivityService;
