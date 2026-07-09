import { useState, useEffect } from "react";
import StartGame from "../components/StartGame";
import PublicLobbyList from "../components/PublicLobbyList";
import Options from "../components/Options";
import OptionsButton from "../components/OptionButton";
import { useParams } from "react-router-dom";
import MusicService from "../services/MusicService";
import DiscordActivityService from "../services/DiscordActivityService";
import { getCookie, userNicknameCookieName } from "../utils/Cookies";
import { useDiscordLayout } from "../hooks/useDiscordLayout";

export default function Home() {
    const [showOptions, setShowOptions] = useState(false);
    const [nickname, setNickname] = useState(getCookie(userNicknameCookieName) || "");
    const [isReady, setIsReady] = useState(false);
    const { joinCode } = useParams<{ joinCode: string }>();
    const { isEmbedded, isCompact } = useDiscordLayout();

    useEffect(() => {
        MusicService.playBackgroundMusic();

        if (DiscordActivityService.isAvailable()) {
            DiscordActivityService.initialize()
                .then(user => {
                    if (user) {
                        console.log("Discord user:", user.id, user.username);
                    }
                })
                .catch(error => {
                    console.error("Discord Activity init error:", error);
                });
        }

        return () => {
            MusicService.stopBackgroundMusic();
        };
    }, []);

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />

            <div className={`bg-gray-800/90 rounded-2xl shadow-2xl ${isCompact ? "px-4 py-6" : "px-6 sm:px-10 py-10"} flex flex-col items-center w-full max-w-xl relative`}>
                <h1 className={`${isCompact ? "text-3xl" : "text-4xl sm:text-5xl"} font-extrabold mb-3 text-blue-300 drop-shadow-lg tracking-wide text-center`}>
                    Tysiąc
                </h1>
                {!isEmbedded && (
                    <p className="text-base sm:text-lg text-gray-200 mb-8 text-center leading-relaxed">
                        Polska gra karciana online — wybierz tryb{" "}
                        <span className="font-semibold text-blue-300">klasyczny</span> (2–3 graczy)
                        lub <span className="font-semibold text-blue-300">siadany</span> (4 graczy w drużynach).
                        <br />
                        Celem jest zdobycie <span className="font-bold text-blue-400">1000 punktów</span>.
                    </p>
                )}
                {isEmbedded && (
                    <p className="text-sm text-gray-300 mb-6 text-center">
                        Użyj <span className="font-semibold text-blue-300">/lobby create</span> na kanale Discord, a następnie otwórz Activity, aby dołączyć.
                    </p>
                )}

                <div className="w-full flex flex-col gap-6">
                    <StartGame
                        code={joinCode}
                        nickname={nickname}
                        onNicknameChange={setNickname}
                        onReadyChange={setIsReady}
                    />

                    {!isEmbedded && (
                        <>
                            <div className="w-full border-t border-gray-700/80" />
                            <PublicLobbyList nickname={nickname} isReady={isReady} />
                        </>
                    )}
                </div>

                {!isEmbedded && (
                    <p className="text-sm text-gray-400 mt-8 flex flex-wrap justify-center gap-x-4 gap-y-1">
                        <a href="/rules" className="text-blue-400 hover:underline transition-colors duration-150">
                            Zasady gry
                        </a>
                        <a href="/terms" className="text-blue-400 hover:underline transition-colors duration-150">
                            Regulamin
                        </a>
                        <a href="/privacy" className="text-blue-400 hover:underline transition-colors duration-150">
                            Polityka prywatnosci
                        </a>
                    </p>
                )}
            </div>
            <Options isOpen={showOptions} onClose={() => setShowOptions(false)} />
        </>
    );
}
