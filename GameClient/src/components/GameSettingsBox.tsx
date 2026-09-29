import React, { useEffect, useState } from "react";
import type { GameSettings } from "../pages/Models";
import { FaInfinity, FaArrowUp, FaGlobe } from "react-icons/fa";
import MusicService from "../services/MusicService";

type GameSettingsBoxProps = {
    settings: GameSettings;
    isHost?: boolean;
    isPublic?: boolean;
    onChange: (settings: GameSettings) => void;
    onPublicChange?: (isPublic: boolean) => void;
};

const GameSettingsBox: React.FC<GameSettingsBoxProps> = ({
    settings,
    isHost = false,
    isPublic = false,
    onChange,
    onPublicChange,
}) => {

    useEffect(() => {
        setUnlimitedWin(settings.unlimitedWin);
        setAllowRaise(settings.allowRaise);
        setGameMode(settings.gameMode);
    }, [settings]);

    const [unlimitedWin, setUnlimitedWin] = useState(settings.unlimitedWin);
    const [allowRaise, setAllowRaise] = useState(settings.allowRaise);
    const [gameMode, setGameMode] = useState(settings.gameMode);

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
            </div>
        </section>
    );
};

export default GameSettingsBox;