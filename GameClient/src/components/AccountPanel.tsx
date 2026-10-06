import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AccountService, { authChangedEvent, type Profile } from "../services/AccountService";
import { useDiscordLayout } from "../hooks/useDiscordLayout";

type AccountPanelProps = {
    nickname: string;
    onNicknameChange: (nickname: string) => void;
};

const AccountPanel = ({ nickname, onNicknameChange }: AccountPanelProps) => {
    const { isEmbedded } = useDiscordLayout();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        const load = () => {
            AccountService.getMe()
                .then((me) => {
                    if (cancelled) return;
                    setProfile(me);
                    if (me?.displayName) {
                        onNicknameChange(me.displayName);
                    }
                })
                .catch(() => {
                    if (!cancelled) setProfile(null);
                });
        };
        load();
        window.addEventListener(authChangedEvent, load);
        return () => {
            cancelled = true;
            window.removeEventListener(authChangedEvent, load);
        };
    }, [onNicknameChange]);

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się zalogować");
        } finally {
            setBusy(false);
        }
    };

    const passkeysAvailable = typeof window.PublicKeyCredential !== "undefined";

    return (
        <div className="w-full flex flex-col gap-3">
            {profile ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-ink">
                        Zalogowano jako <span className="font-semibold">{profile.displayName}</span>
                    </span>
                    <span className="flex gap-3">
                        <Link to="/profile" className="link">Profil</Link>
                        <Link to="/ranking" className="link">Ranking</Link>
                        {!isEmbedded && (
                            <button
                                type="button"
                                className="link"
                                disabled={busy}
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
                <div className="flex flex-col gap-2">
                    {!isEmbedded && (
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy || !passkeysAvailable || nickname.trim().length < 3}
                                onClick={() => run(async () => {
                                    await AccountService.registerPasskey(nickname.trim());
                                    window.location.reload();
                                })}
                            >
                                Załóż konto
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy || !passkeysAvailable}
                                onClick={() => run(async () => {
                                    await AccountService.loginPasskey();
                                    window.location.reload();
                                })}
                            >
                                Zaloguj passkey
                            </button>
                            <Link to="/ranking" className="btn btn-ghost btn-sm">Ranking</Link>
                        </div>
                    )}
                    {isEmbedded && (
                        <div className="flex justify-end">
                            <Link to="/ranking" className="link text-sm">Ranking</Link>
                        </div>
                    )}
                    {!isEmbedded && !passkeysAvailable && (
                        <p className="text-sm text-ink-muted">Ta przeglądarka nie obsługuje kluczy dostępu.</p>
                    )}
                </div>
            )}
            {error && <p className="text-sm text-wine">{error}</p>}
        </div>
    );
};

export default AccountPanel;
