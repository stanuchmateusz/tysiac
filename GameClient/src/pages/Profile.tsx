import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    FaGoogle,
    FaDiscord,
    FaKey,
    FaLock,
    FaUser,
    FaEnvelope,
    FaCheckCircle,
    FaTrash,
    FaExclamationTriangle,
    FaPaw,
    FaTimes
} from "react-icons/fa";
import AccountService, { type MyMatch, type Profile, type AuthConfig } from "../services/AccountService";
import MusicService from "../services/MusicService";
import Avatar from "../components/Avatar";
import AvatarPicker from "../components/AvatarPicker";
import { AVATARS, isKnownAvatar, setSelectedAvatar } from "../utils/Avatars";

const ProfilePage = () => {
    const navigate = useNavigate();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [matches, setMatches] = useState<MyMatch[]>([]);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);

    // Avatar state
    const [showAvatarPicker, setShowAvatarPicker] = useState(false);

    // Password management state
    const [showPasswordForm, setShowPasswordForm] = useState(false);
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [newPasswordRepeat, setNewPasswordRepeat] = useState("");

    // Delete account state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deleteConfirmNick, setDeleteConfirmNick] = useState("");

    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        AccountService.getMe()
            .then((me) => {
                if (!me) {
                    navigate("/", { replace: true });
                    return;
                }
                setProfile(me);
                setName(me.displayName);
                setEmail(me.email || "");
                return AccountService.getMatches().then(setMatches);
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Nie udało się wczytać profilu"));

        AccountService.getConfig()
            .then(setAuthConfig)
            .catch(() => setAuthConfig(null));
    }, [navigate]);

    // Handle Google OAuth link message from popup
    useEffect(() => {
        const handleMessage = async (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            if (event.data?.type === "google-auth-callback" && event.data.code) {
                setBusy(true);
                setError(null);
                try {
                    const redirectUri = `${window.location.origin}/auth/google/callback`;
                    const updated = await AccountService.loginGoogle({ code: event.data.code, redirectUri });
                    setProfile(updated);
                    setStatusMessage("Pomyślnie powiązano konto Google!");
                    MusicService.playClick();
                } catch (err) {
                    setError(err instanceof Error ? err.message : "Błąd podczas łączenia konta Google");
                } finally {
                    setBusy(false);
                }
            }
        };

        window.addEventListener("message", handleMessage);
        return () => window.removeEventListener("message", handleMessage);
    }, []);

    const saveDetails = async () => {
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            let updated = profile;
            if (name.trim() !== profile?.displayName) {
                updated = await AccountService.updateDisplayName(name.trim());
            }
            if ((email.trim() || null) !== (profile?.email || null)) {
                updated = await AccountService.updateEmail(email.trim() || null);
            }
            if (updated) {
                setProfile(updated);
                setName(updated.displayName);
                setEmail(updated.email || "");
                setStatusMessage("Zapisano dane profilu.");
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się zapisać danych");
        } finally {
            setBusy(false);
        }
    };

    const handleDeleteAvatar = async () => {
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            const updated = await AccountService.deleteAvatar();
            setProfile(updated);
            setStatusMessage("Awatar został pomyślnie usunięty.");
            MusicService.playClick();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się usunąć awatara");
        } finally {
            setBusy(false);
        }
    };

    const handleSelectAnimalAvatar = async (animalId: string) => {
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            setSelectedAvatar(animalId);
            const updated = await AccountService.updateAvatar(animalId);
            setProfile(updated);
            setShowAvatarPicker(false);
            const label = AVATARS.find((a) => a.id === animalId)?.label ?? animalId;
            setStatusMessage(`Ustawiono awatar: ${label}.`);
            MusicService.playClick();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się zapisać awatara");
        } finally {
            setBusy(false);
        }
    };

    const handleSavePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword.length < 6) {
            setError("Nowe hasło musi mieć co najmniej 6 znaków");
            return;
        }
        if (newPassword !== newPasswordRepeat) {
            setError("Wprowadzone hasła nie są identyczne");
            return;
        }

        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            const updated = await AccountService.setPassword(
                newPassword,
                profile?.hasPassword ? currentPassword : undefined
            );
            setProfile(updated);
            setShowPasswordForm(false);
            setCurrentPassword("");
            setNewPassword("");
            setNewPasswordRepeat("");
            setStatusMessage("Hasło zostało pomyślnie ustawione.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Błąd podczas zmiany hasła");
        } finally {
            setBusy(false);
        }
    };

    const linkGoogle = () => {
        const clientId = authConfig?.googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined);
        if (!clientId) {
            setError("Google OAuth nie jest skonfigurowane na tym serwerze.");
            return;
        }

        setError(null);
        const redirectUri = `${window.location.origin}/auth/google/callback`;
        const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20email%20profile&prompt=select_account`;

        const width = 500;
        const height = 620;
        const left = Math.max(0, (window.innerWidth - width) / 2 + window.screenX);
        const top = Math.max(0, (window.innerHeight - height) / 2 + window.screenY);

        window.open(
            googleAuthUrl,
            "google_oauth_popup",
            `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes`
        );
    };

    const addPasskey = async () => {
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            const updated = await AccountService.addPasskey();
            setProfile(updated);
            setStatusMessage("Klucz dostępu (Passkey) został dodany!");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się dodać klucza");
        } finally {
            setBusy(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (!profile || deleteConfirmNick.trim() !== profile.displayName) {
            setError("Wpisz poprawny pseudonim, aby potwierdzić usunięcie konta");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await AccountService.deleteAccount();
            MusicService.playClick();
            navigate("/", { replace: true });
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się usunąć konta");
            setShowDeleteModal(false);
        } finally {
            setBusy(false);
        }
    };

    if (!profile && !error) {
        return <p className="text-ink-soft p-6">Wczytywanie…</p>;
    }

    return (
        <div className="w-full flex justify-center p-3 sm:p-6">
            <article className="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
                <div className="flex justify-between items-center">
                    <Link to="/" className="link text-sm">← Powrót</Link>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm text-wine"
                        disabled={busy}
                        onClick={async () => {
                            setBusy(true);
                            try {
                                await AccountService.logout();
                                navigate("/", { replace: true });
                            } catch (err) {
                                setError(err instanceof Error ? err.message : "Nie udało się wylogować");
                            } finally {
                                setBusy(false);
                            }
                        }}
                    >
                        Wyloguj
                    </button>
                </div>

                {/* Sekcja profilu i awatara */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-6 p-4 rounded-lg bg-paper-2 border border-paper-edge/60">
                    <div className="flex items-center gap-4">
                        {profile?.avatar ? (
                            profile.avatar.startsWith("http://") || profile.avatar.startsWith("https://") ? (
                                <img
                                    src={profile.avatar}
                                    alt="Awatar"
                                    className="h-16 w-16 rounded-full border-2 border-brass/60 object-cover shadow-sm"
                                />
                            ) : (
                                <Avatar avatar={profile.avatar} seed={profile.id} size="xl" className="border-2 border-brass/60 rounded-full shadow-sm" />
                            )
                        ) : (
                            <div className="h-16 w-16 rounded-full bg-paper-edge/50 flex items-center justify-center text-ink-muted border border-paper-edge">
                                <FaUser size={28} />
                            </div>
                        )}
                        <div>
                            <h1 className="title text-2xl sm:text-3xl text-ink leading-tight">{profile?.displayName}</h1>
                            <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
                                {profile?.avatar ? (
                                    profile.avatar.startsWith("http://") || profile.avatar.startsWith("https://")
                                        ? (profile.googleLinked ? "Awatar z konta Google" : profile.discordLinked ? "Awatar z konta Discord" : "Awatar zewnętrzny")
                                        : `Wybrany zwierzak: ${AVATARS.find((a) => a.id === profile.avatar)?.label ?? profile.avatar}`
                                ) : (
                                    "Brak ustawionego awatara"
                                )}
                            </p>
                            {profile?.email && <p className="text-xs text-ink-soft mt-0.5">{profile.email}</p>}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm flex items-center gap-1.5"
                            onClick={() => setShowAvatarPicker((prev) => !prev)}
                            disabled={busy}
                        >
                            <FaPaw size={13} className="text-brass-dark" />
                            <span>{showAvatarPicker ? "Ukryj zwierzaki" : "Wybierz zwierzaka"}</span>
                        </button>
                        {profile?.avatar && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm text-wine hover:border-wine/50 flex items-center gap-1.5"
                                onClick={handleDeleteAvatar}
                                disabled={busy}
                                title="Usuń awatar"
                            >
                                <FaTrash size={12} />
                                <span>Usuń awatar</span>
                            </button>
                        )}
                    </div>
                </div>

                {showAvatarPicker && (
                    <div className="mt-3 p-4 rounded-lg bg-paper-2 border border-brass/40 shadow-inner animate-fade-in-fast">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-sm font-semibold text-ink">Wybierz zwierzaka jako swój awatar:</span>
                            <button
                                type="button"
                                className="text-xs link cursor-pointer"
                                onClick={() => setShowAvatarPicker(false)}
                            >
                                Zamknij
                            </button>
                        </div>
                        <AvatarPicker
                            value={profile?.avatar && isKnownAvatar(profile.avatar) ? profile.avatar : "fox"}
                            onChange={handleSelectAnimalAvatar}
                        />
                    </div>
                )}

                {statusMessage && (
                    <div className="mt-4 p-3 rounded bg-felt-500/10 border border-felt-500/30 text-felt-400 text-sm flex items-center gap-2">
                        <FaCheckCircle />
                        <span>{statusMessage}</span>
                    </div>
                )}
                {error && (
                    <div className="mt-4 p-3 rounded bg-wine/10 border border-wine/30 text-wine text-sm">
                        {error}
                    </div>
                )}

                {profile && (
                    <>
                        <hr className="rule my-6" />

                        {/* Dane konta */}
                        <h2 className="text-xl text-ink font-semibold mb-4">Dane konta</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                    Pseudonim
                                </label>
                                <input
                                    className="field"
                                    value={name}
                                    maxLength={25}
                                    onChange={(event) => setName(event.target.value)}
                                    placeholder="Pseudonim (3-25 znaków)"
                                />
                            </div>
                            <div>
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                    <FaEnvelope size={12} className="text-ink-muted" />
                                    Adres e-mail
                                </label>
                                <input
                                    type="email"
                                    className="field"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    placeholder="twoj@email.com"
                                />
                            </div>
                        </div>

                        <div className="mt-4">
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={busy || name.trim().length < 3}
                                onClick={saveDetails}
                            >
                                Zapisz dane
                            </button>
                        </div>

                        <hr className="rule my-6" />

                        {/* Metody logowania */}
                        <h2 className="text-xl text-ink font-semibold mb-4">Metody logowania i bezpieczeństwo</h2>
                        <div className="flex flex-col gap-3 text-sm">
                            {/* Hasło */}
                            <div className="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-col gap-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="flex items-center gap-2 text-ink font-medium">
                                        <FaLock className="text-ink-muted" />
                                        <span>Hasło tradycyjne: {profile.hasPassword ? "Aktywne" : "Brak hasła"}</span>
                                    </span>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setShowPasswordForm(!showPasswordForm)}
                                    >
                                        {profile.hasPassword ? (showPasswordForm ? "Anuluj" : "Zmień hasło") : (showPasswordForm ? "Anuluj" : "Ustaw hasło")}
                                    </button>
                                </div>

                                {showPasswordForm && (
                                    <form onSubmit={handleSavePassword} className="border-t border-paper-edge pt-3 flex flex-col gap-3">
                                        {profile.hasPassword && (
                                            <div>
                                                <label className="block text-xs text-ink-soft mb-1">Aktualne hasło</label>
                                                <input
                                                    type="password"
                                                    className="field"
                                                    value={currentPassword}
                                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                                    required
                                                />
                                            </div>
                                        )}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs text-ink-soft mb-1">Nowe hasło (min. 6 znaków)</label>
                                                <input
                                                    type="password"
                                                    className="field"
                                                    value={newPassword}
                                                    onChange={(e) => setNewPassword(e.target.value)}
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-ink-soft mb-1">Powtórz nowe hasło</label>
                                                <input
                                                    type="password"
                                                    className="field"
                                                    value={newPasswordRepeat}
                                                    onChange={(e) => setNewPasswordRepeat(e.target.value)}
                                                    required
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                                                {profile.hasPassword ? "Zmień hasło" : "Zapisz hasło"}
                                            </button>
                                        </div>
                                    </form>
                                )}
                            </div>

                            {/* Google */}
                            <div className="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-ink font-medium">
                                    <FaGoogle className="text-[#EA4335]" />
                                    <span>Konto Google: {profile.googleLinked ? "Połączone" : "Brak powiązania"}</span>
                                </span>
                                {!profile.googleLinked && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm flex items-center gap-1.5"
                                        disabled={busy}
                                        onClick={linkGoogle}
                                    >
                                        <FaGoogle className="text-[#EA4335]" size={12} />
                                        <span>Połącz z Google</span>
                                    </button>
                                )}
                            </div>

                            {/* Discord */}
                            <div className="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-ink font-medium">
                                    <FaDiscord className="text-[#5865F2]" />
                                    <span>Konto Discord: {profile.discordLinked ? "Połączone" : "Brak powiązania"}</span>
                                </span>
                            </div>

                            {/* Passkey */}
                            <div className="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-ink font-medium">
                                    <FaKey className="text-brass-dark" />
                                    <span>Klucz dostępu (Passkey): {profile.hasPasskey ? "Zapisano" : "Brak zapisanego klucza"}</span>
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={busy}
                                    onClick={addPasskey}
                                >
                                    Dodaj passkey
                                </button>
                            </div>
                        </div>

                        {/* Strefa niebezpieczna - Usuwanie konta */}
                        <hr className="rule my-8" />
                        <div className="p-4 sm:p-5 rounded-lg border border-wine/40 bg-wine/5 flex flex-col gap-3">
                            <div className="flex items-center gap-2 text-wine font-semibold text-lg">
                                <FaExclamationTriangle />
                                <span>Strefa niebezpieczna — Usuwanie konta</span>
                            </div>
                            <p className="text-sm text-ink-soft leading-relaxed">
                                Trwałe usunięcie konta spowoduje bezpowrotne skasowanie Twojego profilu, adresu e-mail, hasła, kluczy dostępu (Passkeys) oraz odłączenie kont zewnętrznych (Google, Discord). Twoja historia rozgrywek zostanie trwale zanonimizowana zgodnie z art. 17 RODO (prawo do bycia zapomnianym). Tej operacji nie można cofnąć.
                            </p>
                            <div className="pt-2">
                                <button
                                    type="button"
                                    className="btn btn-sm bg-wine text-white hover:bg-wine/90 border-transparent flex items-center gap-2 font-medium"
                                    disabled={busy}
                                    onClick={() => {
                                        setDeleteConfirmNick("");
                                        setShowDeleteModal(true);
                                        MusicService.playClick();
                                    }}
                                >
                                    <FaTrash size={13} />
                                    <span>Usuń konto</span>
                                </button>
                            </div>
                        </div>
                    </>
                )}

                <hr className="rule my-6" />
                <h2 className="text-xl text-ink mb-3 font-semibold">Ostatnie partie</h2>
                {matches.length === 0 && <p className="text-ink-soft">Brak zakończonych partii na tym koncie.</p>}
                <ul className="flex flex-col gap-3">
                    {matches.map((match) => (
                        <li key={match.gameId} className="text-sm text-ink-soft border-t border-paper-edge/40 pt-3">
                            <div className="flex flex-wrap justify-between gap-2">
                                <span className="text-ink font-medium">{match.won ? "Wygrana" : "Przegrana"} · {match.finalScore} pkt</span>
                                <span>{new Date(match.endedAt).toLocaleString()}</span>
                            </div>
                            <div className="mt-1">
                                {match.gameMode} · {match.seats.map((seat) => seat.nickname).join(", ")}
                            </div>
                        </li>
                    ))}
                </ul>
            </article>

            {/* Modal potwierdzenia usunięcia konta */}
            {showDeleteModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !busy) setShowDeleteModal(false);
                    }}
                >
                    <div className="panel panel-framed w-full max-w-md p-6 sm:p-8 relative shadow-2xl animate-fade-in-fast border-2 border-wine">
                        <button
                            type="button"
                            className="absolute top-4 right-4 text-ink-muted hover:text-ink transition-colors p-1"
                            onClick={() => {
                                if (!busy) setShowDeleteModal(false);
                            }}
                            aria-label="Zamknij"
                        >
                            <FaTimes size={16} />
                        </button>

                        <div className="flex items-center gap-3 text-wine mb-3">
                            <FaExclamationTriangle size={24} />
                            <h2 className="text-xl font-bold text-ink">Potwierdź usunięcie konta</h2>
                        </div>
                        <p className="text-sm text-ink-soft leading-relaxed mb-4">
                            Czy na pewno chcesz bezpowrotnie usunąć konto <strong className="text-ink">{profile?.displayName}</strong>?
                            Wszystkie Twoje poświadczenia, klucze dostępu i powiązania zostaną trwale skasowane.
                        </p>
                        <div className="mb-4">
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5">
                                Wpisz swój pseudonim (<span className="text-wine font-bold select-all">{profile?.displayName}</span>), aby potwierdzić:
                            </label>
                            <input
                                className="field"
                                value={deleteConfirmNick}
                                onChange={(e) => setDeleteConfirmNick(e.target.value)}
                                placeholder={profile?.displayName}
                                autoFocus
                            />
                        </div>
                        <div className="flex justify-end gap-3 pt-2">
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => setShowDeleteModal(false)}
                            >
                                Anuluj
                            </button>
                            <button
                                type="button"
                                className="btn btn-sm bg-wine text-white hover:bg-wine/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                                disabled={busy || deleteConfirmNick.trim() !== profile?.displayName}
                                onClick={handleDeleteAccount}
                            >
                                <FaTrash size={12} />
                                <span>{busy ? "Usuwanie..." : "Trwale usuń konto"}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ProfilePage;
