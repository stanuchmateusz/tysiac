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
        <div className="w-full bg-gradient-to-br from-gray-700 via-gray-800 to-gray-900 rounded-xl p-6 flex flex-col shadow-2xl">
            <h2 className="text-2xl font-bold mb-5 text-center text-blue-300 tracking-wide drop-shadow">Ustawienia gry</h2>
            <div className="flex flex-col gap-4">
                {/* Game Mode Option */}
                <div className="bg-gray-800 rounded-lg p-4 shadow">
                    <div className="mb-3">
                        <div className="font-semibold text-blue-200">Tryb gry</div>
                        <div className="text-xs text-gray-400">Siadany (4 graczy, 2 drużyny) lub Standard (2-3 graczy, solo)</div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label
                            className={`glass-radio-option ${gameMode === 0 ? "glass-radio-option-active" : ""} ${!isHost ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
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
                            <span className="glass-radio-dot" />
                            <span className="font-semibold text-slate-100">Siadany</span>
                        </label>
                        <label
                            className={`glass-radio-option ${gameMode === 1 ? "glass-radio-option-active" : ""} ${!isHost ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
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
                            <span className="glass-radio-dot" />
                            <span className="font-semibold text-slate-100">Standard</span>
                        </label>
                    </div>
                </div>
                {/* Unlimited Win Option */}
                <div className="flex items-center gap-4 bg-gray-800 rounded-lg p-4 shadow">
                    <FaInfinity className="text-blue-400 text-2xl" />
                    <div className="flex-1">
                        <div className="font-semibold text-blue-200">Granie "ile ugrasz"</div>
                        <div className="text-xs text-gray-400">Licytacja nie limituje punktów pod wgranej</div>
                    </div>
                    <input
                        type="checkbox"
                        className="accent-blue-500 scale-125"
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
                </div>
                {/* Allow Raise Option */}
                <div className="flex items-center gap-4 bg-gray-800 rounded-lg p-4 shadow">
                    <FaArrowUp className="text-green-400 text-2xl" />
                    <div className="flex-1">
                        <div className="font-semibold text-green-200">Podbijanie zakładu</div>
                        <div className="text-xs text-gray-400">Możliwość podbijania zakładu przez graczy</div>
                    </div>
                    <input
                        type="checkbox"
                        className="accent-green-500 scale-125"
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
                </div>
                {/* Public lobby toggle */}
                <div className="flex items-center gap-4 bg-gray-800 rounded-lg p-4 shadow">
                    <FaGlobe className="text-cyan-400 text-2xl" />
                    <div className="flex-1">
                        <div className="font-semibold text-cyan-200">Publiczny pokój</div>
                        <div className="text-xs text-gray-400">Pokój widoczny na liście publicznych lobby</div>
                    </div>
                    <input
                        type="checkbox"
                        className="accent-cyan-500 scale-125"
                        checked={isPublic}
                        onChange={(e) => {
                            onPublicChange?.(e.target.checked);
                            MusicService.playClick();
                        }}
                        disabled={!isHost}
                    />
                </div>
            </div>
        </div>
    );
};

export default GameSettingsBox;