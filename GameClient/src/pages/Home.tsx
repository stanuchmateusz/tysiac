import { useEffect, useState } from "react";
import StartGame from "../components/StartGame";
import Options from "../components/Options";
import OptionsButton from "../components/OptionButton";
import { useParams } from "react-router-dom";
import MusicService from "../services/MusicService";
import DiscordActivityService from "../services/DiscordActivityService";

export default function Home() {
    const [showOptions, setShowOptions] = useState(false);
    const { joinCode } = useParams<{ joinCode: string }>();

    useEffect(() => {
        MusicService.playBackgroundMusic();

        DiscordActivityService.initialize()
            .then(user => {
                if (user) {
                    console.log("Discord user:", user.id, user.username);
                }
            })
            .catch(error => {
                console.error("Discord Activity init error:", error);
            });

        return () => {
            MusicService.stopBackgroundMusic();
        };
    }, []);

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />

            <div className="bg-gray-800/90 rounded-2xl shadow-2xl px-10 py-10 flex flex-col items-center w-full max-w-lg relative">
                <h1 className="text-5xl font-extrabold mb-4 text-blue-300 drop-shadow-lg tracking-wide">Tysiąc siadany</h1>
                <p className="text-lg text-gray-200 mb-8 text-center">
                    Gra karciana dla 4 graczy, rozdzielnych na dwie równe drużyny.<br />
                    Celem jest zdobycie <span className="font-bold text-blue-400">1000 punktów</span> przez jedną z drużyn.
                </p>
                <StartGame code={joinCode} />
                <p className="text-sm text-gray-400 mt-8 flex gap-x-4">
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
            </div>
            <Options isOpen={showOptions} onClose={() => setShowOptions(false)} />
        </>
    );
}