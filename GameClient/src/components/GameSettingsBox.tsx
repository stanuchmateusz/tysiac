import React, { useEffect, useState } from "react";
import type { GameSettings } from "../pages/Models";
import { FaInfinity, FaArrowUp, FaGlobe, FaLock, FaUnlock } from "react-icons/fa";
import MusicService from "../services/MusicService";

type GameSettingsBoxProps = {
    settings: GameSettings;
    isHost?: boolean;
    isPublic?: boolean;
    hasPassword?: boolean;
    onChange: (settings: GameSettings) => void;
    onPublicChange?: (isPublic: boolean) => void;
    onPasswordChange?: (password: string | null) => Promise<void> | void;
    onFetchPassword?: () => Promise<string | null>;
};

const GameSettingsBox: React.FC<GameSettingsBoxProps> = ({
    settings,
    isHost = false,
    isPublic = false,
    hasPassword = false,
    onChange,
    onPublicChange,
    onPasswordChange,
    onFetchPassword,
}) => {

    useEffect(() => {
        setUnlimitedWin(settings.unlimitedWin);
        setAllowRaise(settings.allowRaise);
        setGameMode(settings.gameMode);
    }, [settings]);

    const [unlimitedWin, setUnlimitedWin] = useState(settings.unlimitedWin);
    const [allowRaise, setAllowRaise] = useState(settings.allowRaise);
    const [gameMode, setGameMode] = useState(settings.gameMode);

    const [isEditingPassword, setIsEditingPassword] = useState(false);
    const [passwordInput, setPasswordInput] = useState("");
    const [passwordLoading, setPasswordLoading] = useState(false);
    const [passwordError, setPasswordError] = useState<string | null>(null);

    const handleStartEditPassword = async () => {
        setPasswordError(null);
        setPasswordLoading(true);
        try {
            if (hasPassword && onFetchPassword) {
                const current = await onFetchPassword();
                setPasswordInput(current ?? "");
            } else {
                setPasswordInput("");
            }
            setIsEditingPassword(true);
        } catch {
            setPasswordInput("");
            setIsEditingPassword(true);
        } finally {
            setPasswordLoading(false);
        }
    };

    const handleSavePassword = async () => {
        if (!passwordInput.trim()) {
            setPasswordError("Wprowadź hasło lub wybierz Usuń");
            return;
        }
        if (passwordInput.trim().length > 32) {
            setPasswordError("Maksymalnie 32 znaki");
            return;
        }
        setPasswordLoading(true);
        setPasswordError(null);
        try {
            await onPasswordChange?.(passwordInput.trim());
            setIsEditingPassword(false);
            MusicService.playClick();
        } catch (err: any) {
            setPasswordError(err?.message || "Błąd zapisu hasła");
        } finally {
            setPasswordLoading(false);
        }
    };

    const handleRemovePassword = async () => {
        setPasswordLoading(true);
        setPasswordError(null);
        try {
            await onPasswordChange?.(null);
            setIsEditingPassword(false);
            setPasswordInput("");
            MusicService.playClick();
        } catch (err: any) {
            setPasswordError(err?.message || "Błąd usuwania hasła");
        } finally {
            setPasswordLoading(false);
        }
    };

    const saveSettings = (nextSettings: GameSettings) => {
        onChange(nextSettings);
    };

    return (
        <section className="panel p-4 sm:p-5 w-full flex flex-col">
            <div className="flex items-baseline justify-between mb-3">
                <h2 className="title text-xl text-ink">Zasady stołu</h2>
                {!isHost && <span className="text-xs text-ink-muted italic">ustala gospodarz</span>}
            </div>
            <div className="flex flex-col gap-4">
                {/* Game Mode Option */}
                <div>
                    <div className="eyebrow mb-1.5">Tryb gry</div>
                    <div className="grid grid-cols-2 gap-2">
                        <label
                            data-active={gameMode === 0}
                            className={`option-card ${!isHost ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                            <input
                                type="radio"
                                name="gameMode"
                                value={0}
                                checked={gameMode === 0}
                                onChange={(e) => {
                                    const nextGameMode = Number(e.target.value);
                                    setGameMode(nextGameMode);
                                    saveSettings({
                                        unlimitedWin,
                                        allowRaise,
                                        gameMode: nextGameMode,
                                    });
                                    MusicService.playClick();
                                }}
                                disabled={!isHost}
                                className="sr-only"
                            />
                            <span className="option-dot" />
                            <span className="leading-tight">
                                <span className="block font-semibold text-ink">Siadany</span>
                                <span className="block text-xs text-ink-muted">4 graczy, drużyny</span>
                            </span>
                        </label>
                        <label
                            data-active={gameMode === 1}
                            className={`option-card ${!isHost ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                            <input
                                type="radio"
                                name="gameMode"
                                value={1}
                                checked={gameMode === 1}
                                onChange={(e) => {
                                    const nextGameMode = Number(e.target.value);
                                    setGameMode(nextGameMode);
                                    saveSettings({
                                        unlimitedWin,
                                        allowRaise,
                                        gameMode: nextGameMode,
                                    });
                                    MusicService.playClick();
                                }}
                                disabled={!isHost}
                                className="sr-only"
                            />
                            <span className="option-dot" />
                            <span className="leading-tight">
                                <span className="block font-semibold text-ink">Klasyczny</span>
                                <span className="block text-xs text-ink-muted">2–3 graczy, solo</span>
                            </span>
                        </label>
                    </div>
                </div>

                <div className="eyebrow -mb-2">Opcje</div>
                {/* Unlimited Win Option */}
                <label className={`flex items-start gap-3 ${!isHost ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaInfinity className="text-ink-muted mt-1 shrink-0" />
                    <div className="flex-1">
                        <div className="font-semibold text-ink">Granie „ile ugrasz”</div>
                        <div className="text-xs text-ink-muted">Licytacja nie limituje punktów po wygranej</div>
                    </div>
                    <input
                        type="checkbox"
                        className="check mt-1"
                        checked={unlimitedWin}
                        onChange={(e) => {
                            const nextUnlimitedWin = e.target.checked;
                            const nextAllowRaise = nextUnlimitedWin ? false : allowRaise;

                            setUnlimitedWin(nextUnlimitedWin);
                            setAllowRaise(nextAllowRaise);
                            saveSettings({
                                unlimitedWin: nextUnlimitedWin,
                                allowRaise: nextAllowRaise,
                                gameMode,
                            });
                            MusicService.playClick();
                        }}
                        disabled={!isHost}
                    />
                </label>
                {/* Allow Raise Option */}
                <label className={`flex items-start gap-3 ${!isHost ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaArrowUp className="text-ink-muted mt-1 shrink-0" />
                    <div className="flex-1">
                        <div className="font-semibold text-ink">Podbijanie zakładu</div>
                        <div className="text-xs text-ink-muted">Zwycięzca licytacji może jeszcze podbić zakład</div>
                    </div>
                    <input
                        type="checkbox"
                        className="check mt-1"
                        checked={allowRaise}
                        onChange={(e) => {
                            const nextAllowRaise = e.target.checked;
                            const nextUnlimitedWin = nextAllowRaise ? false : unlimitedWin;

                            setAllowRaise(nextAllowRaise);
                            setUnlimitedWin(nextUnlimitedWin);
                            saveSettings({
                                unlimitedWin: nextUnlimitedWin,
                                allowRaise: nextAllowRaise,
                                gameMode,
                            });
                            MusicService.playClick();
                        }}
                        disabled={!isHost}
                    />
                </label>
                {/* Public lobby toggle */}
                <label className={`flex items-start gap-3 ${!isHost ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaGlobe className="text-ink-muted mt-1 shrink-0" />
                    <div className="flex-1">
                        <div className="font-semibold text-ink">Publiczny pokój</div>
                        <div className="text-xs text-ink-muted">Widoczny na liście publicznych pokoi</div>
                    </div>
                    <input
                        type="checkbox"
                        className="check mt-1"
                        checked={isPublic}
                        onChange={(e) => {
                            onPublicChange?.(e.target.checked);
                            MusicService.playClick();
                        }}
                        disabled={!isHost}
                    />
                </label>

                {/* Room Password Option */}
                <div className="flex flex-col gap-2 pt-2 border-t border-paper-edge/50">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                            {hasPassword ? (
                                <FaLock className="text-wine mt-1 shrink-0" />
                            ) : (
                                <FaUnlock className="text-ink-muted mt-1 shrink-0" />
                            )}
                            <div>
                                <div className="font-semibold text-ink">Hasło do pokoju</div>
                                <div className="text-xs text-ink-muted">
                                    {hasPassword
                                        ? "Pokój wymaga hasła przy dołączaniu"
                                        : "Brak hasła (dołączenie z kodem)"}
                                </div>
                            </div>
                        </div>

                        {!isHost && (
                            <span className={`chip shrink-0 ${hasPassword ? "border-wine/40 text-wine" : ""}`}>
                                {hasPassword ? "Wymagane" : "Brak"}
                            </span>
                        )}

                        {isHost && !isEditingPassword && (
                            <div className="flex items-center gap-1.5 shrink-0">
                                {hasPassword ? (
                                    <>
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={handleStartEditPassword}
                                            disabled={passwordLoading}
                                        >
                                            Zmień
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={handleRemovePassword}
                                            disabled={passwordLoading}
                                        >
                                            Usuń
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={handleStartEditPassword}
                                        disabled={passwordLoading}
                                    >
                                        Ustaw hasło
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {isHost && isEditingPassword && (
                        <div className="flex flex-col gap-1.5 animate-fade-in mt-1">
                            <div className="flex items-center gap-2">
                                <input
                                    type="password"
                                    placeholder="Wpisz hasło do pokoju"
                                    value={passwordInput}
                                    onChange={(e) => {
                                        setPasswordInput(e.target.value);
                                        if (passwordError) setPasswordError(null);
                                    }}
                                    maxLength={32}
                                    className="field text-sm flex-1 min-w-0"
                                    autoFocus
                                    disabled={passwordLoading}
                                />
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={handleSavePassword}
                                    disabled={passwordLoading || !passwordInput.trim()}
                                >
                                    Zapisz
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        setIsEditingPassword(false);
                                        setPasswordError(null);
                                    }}
                                    disabled={passwordLoading}
                                >
                                    Anuluj
                                </button>
                            </div>
                            {passwordError && (
                                <p className="text-wine text-xs font-semibold">{passwordError}</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
};

export default GameSettingsBox;