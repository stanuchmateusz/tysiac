import React, { useState, useEffect, useRef } from "react";
import { FaLock } from "react-icons/fa";
import MusicService from "../services/MusicService";

interface PasswordPromptModalProps {
    isOpen: boolean;
    roomCode: string;
    hostNickname?: string;
    initialError?: string | null;
    onClose: () => void;
    onSubmit: (password: string) => Promise<void>;
}

const PasswordPromptModal: React.FC<PasswordPromptModalProps> = ({
    isOpen,
    roomCode,
    hostNickname,
    initialError,
    onClose,
    onSubmit,
}) => {
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(initialError ?? null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isOpen) {
            setPassword("");
            setError(initialError ?? null);
            setIsSubmitting(false);
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen, initialError]);

    if (!isOpen) return null;

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!password.trim()) {
            setError("Wprowadź hasło");
            return;
        }

        setIsSubmitting(true);
        setError(null);
        MusicService.playClick();
        try {
            await onSubmit(password.trim());
        } catch (err: any) {
            setError(err?.message || "Błąd podczas dołączania");
            setIsSubmitting(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Escape") {
            onClose();
        }
    };

    return (
        <div
            className="dialog-backdrop z-[200]"
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-labelledby="password-prompt-title"
        >
            <div className="panel panel-framed px-6 sm:px-8 py-7 flex flex-col max-w-sm w-full animate-fade-in">
                <div className="flex items-center gap-2 text-wine eyebrow mb-1">
                    <FaLock size={12} />
                    <span>Wymagane hasło</span>
                </div>
                <h2 id="password-prompt-title" className="title text-2xl text-ink mb-2">
                    Hasło do pokoju
                </h2>
                <p className="text-sm text-ink-soft mb-5">
                    {hostNickname ? (
                        <>Pokój gracza <strong className="text-ink">{hostNickname}</strong> (<span className="font-mono">{roomCode}</span>) jest zabezpieczony hasłem.</>
                    ) : (
                        <>Pokój <span className="font-mono">{roomCode}</span> wymaga hasła do dołączenia.</>
                    )}
                </p>

                <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                    <input
                        ref={inputRef}
                        type="password"
                        placeholder="Hasło do pokoju"
                        value={password}
                        onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                        }}
                        maxLength={32}
                        className="field text-base w-full"
                        disabled={isSubmitting}
                    />

                    {error && (
                        <p className="text-wine text-xs font-semibold animate-fade-in">
                            {error}
                        </p>
                    )}

                    <div className="flex gap-2.5 mt-2">
                        <button
                            type="button"
                            className="btn btn-secondary flex-1"
                            onClick={() => {
                                MusicService.playClick();
                                onClose();
                            }}
                            disabled={isSubmitting}
                        >
                            Anuluj
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary flex-1"
                            disabled={isSubmitting || !password.trim()}
                        >
                            {isSubmitting ? "Dołączanie…" : "Dołącz"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default PasswordPromptModal;
