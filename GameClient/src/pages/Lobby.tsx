import { createSignal, onCleanup, onMount } from "solid-js";
import { FaCrown, FaLock, FaRandom, FaRegCopy, GrHide, GrView, ImExit, IoMdAddCircle, IoMdClose } from "../components/icons";
import GameService from "../services/GameService";
import { useNavigate, useParams } from "@solidjs/router";
import Options from "../components/Options";
import GameSettingsBox from "../components/GameSettingsBox";
import type { GameSettings, LobbyContext, Player } from "./Models";
import MusicService from "../services/MusicService";
import { setCookie, userIdCookieName } from "../utils/Cookies";
import OptionsButton from "../components/OptionButton";
import { notify } from "../utils/notifications";
import CardComponent from "../components/CardComponent";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import Avatar from "../components/Avatar";

const ignore = (error: unknown) => console.error("Lobby request failed:", error);

const Lobby = () => {
    const navigate = useNavigate();
    const discord = useDiscordLayout();
    // --- Cooldown states ---
    const [teamCooldown, setTeamCooldown] = createSignal(false);

    // --- Anti-spam states ---
    const [teamAttempts, setTeamAttempts] = createSignal<number[]>([]); // timestamps
    const [showOptions, setShowOptions] = createSignal(false);

    const params = useParams<{ gameCode: string }>();
    const [showCode, setShowCode] = createSignal(false);
    const [lobbyContext, setLobbyContext] = createSignal<LobbyContext | null>(null);
    const [me, setMe] = createSignal<Player | null>(null);

    if (!params.gameCode) {
        navigate("/", { replace: true });
        return;
    }

    onMount(() => {
        const connection = GameService.connection;

        if (!connection || connection.state === "Disconnected") {
            //Redirect to /join
            navigate("/join/" + params.gameCode,);
            return
        }

        // Handle lobby updates
        const handleRoomUpdate = (lobbyCtx: LobbyContext) => {
            setLobbyContext(lobbyCtx);
            if (me() === null) {
                const newMe = lobbyCtx.players.find(p => p.connectionId === connection.connectionId);
                setMe(newMe ?? null);
                setCookie(userIdCookieName, newMe?.id || "", 1);
            }
        };

        // Finish lobby start the game
        const handleGameCreated = () => {
            navigate("/game/" + params.gameCode, { replace: true });
            return;
        }

        const handleGetKicked = () => {
            confirm("You got kicked")
            navigate("/", { replace: true });
        }

        if (connection.state === "Connected") //Request lobby context
        {
            connection.invoke("GetLobbyContext", params.gameCode).catch(ignore);
        }

        connection.on("Kicked", handleGetKicked); //Got kicked
        connection.on("GameCreated", handleGameCreated); //Game was started
        connection.on("LobbyUpdate", handleRoomUpdate);//Lobby updated

        onCleanup(() => {
            connection.off("Kicked", handleGetKicked);
            connection.off("GameCreated", handleGameCreated);
            connection.off("LobbyUpdate", handleRoomUpdate);
        });
    });
    const gameSettings = () => lobbyContext()?.gameSettings || {
        unlimitedWin: false,
        allowRaise: false,
        gameMode: 0
    };

    const host = () => lobbyContext()?.host ?? null;
    const users = () => lobbyContext()?.players ?? [];
    const team1 = () => lobbyContext()?.team1 ?? [];
    const team2 = () => lobbyContext()?.team2 ?? [];
    const isStandardMode = () => gameSettings().gameMode === 1;
    const canStartGame = () => isStandardMode()
        ? users().length >= 2 && users().length <= 3
        : team1().length === 2 && team2().length === 2;
    const canAddBots = () => isStandardMode()
        ? users().length < 3
        : team1().length !== 2 || team2().length !== 2;
    const IsHost = () => {
        return GameService.connection?.state === "Connected" && GameService.connection?.connectionId == host()?.connectionId;
    }
    const isMe = (player: Player) => me() && player.connectionId === me()!.connectionId;
    const JoinTeamHandler = (isTeam1: boolean, gameCode: string) => {
        GameService.connection?.invoke("JoinTeam", gameCode, isTeam1)
            .catch(err => {
                notify({
                    message: "Błąd podczas dołączania do drużyny. Spróbuj ponownie.",
                    type: "error"
                });
                console.error(`Error joining team:`, err);
            });
    };
    const handleJoinTeam = (isTeam1: boolean) => {
        const now = Date.now();
        const recent = teamAttempts().filter(ts => now - ts < 10000);
        if (recent.length >= 4) {
            notify({
                message: "Za dużo zmian drużyny! Odczekaj 5 sekund.",
                type: "error"
            });
            setTeamCooldown(true);
            setTimeout(() => {
                setTeamCooldown(false);
                setTeamAttempts([]);
            }, 5000);
            return;
        }
        if (teamCooldown()) return;
        MusicService.playClick();
        JoinTeamHandler(isTeam1, params.gameCode);
        setTeamAttempts([...recent, now]);
    };
    const handleLeaveTeam = () => {
        const now = Date.now();
        const recent = teamAttempts().filter(ts => now - ts < 10000);
        if (recent.length >= 4) {
            notify({
                message: "Za dużo zmian drużyny! Odczekaj 5 sekund.",
                type: "error"
            });
            setTeamCooldown(true);
            setTimeout(() => {
                setTeamCooldown(false);
                setTeamAttempts([]);
            }, 5000);
            return;
        }
        if (teamCooldown()) return;
        MusicService.playClick();
        GameService.connection?.invoke("LeaveTeam", params.gameCode).catch(ignore);
        setTeamAttempts([...recent, now]);
    };
    const handleSettingsChange = (newSettings: GameSettings) => {
        GameService.connection?.invoke("UpdateRoomSettings", params.gameCode, newSettings)
            .catch(err => {
                console.error("Error updating game settings:", err);
                notify({
                    message: "Błąd podczas aktualizacji ustawień gry. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };

    const handlePublicChange = (isPublic: boolean) => {
        GameService.setLobbyPublic(params.gameCode, isPublic)
            .catch(err => {
                console.error("Error updating lobby visibility:", err);
                notify({
                    message: "Błąd podczas zmiany widoczności pokoju. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };

    const handlePasswordChange = async (newPassword: string | null) => {
        try {
            await GameService.setLobbyPassword(params.gameCode, newPassword);
            notify({
                message: newPassword ? "Hasło do pokoju zostało zaktualizowane." : "Hasło do pokoju zostało usunięte.",
                type: "success"
            });
        } catch (err: any) {
            console.error("Error updating lobby password:", err);
            notify({
                message: "Błąd podczas aktualizacji hasła do pokoju.",
                type: "error"
            });
            throw err;
        }
    };

    const handleFetchPassword = async () => {
        return await GameService.getLobbyPassword(params.gameCode);
    };

    const onStartGame = () => {
        GameService.connection?.invoke("StartRoom", params.gameCode).catch(ignore);
    };

    const handleShuffle = () => {
        MusicService.playClick();
        GameService.connection?.invoke("ShuffleTeams", params.gameCode)
            .catch(err => {
                console.error("Error shuffling teams:", err);
                notify({
                    message: "Błąd podczas przetasowywania. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };

    const isHostPlayer = (player: Player) => !!host() && player.connectionId === host()!.connectionId;

    const Team = (props: { label: string; team: Player[]; isTeam1: boolean }) => {
        const accent = props.isTeam1 ? "border-t-navy" : "border-t-wine";
        const iAmHere = () => props.team.some(isMe);
        return (
            <div class={`panel-section border-t-4 ${accent} p-3 flex flex-col`}>
                <div class="flex items-center justify-between mb-2">
                    <h3 class={`title text-lg ${props.isTeam1 ? "text-navy" : "text-wine"}`}>{props.label}</h3>
                    <span class="text-xs text-ink-muted tabular-nums">{props.team.length}/2</span>
                </div>
                <ul class="flex flex-col gap-1.5 flex-1">
                    {props.team.map((user: Player) => (
                        <li
                            class={`flex items-center gap-2.5 rounded px-2 py-1.5 bg-[#fffaf0] border ${isMe(user) ? "border-felt-600" : "border-paper-edge/70"}`}
                        >
                            <Avatar avatar={user.avatar} seed={user.id || user.nickname} size="sm" />
                            <span class={`truncate ${isMe(user) ? "font-semibold text-ink" : "text-ink-soft"}`}>
                                {user.nickname}
                            </span>
                            {isHostPlayer(user) && <FaCrown class="text-brass-dark shrink-0" title="Gospodarz" />}
                        </li>
                    ))}
                    {Array.from({ length: Math.max(0, 2 - props.team.length) }).map(() => (
                        <li class="flex items-center gap-2.5 rounded px-2 py-1.5 border border-dashed border-paper-edge text-ink-muted text-sm italic">
                            <span class="w-8 h-8 rounded-full border-2 border-dashed border-paper-edge shrink-0" />
                            Wolne miejsce
                        </li>
                    ))}
                </ul>
                <div class="mt-3">
                    {iAmHere() ? (
                        <button class="btn btn-secondary btn-sm w-full" onClick={handleLeaveTeam} disabled={teamCooldown()}>
                            <ImExit /> Opuść drużynę
                        </button>
                    ) : (
                        <button
                            class="btn btn-primary btn-sm w-full"
                            disabled={props.team.length === 2 || teamCooldown()}
                            onClick={() => handleJoinTeam(props.isTeam1)}
                        >
                            <IoMdAddCircle /> Dołącz
                        </button>
                    )}
                </div>
            </div>
        );
    };

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />
            <div class={`w-full max-w-6xl mx-auto flex flex-col gap-4 ${discord.isCompact() ? "p-2" : "min-h-screen p-3 sm:p-6"}`}>
                <header class="panel px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-baseline gap-3">
                        <h1 class={`title ${discord.isCompact() ? "text-2xl" : "text-3xl"} text-ink`}>Lobby</h1>
                        <span class="chip">{isStandardMode() ? "Klasyczny" : "Siadany"}</span>
                        {lobbyContext()?.hasPassword && (
                            <span class="chip flex items-center gap-1 border-wine/40 text-wine" title="Pokój chroniony hasłem">
                                <FaLock size={10} /> Hasło
                            </span>
                        )}
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="eyebrow hidden sm:inline">Kod</span>
                        <span class="field w-32 py-1.5 text-center font-mono tracking-widest select-all" title="Kod do gry">
                            {showCode() ? params.gameCode : '••••••••'}
                        </span>
                        <button onClick={() => {
                            setShowCode(!showCode());
                            MusicService.playClick();
                        }} class="btn btn-secondary btn-icon" title={showCode() ? "Ukryj kod" : "Pokaż kod"} aria-label={showCode() ? "Ukryj kod" : "Pokaż kod"}>
                            {showCode() ? <GrHide /> : <GrView />}
                        </button>
                        <button onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(params.gameCode ?? '');
                                MusicService.playClick();
                            } catch (err) {
                                alert("Can't copy - page needs to be secure")
                            }
                        }}
                            class="btn btn-secondary btn-icon" title="Kopiuj kod" aria-label="Kopiuj kod">
                            <FaRegCopy />
                        </button>
                        <button onClick={() => { GameService.connection?.invoke("LeaveRoom", params.gameCode).catch(ignore); navigate("/", { replace: true }); }} class="btn btn-danger btn-sm">
                            <ImExit /> Wyjdź
                        </button>
                    </div>
                </header>

                <div class={`grid gap-4 ${discord.isCompact() ? "" : "md:grid-cols-[minmax(0,1fr)_20rem]"} items-start`}>
                    <div class="flex flex-col gap-4 min-w-0">
                        <section class="panel p-4 sm:p-5">
                            {isStandardMode() ? (
                                <div class="mb-4">
                                    <h2 class="title text-xl text-ink">Tryb klasyczny</h2>
                                    <p class="text-sm text-ink-soft">2–3 graczy, każdy gra na siebie · <span class="tabular-nums">{users().length}/3</span></p>
                                </div>
                            ) : (
                                <div class="mb-4">
                                    <div class="flex items-center justify-between mb-3">
                                        <h2 class="title text-xl text-ink">Drużyny</h2>
                                        {IsHost() && (
                                            <button
                                                class="btn btn-secondary btn-sm flex items-center gap-1.5"
                                                onClick={handleShuffle}
                                                disabled={users().length < 2}
                                                title="Przetasuj graczy między drużynami"
                                            >
                                                <FaRandom class="shrink-0" /> Przetasuj
                                            </button>
                                        )}
                                    </div>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <Team label="Drużyna I" team={team1()} isTeam1={true} />
                                        <Team label="Drużyna II" team={team2()} isTeam1={false} />
                                    </div>
                                </div>
                            )}

                            <div class="flex items-baseline justify-between mb-2">
                                <h2 class="title text-xl text-ink">Przy stole</h2>
                                <span class="text-xs text-ink-muted tabular-nums">{users().length} {users().length === 1 ? "gracz" : "graczy"}</span>
                            </div>
                            <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {users().length > 0 ? (
                                    users().map((user: Player) => (
                                        <li
                                            class={`flex items-center gap-3 rounded px-3 py-2 bg-[#fffaf0] border ${isMe(user) ? "border-felt-600" : "border-paper-edge"}`}
                                        >
                                            <Avatar avatar={user.avatar} seed={user.id || user.nickname} size="md" />
                                            <div class="flex-1 min-w-0 flex items-center gap-2">
                                                <span class={`truncate ${isMe(user) ? "font-semibold text-ink" : "text-ink-soft"}`}>
                                                    {user.nickname}
                                                </span>
                                                {isMe(user) && <span class="chip">Ty</span>}
                                                {isHostPlayer(user) && <FaCrown class="text-brass-dark shrink-0" title="Gospodarz" />}
                                            </div>
                                            {!isHostPlayer(user) && IsHost() && (
                                                <button
                                                    class="btn btn-secondary btn-icon text-wine"
                                                    title={`Wyrzuć ${user.nickname}`}
                                                    aria-label={`Wyrzuć ${user.nickname}`}
                                                    onClick={() => {
                                                        GameService.connection?.invoke("KickPlayer", params.gameCode, user.connectionId).catch(ignore);
                                                        MusicService.playClick();
                                                    }}
                                                >
                                                    <IoMdClose />
                                                </button>
                                            )}
                                        </li>
                                    ))
                                ) : (
                                    <li class="text-ink-muted sm:col-span-2 italic">Brak graczy — problem z połączeniem z serwerem</li>
                                )}
                            </ul>

                            {IsHost() && (
                                <div class="flex flex-col sm:flex-row gap-2 mt-5">
                                    <button
                                        class="btn btn-primary btn-lg flex-1"
                                        onClick={onStartGame}
                                        disabled={!canStartGame()}
                                    >
                                        Rozpocznij grę
                                    </button>
                                    <button
                                        class="btn btn-secondary btn-lg flex items-center justify-center gap-2"
                                        onClick={handleShuffle}
                                        disabled={users().length < 2}
                                        title={isStandardMode() ? "Przetasuj kolejność graczy" : "Przetasuj drużyny"}
                                    >
                                        <FaRandom class="shrink-0" /> Przetasuj
                                    </button>
                                    <button
                                        class="btn btn-secondary btn-lg"
                                        onClick={() => {
                                            GameService.connection?.invoke("AddBots", params.gameCode).catch(ignore);
                                            MusicService.playClick();
                                        }}
                                        disabled={!canAddBots()}
                                    >
                                        Dodaj boty
                                    </button>
                                </div>
                            )}
                            {!IsHost() && (
                                <p class="mt-5 text-sm text-ink-muted italic text-center">Czekamy, aż gospodarz rozpocznie grę…</p>
                            )}
                        </section>
                    </div>

                    <aside class="flex flex-col gap-4 min-w-0">
                        <GameSettingsBox
                            isHost={IsHost()}
                            isPublic={lobbyContext()?.isPublic ?? true}
                            hasPassword={lobbyContext()?.hasPassword ?? false}
                            onChange={handleSettingsChange}
                            onPublicChange={handlePublicChange}
                            onPasswordChange={handlePasswordChange}
                            onFetchPassword={handleFetchPassword}
                            settings={gameSettings()}
                        />

                        {!discord.isCompact() && (
                            <section class="panel p-4">
                                <h2 class="title text-lg text-ink">Podgląd kart</h2>
                                <p class="text-xs text-ink-muted mb-3">Talię i rozmiar kart zmienisz w ustawieniach.</p>
                                <div class="felt-bg rounded p-4 grid grid-cols-2 gap-3 justify-items-center">
                                    <CardComponent card={{ rank: 1, suit: 3, shortName: 'AS', points: 10 }} />
                                    <CardComponent card={{ rank: 2, suit: 2, shortName: 'KH', points: 2 }} />
                                    <CardComponent card={{ rank: 3, suit: 1, shortName: 'QC', points: 3 }} />
                                    <CardComponent card={{ rank: 4, suit: 4, shortName: '10D', points: 1 }} />
                                </div>
                            </section>
                        )}
                    </aside>
                </div>
            </div>
            <Options isOpen={showOptions()} onClose={() => setShowOptions(false)} />
        </>
    );
};

export default Lobby;
