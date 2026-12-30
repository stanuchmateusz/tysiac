import { createSignal, onCleanup, onMount } from "solid-js";
import { A, useNavigate } from "@solidjs/router";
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
} from "../components/icons";
import AccountService, { type MyMatch, type Profile, type AuthConfig } from "../services/AccountService";
import MusicService from "../services/MusicService";
import Avatar from "../components/Avatar";
import AvatarPicker from "../components/AvatarPicker";
import { AVATARS, isKnownAvatar, setSelectedAvatar } from "../utils/Avatars";

const ProfilePage = () => {
    const navigate = useNavigate();
    const [profile, setProfile] = createSignal<Profile | null>(null);
    const [matches, setMatches] = createSignal<MyMatch[]>([]);
    const [name, setName] = createSignal("");
    const [email, setEmail] = createSignal("");
    const [authConfig, setAuthConfig] = createSignal<AuthConfig | null>(null);

    // Avatar state
    const [showAvatarPicker, setShowAvatarPicker] = createSignal(false);

    // Password management state
    const [showPasswordForm, setShowPasswordForm] = createSignal(false);
    const [currentPassword, setCurrentPassword] = createSignal("");
    const [newPassword, setNewPassword] = createSignal("");
    const [newPasswordRepeat, setNewPasswordRepeat] = createSignal("");

    // Delete account state
    const [showDeleteModal, setShowDeleteModal] = createSignal(false);
    const [deleteConfirmNick, setDeleteConfirmNick] = createSignal("");

    const [statusMessage, setStatusMessage] = createSignal<string | null>(null);
    const [error, setError] = createSignal<string | null>(null);
    const [busy, setBusy] = createSignal(false);

    onMount(() => {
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
    });

    // Handle Google OAuth link message from popup
    onMount(() => {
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
        onCleanup(() => window.removeEventListener("message", handleMessage));
    });

    const saveDetails = async () => {
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            let updated = profile();
            if (name().trim() !== profile()?.displayName) {
                updated = await AccountService.updateDisplayName(name().trim());
            }
            if ((email().trim() || null) !== (profile()?.email || null)) {
                updated = await AccountService.updateEmail(email().trim() || null);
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

    const handleSavePassword = async (e: SubmitEvent) => {
        e.preventDefault();
        if (newPassword().length < 6) {
            setError("Nowe hasło musi mieć co najmniej 6 znaków");
            return;
        }
        if (newPassword() !== newPasswordRepeat()) {
            setError("Wprowadzone hasła nie są identyczne");
            return;
        }

        setBusy(true);
        setError(null);
        setStatusMessage(null);
        try {
            const updated = await AccountService.setPassword(
                newPassword(),
                profile()?.hasPassword ? currentPassword() : undefined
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
        const clientId = authConfig()?.googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined);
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
        if (!profile() || deleteConfirmNick().trim() !== profile()!.displayName) {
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

    return <>{!profile() && !error() ? <p class="text-ink-soft p-6">Wczytywanie…</p> : (
        <div class="w-full flex justify-center p-3 sm:p-6">
            <article class="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
                <div class="flex justify-between items-center">
                    <A href="/" class="link text-sm">← Powrót</A>
                    <button
                        type="button"
                        class="btn btn-secondary btn-sm text-wine"
                        disabled={busy()}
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
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-6 p-4 rounded-lg bg-paper-2 border border-paper-edge/60">
                    <div class="flex items-center gap-4">
                        {profile()?.avatar ? (
                            profile()!.avatar!.startsWith("http://") || profile()!.avatar!.startsWith("https://") ? (
                                <img
                                    src={profile()!.avatar!}
                                    alt="Awatar"
                                    class="h-16 w-16 rounded-full border-2 border-brass/60 object-cover shadow-sm"
                                />
                            ) : (
                                <Avatar avatar={profile()!.avatar} seed={profile()!.id} size="xl" class="border-2 border-brass/60 rounded-full shadow-sm" />
                            )
                        ) : (
                            <div class="h-16 w-16 rounded-full bg-paper-edge/50 flex items-center justify-center text-ink-muted border border-paper-edge">
                                <FaUser size={28} />
                            </div>
                        )}
                        <div>
                            <h1 class="title text-2xl sm:text-3xl text-ink leading-tight">{profile()?.displayName}</h1>
                            <p class="text-xs sm:text-sm text-ink-muted mt-0.5">
                                {profile()?.avatar ? (
                                    profile()!.avatar!.startsWith("http://") || profile()!.avatar!.startsWith("https://")
                                        ? (profile()!.googleLinked ? "Awatar z konta Google" : profile()!.discordLinked ? "Awatar z konta Discord" : "Awatar zewnętrzny")
                                        : `Wybrany zwierzak: ${AVATARS.find((a) => a.id === profile()!.avatar)?.label ?? profile()!.avatar}`
                                ) : (
                                    "Brak ustawionego awatara"
                                )}
                            </p>
                            {profile()?.email && <p class="text-xs text-ink-soft mt-0.5">{profile()!.email}</p>}
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        <button
                            type="button"
                            class="btn btn-secondary btn-sm flex items-center gap-1.5"
                            onClick={() => setShowAvatarPicker((prev) => !prev)}
                            disabled={busy()}
                        >
                            <FaPaw size={13} class="text-brass-dark" />
                            <span>{showAvatarPicker() ? "Ukryj zwierzaki" : "Wybierz zwierzaka"}</span>
                        </button>
                        {profile()?.avatar && (
                            <button
                                type="button"
                                class="btn btn-secondary btn-sm text-wine hover:border-wine/50 flex items-center gap-1.5"
                                onClick={handleDeleteAvatar}
                                disabled={busy()}
                                title="Usuń awatar"
                            >
                                <FaTrash size={12} />
                                <span>Usuń awatar</span>
                            </button>
                        )}
                    </div>
                </div>

                {showAvatarPicker() && (
                    <div class="mt-3 p-4 rounded-lg bg-paper-2 border border-brass/40 shadow-inner animate-fade-in-fast">
                        <div class="flex items-center justify-between mb-3">
                            <span class="text-sm font-semibold text-ink">Wybierz zwierzaka jako swój awatar:</span>
                            <button
                                type="button"
                                class="text-xs link cursor-pointer"
                                onClick={() => setShowAvatarPicker(false)}
                            >
                                Zamknij
                            </button>
                        </div>
                        <AvatarPicker
                            value={profile()?.avatar && isKnownAvatar(profile()!.avatar) ? profile()!.avatar! : "fox"}
                            onChange={handleSelectAnimalAvatar}
                        />
                    </div>
                )}

                {statusMessage() && (
                    <div class="mt-4 p-3 rounded bg-felt-500/10 border border-felt-500/30 text-felt-400 text-sm flex items-center gap-2">
                        <FaCheckCircle />
                        <span>{statusMessage()}</span>
                    </div>
                )}
                {error() && (
                    <div class="mt-4 p-3 rounded bg-wine/10 border border-wine/30 text-wine text-sm">
                        {error()}
                    </div>
                )}

                {profile() && (
                    <>
                        <hr class="rule my-6" />

                        {/* Dane konta */}
                        <h2 class="text-xl text-ink font-semibold mb-4">Dane konta</h2>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                    Pseudonim
                                </label>
                                <input
                                    class="field"
                                    value={name()}
                                    maxlength={25}
                                    onInput={(event) => setName(event.target.value)}
                                    placeholder="Pseudonim (3-25 znaków)"
                                />
                            </div>
                            <div>
                                <label class="flex items-center gap-1.5 text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                    <FaEnvelope size={12} class="text-ink-muted" />
                                    Adres e-mail
                                </label>
                                <input
                                    type="email"
                                    class="field"
                                    value={email()}
                                    onInput={(event) => setEmail(event.target.value)}
                                    placeholder="twoj@email.com"
                                />
                            </div>
                        </div>

                        <div class="mt-4">
                            <button
                                type="button"
                                class="btn btn-primary btn-sm"
                                disabled={busy() || name().trim().length < 3}
                                onClick={saveDetails}
                            >
                                Zapisz dane
                            </button>
                        </div>

                        <hr class="rule my-6" />

                        {/* Metody logowania */}
                        <h2 class="text-xl text-ink font-semibold mb-4">Metody logowania i bezpieczeństwo</h2>
                        <div class="flex flex-col gap-3 text-sm">
                            {/* Hasło */}
                            <div class="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-col gap-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <span class="flex items-center gap-2 text-ink font-medium">
                                        <FaLock class="text-ink-muted" />
                                        <span>Hasło tradycyjne: {profile()!.hasPassword ? "Aktywne" : "Brak hasła"}</span>
                                    </span>
                                    <button
                                        type="button"
                                        class="btn btn-secondary btn-sm"
                                        onClick={() => setShowPasswordForm(!showPasswordForm())}
                                    >
                                        {profile()!.hasPassword ? (showPasswordForm() ? "Anuluj" : "Zmień hasło") : (showPasswordForm() ? "Anuluj" : "Ustaw hasło")}
                                    </button>
                                </div>

                                {showPasswordForm() && (
                                    <form onSubmit={handleSavePassword} class="border-t border-paper-edge pt-3 flex flex-col gap-3">
                                        {profile()!.hasPassword && (
                                            <div>
                                                <label class="block text-xs text-ink-soft mb-1">Aktualne hasło</label>
                                                <input
                                                    type="password"
                                                    class="field"
                                                    value={currentPassword()}
                                                    onInput={(e) => setCurrentPassword(e.target.value)}
                                                    required
                                                />
                                            </div>
                                        )}
                                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label class="block text-xs text-ink-soft mb-1">Nowe hasło (min. 6 znaków)</label>
                                                <input
                                                    type="password"
                                                    class="field"
                                                    value={newPassword()}
                                                    onInput={(e) => setNewPassword(e.target.value)}
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <label class="block text-xs text-ink-soft mb-1">Powtórz nowe hasło</label>
                                                <input
                                                    type="password"
                                                    class="field"
                                                    value={newPasswordRepeat()}
                                                    onInput={(e) => setNewPasswordRepeat(e.target.value)}
                                                    required
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                                                {profile()!.hasPassword ? "Zmień hasło" : "Zapisz hasło"}
                                            </button>
                                        </div>
                                    </form>
                                )}
                            </div>

                            {/* Google */}
                            <div class="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span class="flex items-center gap-2 text-ink font-medium">
                                    <FaGoogle class="text-[#EA4335]" />
                                    <span>Konto Google: {profile()!.googleLinked ? "Połączone" : "Brak powiązania"}</span>
                                </span>
                                {!profile()!.googleLinked && (
                                    <button
                                        type="button"
                                        class="btn btn-secondary btn-sm flex items-center gap-1.5"
                                        disabled={busy()}
                                        onClick={linkGoogle}
                                    >
                                        <FaGoogle class="text-[#EA4335]" size={12} />
                                        <span>Połącz z Google</span>
                                    </button>
                                )}
                            </div>

                            {/* Discord */}
                            <div class="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span class="flex items-center gap-2 text-ink font-medium">
                                    <FaDiscord class="text-[#5865F2]" />
                                    <span>Konto Discord: {profile()!.discordLinked ? "Połączone" : "Brak powiązania"}</span>
                                </span>
                            </div>

                            {/* Passkey */}
                            <div class="p-3 rounded border border-paper-edge/60 bg-paper-2 flex flex-wrap items-center justify-between gap-2">
                                <span class="flex items-center gap-2 text-ink font-medium">
                                    <FaKey class="text-brass-dark" />
                                    <span>Klucz dostępu (Passkey): {profile()!.hasPasskey ? "Zapisano" : "Brak zapisanego klucza"}</span>
                                </span>
                                <button
                                    type="button"
                                    class="btn btn-secondary btn-sm"
                                    disabled={busy()}
                                    onClick={addPasskey}
                                >
                                    Dodaj passkey
                                </button>
                            </div>
                        </div>

                        {/* Strefa niebezpieczna - Usuwanie konta */}
                        <hr class="rule my-8" />
                        <div class="p-4 sm:p-5 rounded-lg border border-wine/40 bg-wine/5 flex flex-col gap-3">
                            <div class="flex items-center gap-2 text-wine font-semibold text-lg">
                                <FaExclamationTriangle />
                                <span>Strefa niebezpieczna — Usuwanie konta</span>
                            </div>
                            <p class="text-sm text-ink-soft leading-relaxed">
                                Trwałe usunięcie konta spowoduje bezpowrotne skasowanie Twojego profilu, adresu e-mail, hasła, kluczy dostępu (Passkeys) oraz odłączenie kont zewnętrznych (Google, Discord). Twoja historia rozgrywek zostanie trwale zanonimizowana zgodnie z art. 17 RODO (prawo do bycia zapomnianym). Tej operacji nie można cofnąć.
                            </p>
                            <div class="pt-2">
                                <button
                                    type="button"
                                    class="btn btn-sm bg-wine text-white hover:bg-wine/90 border-transparent flex items-center gap-2 font-medium"
                                    disabled={busy()}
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

                <hr class="rule my-6" />
                <h2 class="text-xl text-ink mb-3 font-semibold">Ostatnie partie</h2>
                {matches().length === 0 && <p class="text-ink-soft">Brak zakończonych partii na tym koncie.</p>}
                <ul class="flex flex-col gap-3">
                    {matches().map((match) => (
                        <li class="text-sm text-ink-soft border-t border-paper-edge/40 pt-3">
                            <div class="flex flex-wrap justify-between gap-2">
                                <span class="text-ink font-medium">{match.won ? "Wygrana" : "Przegrana"} · {match.finalScore} pkt</span>
                                <span>{new Date(match.endedAt).toLocaleString()}</span>
                            </div>
                            <div class="mt-1">
                                {match.gameMode} · {match.seats.map((seat) => seat.nickname).join(", ")}
                            </div>
                        </li>
                    ))}
                </ul>
            </article>

            {/* Modal potwierdzenia usunięcia konta */}
            {showDeleteModal() && (
                <div
                    class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !busy()) setShowDeleteModal(false);
                    }}
                >
                    <div class="panel panel-framed w-full max-w-md p-6 sm:p-8 relative shadow-2xl animate-fade-in-fast border-2 border-wine">
                        <button
                            type="button"
                            class="absolute top-4 right-4 text-ink-muted hover:text-ink transition-colors p-1"
                            onClick={() => {
                                if (!busy()) setShowDeleteModal(false);
                            }}
                            aria-label="Zamknij"
                        >
                            <FaTimes size={16} />
                        </button>

                        <div class="flex items-center gap-3 text-wine mb-3">
                            <FaExclamationTriangle size={24} />
                            <h2 class="text-xl font-bold text-ink">Potwierdź usunięcie konta</h2>
                        </div>
                        <p class="text-sm text-ink-soft leading-relaxed mb-4">
                            Czy na pewno chcesz bezpowrotnie usunąć konto <strong class="text-ink">{profile()?.displayName}</strong>?
                            Wszystkie Twoje poświadczenia, klucze dostępu i powiązania zostaną trwale skasowane.
                        </p>
                        <div class="mb-4">
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5">
                                Wpisz swój pseudonim (<span class="text-wine font-bold select-all">{profile()?.displayName}</span>), aby potwierdzić:
                            </label>
                            <input
                                class="field"
                                value={deleteConfirmNick()}
                                onInput={(e) => setDeleteConfirmNick(e.target.value)}
                                placeholder={profile()?.displayName}
                                autofocus
                            />
                        </div>
                        <div class="flex justify-end gap-3 pt-2">
                            <button
                                type="button"
                                class="btn btn-secondary btn-sm"
                                disabled={busy()}
                                onClick={() => setShowDeleteModal(false)}
                            >
                                Anuluj
                            </button>
                            <button
                                type="button"
                                class="btn btn-sm bg-wine text-white hover:bg-wine/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                                disabled={busy() || deleteConfirmNick().trim() !== profile()?.displayName}
                                onClick={handleDeleteAccount}
                            >
                                <FaTrash size={12} />
                                <span>{busy() ? "Usuwanie..." : "Trwale usuń konto"}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )}</>;
};

export default ProfilePage;
