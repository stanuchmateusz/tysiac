import React, { useState, useEffect, useRef } from "react";
import { FaUser, FaLock, FaEnvelope, FaKey, FaGoogle, FaTimes } from "react-icons/fa";
import AccountService, { type AuthConfig } from "../../services/AccountService";
import MusicService from "../../services/MusicService";

interface AuthModalProps {
    isOpen: boolean;
    initialMode?: "login" | "register";
    initialNickname?: string;
    onClose: () => void;
    onSuccess?: () => void;
}

const AuthModal: React.FC<AuthModalProps> = ({
    isOpen,
    initialMode = "login",
    initialNickname = "",
    onClose,
    onSuccess,
}) => {
    const [mode, setMode] = useState<"login" | "register">(initialMode);
    const [loginIdentifier, setLoginIdentifier] = useState("");
    const [loginPassword, setLoginPassword] = useState("");

    const [registerNickname, setRegisterNickname] = useState(initialNickname);
    const [registerEmail, setRegisterEmail] = useState("");
    const [registerPassword, setRegisterPassword] = useState("");
    const [registerPasswordRepeat, setRegisterPasswordRepeat] = useState("");

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);

    const loginInputRef = useRef<HTMLInputElement>(null);
    const registerInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isOpen) {
            setMode(initialMode);
            setError(null);
            setBusy(false);
            if (initialNickname) {
                setRegisterNickname(initialNickname);
            }
            AccountService.getConfig()
                .then(setAuthConfig)
                .catch(() => setAuthConfig(null));

            setTimeout(() => {
                if (initialMode === "login") {
                    loginInputRef.current?.focus();
                } else {
                    registerInputRef.current?.focus();
                }
            }, 60);
        }
    }, [isOpen, initialMode, initialNickname]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && isOpen && !busy) {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, busy, onClose]);

    // Listen for Google OAuth popup messages
    useEffect(() => {
        if (!isOpen) return;

        const handleMessage = async (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            if (event.data?.type === "google-auth-callback" && event.data.code) {
                setBusy(true);
                setError(null);
                try {
                    const redirectUri = `${window.location.origin}/auth/google/callback`;
                    await AccountService.loginGoogle({ code: event.data.code, redirectUri });
                    MusicService.playClick();
                    onSuccess?.();
                    onClose();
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
        return () => window.removeEventListener("message", handleMessage);
    }, [isOpen, onSuccess, onClose]);

    if (!isOpen) return null;

    const handlePasswordLogin = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const login = loginIdentifier.trim();
        if (!login) {
            setError("Wpisz login lub adres e-mail");
            return;
        }
        if (!loginPassword) {
            setError("Wpisz hasło");
            return;
        }

        setBusy(true);
        setError(null);
        MusicService.playClick();
        try {
            await AccountService.loginPassword(login, loginPassword);
            onSuccess?.();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nieprawidłowy login lub hasło");
        } finally {
            setBusy(false);
        }
    };

    const handlePasswordRegister = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const nick = registerNickname.trim();
        if (nick.length < 3 || nick.length > 25) {
            setError("Pseudonim musi mieć od 3 do 25 znaków");
            return;
        }
        if (registerPassword.length < 6) {
            setError("Hasło musi mieć co najmniej 6 znaków");
            return;
        }
        if (registerPassword !== registerPasswordRepeat) {
            setError("Podane hasła nie są identyczne");
            return;
        }

        setBusy(true);
        setError(null);
        MusicService.playClick();
        try {
            await AccountService.registerPassword(nick, registerPassword, registerEmail.trim() || undefined);
            onSuccess?.();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się założyć konta");
        } finally {
            setBusy(false);
        }
    };

    const handleGoogleLogin = () => {
        const clientId = authConfig?.googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined);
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
            if (mode === "login") {
                await AccountService.loginPasskey();
            } else {
                const nick = registerNickname.trim();
                if (nick.length < 3) {
                    setError("Wpisz pseudonim (min. 3 znaki), aby zarejestrować klucz dostępu");
                    setBusy(false);
                    return;
                }
                await AccountService.registerPasskey(nick);
            }
            onSuccess?.();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Błąd autoryzacji kluczem dostępu");
        } finally {
            setBusy(false);
        }
    };

    const passkeysAvailable = typeof window.PublicKeyCredential !== "undefined";

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-fade-in"
            onClick={(e) => {
                if (e.target === e.currentTarget && !busy) onClose();
            }}
        >
            <div className="panel panel-framed w-full max-w-md p-6 sm:p-8 relative shadow-2xl animate-fade-in-fast max-h-[92vh] overflow-y-auto">
                <button
                    type="button"
                    className="absolute top-4 right-4 text-ink-muted hover:text-ink transition-colors p-1"
                    onClick={() => {
                        if (!busy) onClose();
                    }}
                    aria-label="Zamknij"
                >
                    <FaTimes size={18} />
                </button>

                {/* Switcher tabs */}
                <div className="flex border-b border-paper-edge mb-6">
                    <button
                        type="button"
                        className={`flex-1 py-2.5 text-center font-semibold text-base transition-colors border-b-2 -mb-[2px] ${
                            mode === "login"
                                ? "border-brass text-ink"
                                : "border-transparent text-ink-muted hover:text-ink"
                        }`}
                        onClick={() => {
                            setMode("login");
                            setError(null);
                            MusicService.playClick();
                            setTimeout(() => loginInputRef.current?.focus(), 50);
                        }}
                    >
                        Logowanie
                    </button>
                    <button
                        type="button"
                        className={`flex-1 py-2.5 text-center font-semibold text-base transition-colors border-b-2 -mb-[2px] ${
                            mode === "register"
                                ? "border-brass text-ink"
                                : "border-transparent text-ink-muted hover:text-ink"
                        }`}
                        onClick={() => {
                            setMode("register");
                            setError(null);
                            MusicService.playClick();
                            setTimeout(() => registerInputRef.current?.focus(), 50);
                        }}
                    >
                        Rejestracja
                    </button>
                </div>

                {error && (
                    <div className="mb-5 p-3 rounded bg-wine/10 border border-wine/30 text-wine text-sm flex items-start gap-2">
                        <span className="font-semibold">Błąd:</span>
                        <span>{error}</span>
                    </div>
                )}

                {mode === "login" ? (
                    <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Login lub E-mail
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaUser size={14} />
                                </span>
                                <input
                                    ref={loginInputRef}
                                    type="text"
                                    className="field pl-9"
                                    placeholder="Wpisz pseudonim lub e-mail"
                                    value={loginIdentifier}
                                    onChange={(e) => setLoginIdentifier(e.target.value)}
                                    disabled={busy}
                                    autoComplete="username"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Hasło
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    className="field pl-9"
                                    placeholder="Wpisz hasło"
                                    value={loginPassword}
                                    onChange={(e) => setLoginPassword(e.target.value)}
                                    disabled={busy}
                                    autoComplete="current-password"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full py-2.5 mt-2 font-semibold flex items-center justify-center gap-2"
                            disabled={busy}
                        >
                            {busy ? "Logowanie…" : "Zaloguj się"}
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handlePasswordRegister} className="flex flex-col gap-3.5">
                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Pseudonim gracza
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaUser size={14} />
                                </span>
                                <input
                                    ref={registerInputRef}
                                    type="text"
                                    maxLength={25}
                                    className="field pl-9"
                                    placeholder="np. Stanuch (3-25 znaków)"
                                    value={registerNickname}
                                    onChange={(e) => setRegisterNickname(e.target.value)}
                                    disabled={busy}
                                    autoComplete="username"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Hasło
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    className="field pl-9"
                                    placeholder="Minimum 6 znaków"
                                    value={registerPassword}
                                    onChange={(e) => setRegisterPassword(e.target.value)}
                                    disabled={busy}
                                    autoComplete="new-password"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                Powtórz hasło
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaLock size={14} />
                                </span>
                                <input
                                    type="password"
                                    className="field pl-9"
                                    placeholder="Powtórz hasło"
                                    value={registerPasswordRepeat}
                                    onChange={(e) => setRegisterPasswordRepeat(e.target.value)}
                                    disabled={busy}
                                    autoComplete="new-password"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                                E-mail <span className="text-ink-muted font-normal lowercase">(opcjonalny)</span>
                            </label>
                            <div className="relative">
                                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-muted">
                                    <FaEnvelope size={14} />
                                </span>
                                <input
                                    type="email"
                                    className="field pl-9"
                                    placeholder="twoj@email.com"
                                    value={registerEmail}
                                    onChange={(e) => setRegisterEmail(e.target.value)}
                                    disabled={busy}
                                    autoComplete="email"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full py-2.5 mt-2 font-semibold flex items-center justify-center gap-2"
                            disabled={busy}
                        >
                            {busy ? "Rejestracja…" : "Załóż konto"}
                        </button>
                    </form>
                )}

                {/* Social / External Logins */}
                <div className="relative my-6 text-center">
                    <hr className="border-paper-edge" />
                    <span className="absolute left-1/2 -top-2.5 -translate-x-1/2 bg-paper px-3 text-xs uppercase tracking-wider text-ink-muted">
                        lub
                    </span>
                </div>

                <div className="flex flex-col gap-2.5">
                    <button
                        type="button"
                        className="btn btn-secondary w-full py-2 flex items-center justify-center gap-2.5 hover:border-brass transition-colors"
                        disabled={busy}
                        onClick={handleGoogleLogin}
                    >
                        <FaGoogle className="text-[#EA4335]" size={16} />
                        <span>{mode === "login" ? "Zaloguj przez Google" : "Zarejestruj przez Google"}</span>
                    </button>

                    {passkeysAvailable && (
                        <button
                            type="button"
                            className="btn btn-secondary w-full py-2 flex items-center justify-center gap-2.5 hover:border-brass transition-colors"
                            disabled={busy}
                            onClick={handlePasskey}
                        >
                            <FaKey className="text-brass-dark" size={15} />
                            <span>
                                {mode === "login"
                                    ? "Zaloguj kluczem (Passkey)"
                                    : "Załóż kluczem (Passkey)"}
                            </span>
                        </button>
                    )}

                    <p className="text-[11px] text-center text-ink-muted mt-3">
                        Rejestrując się lub logując akceptujesz{" "}
                        <a href="/terms" target="_blank" rel="noopener noreferrer" className="link">Regulamin</a>
                        {" "}oraz{" "}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer" className="link">Politykę prywatności</a>.
                    </p>
                </div>
            </div>
        </div>
    );
};

export default AuthModal;
