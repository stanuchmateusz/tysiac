import { watch } from "../../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import { FaUser, FaLock, FaEnvelope, FaKey, FaGoogle, FaTimes } from "../icons";
import AccountService, { type AuthConfig } from "../../services/AccountService";
import MusicService from "../../services/MusicService";

interface AuthModalProps {
    isOpen: boolean;
    initialMode?: "login" | "register";
    initialNickname?: string;
    onClose: () => void;
    onSuccess?: () => void;
}

const AuthModal = (props: AuthModalProps) => {
    const [mode, setMode] = createSignal<"login" | "register">((props.initialMode ?? "login"));
    const [loginIdentifier, setLoginIdentifier] = createSignal("");
    const [loginPassword, setLoginPassword] = createSignal("");

    const [registerNickname, setRegisterNickname] = createSignal((props.initialNickname ?? ""));
    const [registerEmail, setRegisterEmail] = createSignal("");
    const [registerPassword, setRegisterPassword] = createSignal("");
    const [registerPasswordRepeat, setRegisterPasswordRepeat] = createSignal("");

    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);
    const [authConfig, setAuthConfig] = createSignal<AuthConfig | null>(null);

    let loginInput: HTMLInputElement | undefined;
    let registerInput: HTMLInputElement | undefined;

    watch(() => [props.isOpen, (props.initialMode ?? "login"), (props.initialNickname ?? "")], () => {
        if (props.isOpen) {
            setMode((props.initialMode ?? "login"));
            setError(null);
            setBusy(false);
            if ((props.initialNickname ?? "")) {
                setRegisterNickname((props.initialNickname ?? ""));
            }
            AccountService.getConfig()
                .then(setAuthConfig)
                .catch(() => setAuthConfig(null));

            setTimeout(() => {
                if ((props.initialMode ?? "login") === "login") {
                    loginInput?.focus();
                } else {
                    registerInput?.focus();
                }
            }, 60);
        }
    });

    watch(() => [props.isOpen, busy(), props.onClose], () => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && props.isOpen && !busy()) {
                props.onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        onCleanup(() => window.removeEventListener("keydown", handleKeyDown));
    });

    // Listen for Google OAuth popup messages
    watch(() => [props.isOpen, props.onSuccess, props.onClose], () => {
        if (!props.isOpen) return;

        const handleMessage = async (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            if (event.data?.type === "google-auth-callback" && event.data.code) {
                setBusy(true);
                setError(null);
                try {
                    const redirectUri = `${window.location.origin}/auth/google/callback`;
                    await AccountService.loginGoogle({ code: event.data.code, redirectUri });
                    MusicService.playClick();
                    props.onSuccess?.();
                    props.onClose();
                } catch (err) {
                    setError(err instanceof Error ? err.message : "Błąd podczas logowania przez Google");
                } finally {
                    setBusy(false);
                }
            } else if (event.data?.type === "google-auth-error") {
                setError(event.data.error || "Logowanie przez Google nie powiodło się");
                setBusy(false);
            }
        };

        window.addEventListener("message", handleMessage);
        onCleanup(() => window.removeEventListener("message", handleMessage));
    });

    const handlePasswordLogin = async (e?: SubmitEvent) => {
        if (e) e.preventDefault();
        const login = loginIdentifier().trim();
        if (!login) {
            setError("Wpisz login lub adres e-mail");
            return;
        }
        if (!loginPassword()) {
            setError("Wpisz hasło");
            return;
        }

        setBusy(true);
        setError(null);
        MusicService.playClick();
        try {
            await AccountService.loginPassword(login, loginPassword());
            props.onSuccess?.();
            props.onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nieprawidłowy login lub hasło");
        } finally {
            setBusy(false);
        }
    };

    const handlePasswordRegister = async (e?: SubmitEvent) => {
        if (e) e.preventDefault();
        const nick = registerNickname().trim();
        if (nick.length < 3 || nick.length > 25) {
            setError("Pseudonim musi mieć od 3 do 25 znaków");
            return;
        }
        if (registerPassword().length < 6) {
            setError("Hasło musi mieć co najmniej 6 znaków");
            return;
        }
        if (registerPassword() !== registerPasswordRepeat()) {
            setError("Podane hasła nie są identyczne");
            return;
        }

        setBusy(true);
        setError(null);
        MusicService.playClick();
        try {
            await AccountService.registerPassword(nick, registerPassword(), registerEmail().trim() || undefined);
            props.onSuccess?.();
            props.onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się założyć konta");
        } finally {
            setBusy(false);
        }
    };

    const handleGoogleLogin = () => {
        const clientId = authConfig()?.googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined);
        if (!clientId) {
            setError("Logowanie przez Google nie jest skonfigurowane na tym serwerze.");
            return;
        }

        setError(null);
        MusicService.playClick();
        const redirectUri = `${window.location.origin}/auth/google/callback`;
        const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20email%20profile&prompt=select_account`;

        const width = 500;
        const height = 620;
        const left = Math.max(0, (window.innerWidth - width) / 2 + window.screenX);
        const top = Math.max(0, (window.innerHeight - height) / 2 + window.screenY);

        const popup = window.open(
            googleAuthUrl,
            "google_oauth_popup",
            `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes`
        );

        if (!popup || popup.closed || typeof popup.closed === "undefined") {
            // Popup blocked: redirect directly
            window.location.href = googleAuthUrl;
        }
    };

    const handlePasskey = async () => {
        setBusy(true);
        setError(null);
        MusicService.playClick();
        try {
            if (mode() === "login") {
                await AccountService.loginPasskey();
            } else {
                const nick = registerNickname().trim();
                if (nick.length < 3) {
                    setError("Wpisz pseudonim (min. 3 znaki), aby zarejestrować klucz dostępu");
                    setBusy(false);
                    return;
                }
                await AccountService.registerPasskey(nick);
            }
            props.onSuccess?.();
            props.onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Błąd autoryzacji kluczem dostępu");
        } finally {
            setBusy(false);
        }
    };

    const passkeysAvailable = typeof window.PublicKeyCredential !== "undefined";

    return <>{!props.isOpen ? null : (
        <div
            class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-fade-in"
            onClick={(e) => {
                if (e.target === e.currentTarget && !busy()) props.onClose();
            }}
        >
            <div class="panel panel-framed w-full max-w-md p-6 sm:p-8 relative shadow-2xl animate-fade-in-fast max-h-[92vh] overflow-y-auto">
                <button
                    type="button"
                    class="absolute top-4 right-4 text-ink-muted hover:text-ink transition-colors p-1"
                    onClick={() => {
                        if (!busy()) props.onClose();
                    }}
                    aria-label="Zamknij"
                >
                    <FaTimes size={18} />
                </button>

                {/* Switcher tabs */}
                <div class="flex border-b border-paper-edge mb-6">
                    <button
                        type="button"
                        class={`flex-1 py-2.5 text-center font-semibold text-base transition-colors border-b-2 -mb-[2px] ${
                            mode() === "login"
                                ? "border-brass text-ink"
                                : "border-transparent text-ink-muted hover:text-ink"
                        }`}
                        onClick={() => {
                            setMode("login");
                            setError(null);
                            MusicService.playClick();
                            setTimeout(() => loginInput?.focus(), 50);
                        }}
                    >
                        Logowanie
                    </button>
                    <button
                        type="button"
                        class={`flex-1 py-2.5 text-center font-semibold text-base transition-colors border-b-2 -mb-[2px] ${
                            mode() === "register"
                                ? "border-brass text-ink"
                                : "border-transparent text-ink-muted hover:text-ink"
                        }`}
                        onClick={() => {
                            setMode("register");
                            setError(null);
                            MusicService.playClick();
                            setTimeout(() => registerInput?.focus(), 50);
                        }}
                    >
                        Rejestracja
                    </button>
                </div>

                {error() && (
                    <div class="mb-5 p-3 rounded bg-wine/10 border border-wine/30 text-wine text-sm flex items-start gap-2">
                        <span class="font-semibold">Błąd:</span>
                        <span>{error()}</span>
                    </div>
                )}

                {mode() === "login" ? (
                    <form onSubmit={handlePasswordLogin} class="flex flex-col gap-4">
                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Login lub E-mail
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaUser size={14} />
                                </span>
                                <input
                                    ref={loginInput}
                                    type="text"
                                    class="field pl-9"
                                    placeholder="Wpisz pseudonim lub e-mail"
                                    value={loginIdentifier()}
                                    onInput={(e) => setLoginIdentifier(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="username"
                                />
                            </div>
                        </div>

                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Hasło
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    class="field pl-9"
                                    placeholder="Wpisz hasło"
                                    value={loginPassword()}
                                    onInput={(e) => setLoginPassword(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="current-password"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            class="btn btn-primary w-full py-2.5 mt-2 font-semibold flex items-center justify-center gap-2"
                            disabled={busy()}
                        >
                            {busy() ? "Logowanie…" : "Zaloguj się"}
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handlePasswordRegister} class="flex flex-col gap-3.5">
                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Pseudonim gracza
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaUser size={14} />
                                </span>
                                <input
                                    ref={registerInput}
                                    type="text"
                                    maxlength={25}
                                    class="field pl-9"
                                    placeholder="np. Stanuch (3-25 znaków)"
                                    value={registerNickname()}
                                    onInput={(e) => setRegisterNickname(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="username"
                                />
                            </div>
                        </div>

                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Hasło
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    class="field pl-9"
                                    placeholder="Minimum 6 znaków"
                                    value={registerPassword()}
                                    onInput={(e) => setRegisterPassword(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="new-password"
                                />
                            </div>
                        </div>

                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Powtórz hasło
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    class="field pl-9"
                                    placeholder="Powtórz hasło"
                                    value={registerPasswordRepeat()}
                                    onInput={(e) => setRegisterPasswordRepeat(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="new-password"
                                />
                            </div>
                        </div>

                        <div>
                            <label class="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                E-mail <span class="text-ink-muted font-normal lowercase">(opcjonalny)</span>
                            </label>
                            <div class="relative">
                                <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaEnvelope size={14} />
                                </span>
                                <input
                                    type="email"
                                    class="field pl-9"
                                    placeholder="twoj@email.com"
                                    value={registerEmail()}
                                    onInput={(e) => setRegisterEmail(e.target.value)}
                                    disabled={busy()}
                                    autocomplete="email"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            class="btn btn-primary w-full py-2.5 mt-2 font-semibold flex items-center justify-center gap-2"
                            disabled={busy()}
                        >
                            {busy() ? "Rejestracja…" : "Załóż konto"}
                        </button>
                    </form>
                )}

                {/* Social / External Logins */}
                <div class="relative my-6 text-center">
                    <hr class="border-paper-edge" />
                    <span class="absolute left-1/2 -top-2.5 -translate-x-1/2 bg-paper px-3 text-xs uppercase tracking-wider text-ink-muted">
                        lub
                    </span>
                </div>

                <div class="flex flex-col gap-2.5">
                    <button
                        type="button"
                        class="btn btn-secondary w-full py-2 flex items-center justify-center gap-2.5 hover:border-brass transition-colors"
                        disabled={busy()}
                        onClick={handleGoogleLogin}
                    >
                        <FaGoogle class="text-[#EA4335]" size={16} />
                        <span>{mode() === "login" ? "Zaloguj przez Google" : "Zarejestruj przez Google"}</span>
                    </button>

                    {passkeysAvailable && (
                        <button
                            type="button"
                            class="btn btn-secondary w-full py-2 flex items-center justify-center gap-2.5 hover:border-brass transition-colors"
                            disabled={busy()}
                            onClick={handlePasskey}
                        >
                            <FaKey class="text-brass-dark" size={15} />
                            <span>
                                {mode() === "login"
                                    ? "Zaloguj kluczem (Passkey)"
                                    : "Załóż kluczem (Passkey)"}
                            </span>
                        </button>
                    )}

                    <p class="text-[11px] text-center text-ink-muted mt-3">
                        Rejestrując się lub logując akceptujesz{" "}
                        <a href="/terms" target="_blank" rel="noopener noreferrer" class="link">Regulamin</a>
                        {" "}oraz{" "}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer" class="link">Politykę prywatności</a>.
                    </p>
                </div>
            </div>
        </div>
    )}</>;
};

export default AuthModal;
