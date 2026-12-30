import { createSignal, onCleanup, onMount } from "solid-js";
import StartGame from "../components/StartGame";
import AccountPanel from "../components/AccountPanel";
import PublicLobbyList from "../components/PublicLobbyList";
import Options from "../components/Options";
import OptionsButton from "../components/OptionButton";
import { useParams } from "@solidjs/router";
import MusicService from "../services/MusicService";
import DiscordActivityService from "../services/DiscordActivityService";
import { getCookie, userNicknameCookieName } from "../utils/Cookies";
import { useDiscordLayout } from "../hooks/useDiscordLayout";

export default function Home() {
    const [showOptions, setShowOptions] = createSignal(false);
    const [nickname, setNickname] = createSignal(getCookie(userNicknameCookieName) || "");
    const [isReady, setIsReady] = createSignal(false);
    const params = useParams();
    const discord = useDiscordLayout();

    onMount(() => {
        MusicService.playBackgroundMusic();

        if (DiscordActivityService.isAvailable()) {
            DiscordActivityService.initialize().catch(error => {
                    console.error("Discord Activity init error:", error);
                });
        }

        onCleanup(() => {
            MusicService.stopBackgroundMusic();
        });
    });

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />

            <div class={`panel panel-framed ${discord.isCompact() ? "px-5 py-6 my-2" : "px-6 sm:px-10 py-10 my-6"} flex flex-col items-center w-full max-w-xl`}>
                <div class="eyebrow mb-1">Gra karciana</div>
                <h1 class={`title ${discord.isCompact() ? "text-4xl" : "text-5xl sm:text-6xl"} text-ink text-center`}>
                    Tysiąc
                </h1>
                <div class="flex items-center gap-3 text-lg mt-2 mb-5" aria-hidden>
                    <span class="text-ink">♠</span>
                    <span class="text-wine">♥</span>
                    <span class="text-ink">♣</span>
                    <span class="text-wine">♦</span>
                </div>
                {!discord.isEmbedded() && (
                    <p class="text-base text-ink-soft mb-7 text-center leading-relaxed max-w-md">
                        Tryb <span class="font-semibold text-ink">klasyczny</span> dla 2–3 graczy
                        lub <span class="font-semibold text-ink">siadany</span> — czterech graczy w dwóch drużynach.
                        Wygrywa ten, kto pierwszy zdobędzie <span class="font-semibold text-ink">1000 punktów</span>.
                    </p>
                )}
                {discord.isEmbedded() && (
                    <p class="text-sm text-ink-soft mb-6 text-center">
                        Użyj <span class="font-semibold text-ink font-mono">/lobby create</span> na kanale Discord, a następnie otwórz Activity, aby dołączyć.
                    </p>
                )}

                <div class="w-full flex flex-col gap-6">
                    <AccountPanel nickname={nickname()} onNicknameChange={setNickname} />
                    <StartGame
                        code={params.joinCode}
                        nickname={nickname()}
                        onNicknameChange={setNickname}
                        onReadyChange={setIsReady}
                    />

                    {!discord.isEmbedded() && (
                        <>
                            <hr class="rule" />
                            <PublicLobbyList nickname={nickname()} isReady={isReady()} />
                        </>
                    )}
                </div>

                {!discord.isEmbedded() && (
                    <p class="text-sm mt-8 flex flex-wrap justify-center gap-x-5 gap-y-1">
                        <a href="/rules" class="link">Zasady gry</a>
                        <a href="/ranking" class="link">Ranking</a>
                        <a href="/terms" class="link">Regulamin</a>
                        <a href="/privacy" class="link">Polityka prywatności</a>
                    </p>
                )}
            </div>
            <Options isOpen={showOptions()} onClose={() => setShowOptions(false)} />
        </>
    );
}
