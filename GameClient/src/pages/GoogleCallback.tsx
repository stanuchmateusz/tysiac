import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AccountService from "../services/AccountService";

const GoogleCallback = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const code = searchParams.get("code");
        const urlError = searchParams.get("error");

        if (urlError) {
            setError(`Logowanie przez Google zostało przerwane: ${urlError}`);
            if (window.opener) {
                window.opener.postMessage({ type: "google-auth-error", error: urlError }, window.location.origin);
                setTimeout(() => window.close(), 1200);
            }
            return;
        }

        if (!code) {
            setError("Brak kodu autoryzacyjnego od Google");
            return;
        }

        if (window.opener) {
            // Popup mode: communicate back to main window and close
            try {
                window.opener.postMessage({ type: "google-auth-callback", code }, window.location.origin);
                window.close();
                return;
            } catch {
                // If postMessage fails, fall through to direct login
            }
        }

        // Direct redirect mode
        const redirectUri = `${window.location.origin}/auth/google/callback`;
        AccountService.loginGoogle({ code, redirectUri })
            .then(() => {
                navigate("/", { replace: true });
            })
            .catch((err: unknown) => {
                setError(err instanceof Error ? err.message : "Nie udało się dokończyć logowania przez Google");
            });
    }, [searchParams, navigate]);

    return (
        <div className="flex items-center justify-center min-h-[60vh] p-4">
            <div className="panel panel-framed p-8 max-w-md w-full text-center">
                {error ? (
                    <>
                        <h2 className="title text-2xl text-wine mb-3">Błąd logowania</h2>
                        <p className="text-ink-soft mb-6">{error}</p>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => navigate("/", { replace: true })}
                        >
                            Wróć do strony głównej
                        </button>
                    </>
                ) : (
                    <>
                        <h2 className="title text-2xl text-ink mb-3">Logowanie przez Google…</h2>
                        <p className="text-ink-soft">Trwa autoryzacja konta, proszę czekać.</p>
                    </>
                )}
            </div>
        </div>
    );
};

export default GoogleCallback;
