import { useState, useEffect } from "react";
import StartGame from "../components/StartGame";
import AccountPanel from "../components/AccountPanel";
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

            <div className={`panel panel-framed ${isCompact ? "px-5 py-6 my-2" : "px-6 sm:px-10 py-10 my-6"} flex flex-col items-center w-full max-w-xl`}>
                <div className="eyebrow mb-1">Gra karciana</div>
                <h1 className={`title ${isCompact ? "text-4xl" : "text-5xl sm:text-6xl"} text-ink text-center`}>
                    Tysiąc
                </h1>
                <div className="flex items-center gap-3 text-lg mt-2 mb-5" aria-hidden>
                    <span className="text-ink">♠</span>
                    <span className="text-wine">♥</span>
                    <span className="text-ink">♣</span>
                    <span className="text-wine">♦</span>
                </div>
                {!isEmbedded && (
                    <p className="text-base text-ink-soft mb-7 text-center leading-relaxed max-w-md">
                        Tryb <span className="font-semibold text-ink">klasyczny</span> dla 2–3 graczy
                        lub <span className="font-semibold text-ink">siadany</span> — czterech graczy w dwóch drużynach.
                        Wygrywa ten, kto pierwszy zdobędzie <span className="font-semibold text-ink">1000 punktów</span>.
                    </p>
                )}
                {isEmbedded && (
                    <p className="text-sm text-ink-soft mb-6 text-center">
                        Użyj <span className="font-semibold text-ink font-mono">/lobby create</span> na kanale Discord, a następnie otwórz Activity, aby dołączyć.
                    </p>
                )}

                <div className="w-full flex flex-col gap-6">
                    <AccountPanel nickname={nickname} onNicknameChange={setNickname} />
                    <StartGame
                        code={joinCode}
                        nickname={nickname}
                        onNicknameChange={setNickname}
                        onReadyChange={setIsReady}
                    />

                    {!isEmbedded && (
                        <>
                            <hr className="rule" />
                            <PublicLobbyList nickname={nickname} isReady={isReady} />
                        </>
                    )}
                </div>

                {!isEmbedded && (
                    <p className="text-sm mt-8 flex flex-wrap justify-center gap-x-5 gap-y-1">
                        <a href="/rules" className="link">Zasady gry</a>
                        <a href="/ranking" className="link">Ranking</a>
                        <a href="/terms" className="link">Regulamin</a>
                        <a href="/privacy" className="link">Polityka prywatności</a>
                    </p>
                )}
            </div>
            <Options isOpen={showOptions} onClose={() => setShowOptions(false)} />
        </>
    );
}
