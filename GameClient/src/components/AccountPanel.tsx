import { watch } from "../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import { A } from "@solidjs/router";
import AccountService, { authChangedEvent, type Profile } from "../services/AccountService";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import AuthModal from "./modals/AuthModal";

type AccountPanelProps = {
    nickname: string;
    onNicknameChange: (nickname: string) => void;
};

const AccountPanel = (props: AccountPanelProps) => {
    const discord = useDiscordLayout();
    const [profile, setProfile] = createSignal<Profile | null>(null);
    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);
    const [authModalOpen, setAuthModalOpen] = createSignal(false);
    const [authModalMode, setAuthModalMode] = createSignal<"login" | "register">("login");

    watch(() => [props.onNicknameChange], () => {
        let cancelled = false;
        const load = () => {
            AccountService.getMe()
                .then((me) => {
                    if (cancelled) return;
                    setProfile(me);
                    if (me?.displayName) {
                        props.onNicknameChange(me.displayName);
                    }
                })
                .catch(() => {
                    if (!cancelled) setProfile(null);
                });
        };
        load();
        window.addEventListener(authChangedEvent, load);
        onCleanup(() => {
            cancelled = true;
            window.removeEventListener(authChangedEvent, load);
        });
    });

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Błąd autoryzacji");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div class="w-full flex flex-col gap-3">
            {profile() ? (
                <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span class="text-ink flex items-center gap-2">
                        {profile()!.avatar && (
                            <img
                                src={profile()!.avatar!}
                                alt=""
                                class="w-6 h-6 rounded-full border border-paper-edge object-cover"
                            />
                        )}
                        <span>
                            Zalogowano jako <span class="font-semibold">{profile()!.displayName}</span>
                        </span>
                    </span>
                    <span class="flex gap-3 items-center">
                        <A href="/profile" class="link">Profil</A>
                        <A href="/ranking" class="link">Ranking</A>
                        {!discord.isEmbedded() && (
                            <button
                                type="button"
                                class="link text-wine"
                                disabled={busy()}
                                onClick={() => run(async () => {
                                    await AccountService.logout();
                                    setProfile(null);
                                    window.location.reload();
                                })}
                            >
                                Wyloguj
                            </button>
                        )}
                    </span>
                </div>
            ) : (
                <div class="flex flex-col gap-2">
                    {!discord.isEmbedded() && (
                        <div class="flex flex-wrap gap-2 items-center">
                            <button
                                type="button"
                                class="btn btn-primary btn-sm"
                                disabled={busy()}
                                onClick={() => {
                                    setAuthModalMode("login");
                                    setAuthModalOpen(true);
                                }}
                            >
                                Zaloguj się
                            </button>
                            <button
                                type="button"
                                class="btn btn-secondary btn-sm"
                                disabled={busy()}
                                onClick={() => {
                                    setAuthModalMode("register");
                                    setAuthModalOpen(true);
                                }}
                            >
                                Załóż konto
                            </button>
                            <A href="/ranking" class="btn btn-ghost btn-sm">Ranking</A>
                        </div>
                    )}
                    {discord.isEmbedded() && (
                        <div class="flex justify-end">
                            <A href="/ranking" class="link text-sm">Ranking</A>
                        </div>
                    )}
                </div>
            )}
            {error() && <p class="text-sm text-wine">{error()}</p>}

            <AuthModal
                isOpen={authModalOpen()}
                initialMode={authModalMode()}
                initialNickname={props.nickname}
                onClose={() => setAuthModalOpen(false)}
                onSuccess={() => {
                    AccountService.getMe().then((me) => {
                        setProfile(me);
                        if (me?.displayName) props.onNicknameChange(me.displayName);
                    });
                }}
            />
        </div>
    );
};

export default AccountPanel;
