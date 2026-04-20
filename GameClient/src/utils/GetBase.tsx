let resolvedBase: string | null = null;

export async function getBase(): Promise<string> {
    if (resolvedBase) return resolvedBase;

    const isDiscord = window.location.href.includes('discordsays.com')
        || window.location.href.includes('discord.com/activities');

    if (isDiscord) {
        resolvedBase = '/';  // Discord strips the subpath
    } else {
        resolvedBase = import.meta.env.BASE_URL; // '/tysiac/' on prod, '/' on dev
    }

    return resolvedBase;
}