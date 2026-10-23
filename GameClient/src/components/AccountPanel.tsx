import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AccountService, { authChangedEvent, type Profile } from "../services/AccountService";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import AuthModal from "./modals/AuthModal";

type AccountPanelProps = {
    nickname: string;
    onNicknameChange: (nickname: string) => void;
};

const AccountPanel = ({ nickname, onNicknameChange }: AccountPanelProps) => {
    const { isEmbedded } = useDiscordLayout();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [authModalOpen, setAuthModalOpen] = useState(false);
    const [authModalMode, setAuthModalMode] = useState<"login" | "register">("login");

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
            setError(err instanceof Error ? err.message : "Błąd autoryzacji");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="w-full flex flex-col gap-3">
            {profile ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-ink flex items-center gap-2">
                        {profile.avatar && (
                            <img
                                src={profile.avatar}
                                alt=""
                                className="w-6 h-6 rounded-full border border-paper-edge object-cover"
                            />
                        )}
                        <span>
                            Zalogowano jako <span className="font-semibold">{profile.displayName}</span>
                        </span>
                    </span>
                    <span className="flex gap-3 items-center">
                        <Link to="/profile" className="link">Profil</Link>
                        <Link to="/ranking" className="link">Ranking</Link>
                        {!isEmbedded && (
                            <button
                                type="button"
                                className="link text-wine"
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
                        <div className="flex flex-wrap gap-2 items-center">
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={busy}
                                onClick={() => {
                                    setAuthModalMode("login");
                                    setAuthModalOpen(true);
                                }}
                            >
                                Zaloguj się
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => {
                                    setAuthModalMode("register");
                                    setAuthModalOpen(true);
                                }}
                            >
                                Załóż konto
                            </button>
                            <Link to="/ranking" className="btn btn-ghost btn-sm">Ranking</Link>
                        </div>
                    )}
                    {isEmbedded && (
                        <div className="flex justify-end">
                            <Link to="/ranking" className="link text-sm">Ranking</Link>
                        </div>
                    )}
                </div>
            )}
            {error && <p className="text-sm text-wine">{error}</p>}

            <AuthModal
                isOpen={authModalOpen}
                initialMode={authModalMode}
                initialNickname={nickname}
                onClose={() => setAuthModalOpen(false)}
                onSuccess={() => {
                    AccountService.getMe().then((me) => {
                        setProfile(me);
                        if (me?.displayName) onNicknameChange(me.displayName);
                    });
                }}
            />
        </div>
    );
};

export default AccountPanel;
