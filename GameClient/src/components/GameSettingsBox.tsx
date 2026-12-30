import { watch } from "../utils/watch";
import { createSignal } from "solid-js";
import type { GameSettings } from "../pages/Models";
import { FaInfinity, FaArrowUp, FaGlobe, FaLock, FaUnlock } from "./icons";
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

const GameSettingsBox = (props: GameSettingsBoxProps) => {

    const [unlimitedWin, setUnlimitedWin] = createSignal(props.settings.unlimitedWin);
    const [allowRaise, setAllowRaise] = createSignal(props.settings.allowRaise);
    const [gameMode, setGameMode] = createSignal(props.settings.gameMode);

    watch(() => [props.settings], () => {
        setUnlimitedWin(props.settings.unlimitedWin);
        setAllowRaise(props.settings.allowRaise);
        setGameMode(props.settings.gameMode);
    });

    const [isEditingPassword, setIsEditingPassword] = createSignal(false);
    const [passwordInput, setPasswordInput] = createSignal("");
    const [passwordLoading, setPasswordLoading] = createSignal(false);
    const [passwordError, setPasswordError] = createSignal<string | null>(null);

    const handleStartEditPassword = async () => {
        setPasswordError(null);
        setPasswordLoading(true);
        try {
            if ((props.hasPassword ?? false) && props.onFetchPassword) {
                const current = await props.onFetchPassword();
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
        if (!passwordInput().trim()) {
            setPasswordError("Wprowadź hasło lub wybierz Usuń");
            return;
        }
        if (passwordInput().trim().length > 32) {
            setPasswordError("Maksymalnie 32 znaki");
            return;
        }
        setPasswordLoading(true);
        setPasswordError(null);
        try {
            await props.onPasswordChange?.(passwordInput().trim());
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
            await props.onPasswordChange?.(null);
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
        props.onChange(nextSettings);
    };

    return (
        <section class="panel p-4 sm:p-5 w-full flex flex-col">
            <div class="flex items-baseline justify-between mb-3">
                <h2 class="title text-xl text-ink">Zasady stołu</h2>
                {!(props.isHost ?? false) && <span class="text-xs text-ink-muted italic">ustala gospodarz</span>}
            </div>
            <div class="flex flex-col gap-4">
                {/* Game Mode Option */}
                <div>
                    <div class="eyebrow mb-1.5">Tryb gry</div>
                    <div class="grid grid-cols-2 gap-2">
                        <label
                            data-active={gameMode() === 0}
                            class={`option-card ${!(props.isHost ?? false) ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                            <input
                                type="radio"
                                name="gameMode"
                                value={0}
                                checked={gameMode() === 0}
                                onChange={(e) => {
                                    const nextGameMode = Number(e.target.value);
                                    setGameMode(nextGameMode);
                                    saveSettings({
                                        unlimitedWin: unlimitedWin(),
                                        allowRaise: allowRaise(),
                                        gameMode: nextGameMode,
                                    });
                                    MusicService.playClick();
                                }}
                                disabled={!(props.isHost ?? false)}
                                class="sr-only"
                            />
                            <span class="option-dot" />
                            <span class="leading-tight">
                                <span class="block font-semibold text-ink">Siadany</span>
                                <span class="block text-xs text-ink-muted">4 graczy, drużyny</span>
                            </span>
                        </label>
                        <label
                            data-active={gameMode() === 1}
                            class={`option-card ${!(props.isHost ?? false) ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                            <input
                                type="radio"
                                name="gameMode"
                                value={1}
                                checked={gameMode() === 1}
                                onChange={(e) => {
                                    const nextGameMode = Number(e.target.value);
                                    setGameMode(nextGameMode);
                                    saveSettings({
                                        unlimitedWin: unlimitedWin(),
                                        allowRaise: allowRaise(),
                                        gameMode: nextGameMode,
                                    });
                                    MusicService.playClick();
                                }}
                                disabled={!(props.isHost ?? false)}
                                class="sr-only"
                            />
                            <span class="option-dot" />
                            <span class="leading-tight">
                                <span class="block font-semibold text-ink">Klasyczny</span>
                                <span class="block text-xs text-ink-muted">2–3 graczy, solo</span>
                            </span>
                        </label>
                    </div>
                </div>

                <div class="eyebrow -mb-2">Opcje</div>
                {/* Unlimited Win Option */}
                <label class={`flex items-start gap-3 ${!(props.isHost ?? false) ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaInfinity class="text-ink-muted mt-1 shrink-0" />
                    <div class="flex-1">
                        <div class="font-semibold text-ink">Granie „ile ugrasz”</div>
                        <div class="text-xs text-ink-muted">Licytacja nie limituje punktów po wygranej</div>
                    </div>
                    <input
                        type="checkbox"
                        class="check mt-1"
                        checked={unlimitedWin()}
                        onChange={(e) => {
                            const nextUnlimitedWin = e.target.checked;
                            const nextAllowRaise = nextUnlimitedWin ? false : allowRaise();

                            setUnlimitedWin(nextUnlimitedWin);
                            setAllowRaise(nextAllowRaise);
                            saveSettings({
                                unlimitedWin: nextUnlimitedWin,
                                allowRaise: nextAllowRaise,
                                gameMode: gameMode(),
                            });
                            MusicService.playClick();
                        }}
                        disabled={!(props.isHost ?? false)}
                    />
                </label>
                {/* Allow Raise Option */}
                <label class={`flex items-start gap-3 ${!(props.isHost ?? false) ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaArrowUp class="text-ink-muted mt-1 shrink-0" />
                    <div class="flex-1">
                        <div class="font-semibold text-ink">Podbijanie zakładu</div>
                        <div class="text-xs text-ink-muted">Zwycięzca licytacji może jeszcze podbić zakład</div>
                    </div>
                    <input
                        type="checkbox"
                        class="check mt-1"
                        checked={allowRaise()}
                        onChange={(e) => {
                            const nextAllowRaise = e.target.checked;
                            const nextUnlimitedWin = nextAllowRaise ? false : unlimitedWin();

                            setAllowRaise(nextAllowRaise);
                            setUnlimitedWin(nextUnlimitedWin);
                            saveSettings({
                                unlimitedWin: nextUnlimitedWin,
                                allowRaise: nextAllowRaise,
                                gameMode: gameMode(),
                            });
                            MusicService.playClick();
                        }}
                        disabled={!(props.isHost ?? false)}
                    />
                </label>
                {/* Public lobby toggle */}
                <label class={`flex items-start gap-3 ${!(props.isHost ?? false) ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <FaGlobe class="text-ink-muted mt-1 shrink-0" />
                    <div class="flex-1">
                        <div class="font-semibold text-ink">Publiczny pokój</div>
                        <div class="text-xs text-ink-muted">Widoczny na liście publicznych pokoi</div>
                    </div>
                    <input
                        type="checkbox"
                        class="check mt-1"
                        checked={(props.isPublic ?? false)}
                        onChange={(e) => {
                            props.onPublicChange?.(e.target.checked);
                            MusicService.playClick();
                        }}
                        disabled={!(props.isHost ?? false)}
                    />
                </label>

                {/* Room Password Option */}
                <div class="flex flex-col gap-2 pt-2 border-t border-paper-edge/50">
                    <div class="flex items-start justify-between gap-3">
                        <div class="flex items-start gap-3 flex-1 min-w-0">
                            {(props.hasPassword ?? false) ? (
                                <FaLock class="text-wine mt-1 shrink-0" />
                            ) : (
                                <FaUnlock class="text-ink-muted mt-1 shrink-0" />
                            )}
                            <div>
                                <div class="font-semibold text-ink">Hasło do pokoju</div>
                                <div class="text-xs text-ink-muted">
                                    {(props.hasPassword ?? false)
                                        ? "Pokój wymaga hasła przy dołączaniu"
                                        : "Brak hasła (dołączenie z kodem)"}
                                </div>
                            </div>
                        </div>

                        {!(props.isHost ?? false) && (
                            <span class={`chip shrink-0 ${(props.hasPassword ?? false) ? "border-wine/40 text-wine" : ""}`}>
                                {(props.hasPassword ?? false) ? "Wymagane" : "Brak"}
                            </span>
                        )}

                        {(props.isHost ?? false) && !isEditingPassword() && (
                            <div class="flex items-center gap-1.5 shrink-0">
                                {(props.hasPassword ?? false) ? (
                                    <>
                                        <button
                                            type="button"
                                            class="btn btn-secondary btn-sm"
                                            onClick={handleStartEditPassword}
                                            disabled={passwordLoading()}
                                        >
                                            Zmień
                                        </button>
                                        <button
                                            type="button"
                                            class="btn btn-danger btn-sm"
                                            onClick={handleRemovePassword}
                                            disabled={passwordLoading()}
                                        >
                                            Usuń
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        class="btn btn-secondary btn-sm"
                                        onClick={handleStartEditPassword}
                                        disabled={passwordLoading()}
                                    >
                                        Ustaw hasło
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {(props.isHost ?? false) && isEditingPassword() && (
                        <div class="flex flex-col gap-1.5 animate-fade-in mt-1">
                            <div class="flex items-center gap-2">
                                <input
                                    type="password"
                                    placeholder="Wpisz hasło do pokoju"
                                    value={passwordInput()}
                                    onInput={(e) => {
                                        setPasswordInput(e.target.value);
                                        if (passwordError()) setPasswordError(null);
                                    }}
                                    maxlength={32}
                                    class="field text-sm flex-1 min-w-0"
                                    autofocus
                                    disabled={passwordLoading()}
                                />
                                <button
                                    type="button"
                                    class="btn btn-primary btn-sm"
                                    onClick={handleSavePassword}
                                    disabled={passwordLoading() || !passwordInput().trim()}
                                >
                                    Zapisz
                                </button>
                                <button
                                    type="button"
                                    class="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        setIsEditingPassword(false);
                                        setPasswordError(null);
                                    }}
                                    disabled={passwordLoading()}
                                >
                                    Anuluj
                                </button>
                            </div>
                            {passwordError() && (
                                <p class="text-wine text-xs font-semibold">{passwordError()}</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
};

export default GameSettingsBox;