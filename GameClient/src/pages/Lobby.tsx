import { useState, useEffect } from "react";
import { GrHide, GrView } from "react-icons/gr";
import { ImExit } from "react-icons/im";
import { IoMdAddCircle, IoMdClose } from "react-icons/io";
import { FaCrown, FaRegCopy, FaLock, FaRandom } from "react-icons/fa";
import GameService from "../services/GameService";
import { useNavigate, useParams } from "react-router-dom";
import Options from "../components/Options";
import GameSettingsBox from "../components/GameSettingsBox";
import type { GameSettings, LobbyContext, Player } from "./Models";
import MusicService from "../services/MusicService";
import { setCookie, userIdCookieName } from "../utils/Cookies";
import OptionsButton from "../components/OptionButton";
import { useNotification } from "../utils/NotificationContext";
import CardComponent from "../components/CardComponent";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import Avatar from "../components/Avatar";


const Lobby = () => {
    const { notify } = useNotification();
    const navigate = useNavigate();
    const { isCompact } = useDiscordLayout();
    // --- Cooldown states ---
    const [teamCooldown, setTeamCooldown] = useState(false);

    // --- Anti-spam states ---
    const [teamAttempts, setTeamAttempts] = useState<number[]>([]); // timestamps
    const [showOptions, setShowOptions] = useState(false);

    const { gameCode } = useParams<{ gameCode: string }>();
    const [showCode, setShowCode] = useState(false);
    const [lobbyContext, setLobbyContext] = useState<LobbyContext | null>(null);
    const [me, setMe] = useState<Player | null>(null);

    if (!gameCode) {
        navigate("/", { replace: true });
        return;
    }

    useEffect(() => {
        const connection = GameService.connection;

        if (!connection || connection.state === "Disconnected") {
            //Redirect to /join
            navigate("/join/" + gameCode,);
            return
        }

        // Handle lobby updates
        const handleRoomUpdate = (lobbyCtx: LobbyContext) => {
            console.debug("Lobby updated:", lobbyCtx);
            setLobbyContext(lobbyCtx);
            if (me === null) {
                console.debug("Setting me in lobby context");
                var newMe = lobbyCtx.players.find(p => p.connectionId === connection.connectionId);
                setMe(newMe ?? null);
                setCookie(userIdCookieName, newMe?.id || "", 1);
            }
        };

        // Finish lobby start the game
        const handleGameCreated = () => {
            console.log("New game created");
            navigate("/game/" + gameCode, { replace: true });
            return;
        }

        const handleGetKicked = () => {
            confirm("You got kicked")
            navigate("/", { replace: true });
        }

        if (connection.state === "Connected") //Request lobby context
        {
            connection.invoke("GetLobbyContext", gameCode)
        }

        connection.on("Kicked", handleGetKicked); //Got kicked
        connection.on("GameCreated", handleGameCreated); //Game was started
        connection.on("LobbyUpdate", handleRoomUpdate);//Lobby updated

        return () => {
            connection.off("Kicked", handleGetKicked);
            connection.off("GameCreated", handleGameCreated);
            connection.off("LobbyUpdate", handleRoomUpdate);
        };
    }, [GameService.connection]);
    const gameSettings = lobbyContext?.gameSettings || {
        unlimitedWin: false,
        allowRaise: false,
        gameMode: 0
    };

    const host = lobbyContext?.host ?? null;
    const users: Player[] = lobbyContext?.players ?? [];
    const team1: Player[] = lobbyContext?.team1 ?? [];
    const team2: Player[] = lobbyContext?.team2 ?? [];
    const isStandardMode = gameSettings.gameMode === 1;
    const canStartGame = isStandardMode
        ? users.length >= 2 && users.length <= 3
        : team1.length === 2 && team2.length === 2;
    const canAddBots = isStandardMode
        ? users.length < 3
        : team1.length !== 2 || team2.length !== 2;
    const IsHost = () => {
        return GameService.connection?.state === "Connected" && GameService.connection?.connectionId == host?.connectionId;
    }
    const isMe = (player: Player) => me && player.connectionId === me.connectionId;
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
        const recent = teamAttempts.filter(ts => now - ts < 10000);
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
        if (teamCooldown) return;
        MusicService.playClick();
        JoinTeamHandler(isTeam1, gameCode);
        setTeamAttempts([...recent, now]);
    };
    const handleLeaveTeam = () => {
        const now = Date.now();
        const recent = teamAttempts.filter(ts => now - ts < 10000);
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
        if (teamCooldown) return;
        MusicService.playClick();
        GameService.connection?.invoke("LeaveTeam", gameCode);
        setTeamAttempts([...recent, now]);
    };
    const handleSettingsChange = (newSettings: GameSettings) => {
        GameService.connection?.invoke("UpdateRoomSettings", gameCode, newSettings)
            .catch(err => {
                console.error("Error updating game settings:", err);
                notify({
                    message: "Błąd podczas aktualizacji ustawień gry. Spróbuj ponownie.",
                    type: "error"
                });
            });
        console.debug("Settings changed:", newSettings);
    };

    const handlePublicChange = (isPublic: boolean) => {
        GameService.setLobbyPublic(gameCode, isPublic)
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
            await GameService.setLobbyPassword(gameCode, newPassword);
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
        return await GameService.getLobbyPassword(gameCode);
    };

    const onStartGame = () => {
        GameService.connection?.invoke("StartRoom", gameCode);
    };

    const handleShuffle = () => {
        MusicService.playClick();
        GameService.connection?.invoke("ShuffleTeams", gameCode)
            .catch(err => {
                console.error("Error shuffling teams:", err);
                notify({
                    message: "Błąd podczas przetasowywania. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };

    const isHostPlayer = (player: Player) => !!host && player.connectionId === host.connectionId;

    const renderTeam = (label: string, team: Player[], isTeam1: boolean) => {
        const accent = isTeam1 ? "border-t-navy" : "border-t-wine";
        const iAmHere = team.some(u => me && u.connectionId === me.connectionId);
        return (
            <div className={`panel-section border-t-4 ${accent} p-3 flex flex-col`}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className={`title text-lg ${isTeam1 ? "text-navy" : "text-wine"}`}>{label}</h3>
                    <span className="text-xs text-ink-muted tabular-nums">{team.length}/2</span>
                </div>
                <ul className="flex flex-col gap-1.5 flex-1">
                    {team.map((user: Player, idx: number) => (
                        <li
                            key={idx}
                            className={`flex items-center gap-2.5 rounded px-2 py-1.5 bg-[#fffaf0] border ${isMe(user) ? "border-felt-600" : "border-paper-edge/70"}`}
                        >
                            <Avatar avatar={user.avatar} seed={user.id || user.nickname} size="sm" />
                            <span className={`truncate ${isMe(user) ? "font-semibold text-ink" : "text-ink-soft"}`}>
                                {user.nickname}
                            </span>
                            {isHostPlayer(user) && <FaCrown className="text-brass-dark shrink-0" title="Gospodarz" />}
                        </li>
                    ))}
                    {Array.from({ length: Math.max(0, 2 - team.length) }).map((_, idx) => (
                        <li key={"empty" + idx} className="flex items-center gap-2.5 rounded px-2 py-1.5 border border-dashed border-paper-edge text-ink-muted text-sm italic">
                            <span className="w-8 h-8 rounded-full border-2 border-dashed border-paper-edge shrink-0" />
                            Wolne miejsce
                        </li>
                    ))}
                </ul>
                <div className="mt-3">
                    {iAmHere ? (
                        <button className="btn btn-secondary btn-sm w-full" onClick={handleLeaveTeam} disabled={teamCooldown}>
                            <ImExit /> Opuść drużynę
                        </button>
                    ) : (
                        <button
                            className="btn btn-primary btn-sm w-full"
                            disabled={team.length === 2 || teamCooldown}
                            onClick={() => handleJoinTeam(isTeam1)}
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
            <div className={`w-full max-w-6xl mx-auto flex flex-col gap-4 ${isCompact ? "p-2" : "min-h-screen p-3 sm:p-6"}`}>
                <header className="panel px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-baseline gap-3">
                        <h1 className={`title ${isCompact ? "text-2xl" : "text-3xl"} text-ink`}>Lobby</h1>
                        <span className="chip">{isStandardMode ? "Klasyczny" : "Siadany"}</span>
                        {lobbyContext?.hasPassword && (
                            <span className="chip flex items-center gap-1 border-wine/40 text-wine" title="Pokój chroniony hasłem">
                                <FaLock size={10} /> Hasło
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="eyebrow hidden sm:inline">Kod</span>
                        <span className="field w-32 py-1.5 text-center font-mono tracking-widest select-all" title="Kod do gry">
                            {showCode ? gameCode : '••••••••'}
                        </span>
                        <button onClick={() => {
                            setShowCode(!showCode);
                            MusicService.playClick();
                        }} className="btn btn-secondary btn-icon" title={showCode ? "Ukryj kod" : "Pokaż kod"} aria-label={showCode ? "Ukryj kod" : "Pokaż kod"}>
                            {showCode ? <GrHide /> : <GrView />}
                        </button>
                        <button onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(gameCode ?? '');
                                MusicService.playClick();
                            } catch (err) {
                                console.log("Can't copy - sorry")
                                alert("Can't copy - page needs to be secure")
                            }
                        }}
                            className="btn btn-secondary btn-icon" title="Kopiuj kod" aria-label="Kopiuj kod">
                            <FaRegCopy />
                        </button>
                        <button onClick={() => { GameService.connection?.invoke("LeaveRoom", gameCode); navigate("/", { replace: true }); }} className="btn btn-danger btn-sm">
                            <ImExit /> Wyjdź
                        </button>
                    </div>
                </header>

                <div className={`grid gap-4 ${isCompact ? "" : "md:grid-cols-[minmax(0,1fr)_20rem]"} items-start`}>
                    <div className="flex flex-col gap-4 min-w-0">
                        <section className="panel p-4 sm:p-5">
                            {isStandardMode ? (
                                <div className="mb-4">
                                    <h2 className="title text-xl text-ink">Tryb klasyczny</h2>
                                    <p className="text-sm text-ink-soft">2–3 graczy, każdy gra na siebie · <span className="tabular-nums">{users.length}/3</span></p>
                                </div>
                            ) : (
                                <div className="mb-4">
                                    <div className="flex items-center justify-between mb-3">
                                        <h2 className="title text-xl text-ink">Drużyny</h2>
                                        {IsHost() && (
                                            <button
                                                className="btn btn-secondary btn-sm flex items-center gap-1.5"
                                                onClick={handleShuffle}
                                                disabled={users.length < 2}
                                                title="Przetasuj graczy między drużynami"
                                            >
                                                <FaRandom className="shrink-0" /> Przetasuj
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {renderTeam("Drużyna I", team1, true)}
                                        {renderTeam("Drużyna II", team2, false)}
                                    </div>
                                </div>
                            )}

                            <div className="flex items-baseline justify-between mb-2">
                                <h2 className="title text-xl text-ink">Przy stole</h2>
                                <span className="text-xs text-ink-muted tabular-nums">{users.length} {users.length === 1 ? "gracz" : "graczy"}</span>
                            </div>
                            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {users.length > 0 ? (
                                    users.map((user: Player, index: number) => (
                                        <li
                                            key={index}
                                            className={`flex items-center gap-3 rounded px-3 py-2 bg-[#fffaf0] border ${isMe(user) ? "border-felt-600" : "border-paper-edge"}`}
                                        >
                                            <Avatar avatar={user.avatar} seed={user.id || user.nickname} size="md" />
                                            <div className="flex-1 min-w-0 flex items-center gap-2">
                                                <span className={`truncate ${isMe(user) ? "font-semibold text-ink" : "text-ink-soft"}`}>
                                                    {user.nickname}
                                                </span>
                                                {isMe(user) && <span className="chip">Ty</span>}
                                                {isHostPlayer(user) && <FaCrown className="text-brass-dark shrink-0" title="Gospodarz" />}
                                            </div>
                                            {!isHostPlayer(user) && IsHost() && (
                                                <button
                                                    className="btn btn-secondary btn-icon text-wine"
                                                    title={`Wyrzuć ${user.nickname}`}
                                                    aria-label={`Wyrzuć ${user.nickname}`}
                                                    onClick={() => {
                                                        GameService.connection?.invoke("KickPlayer", gameCode, user.connectionId);
                                                        MusicService.playClick();
                                                    }}
                                                >
                                                    <IoMdClose />
                                                </button>
                                            )}
                                        </li>
                                    ))
                                ) : (
                                    <li className="text-ink-muted sm:col-span-2 italic">Brak graczy — problem z połączeniem z serwerem</li>
                                )}
                            </ul>

                            {IsHost() && (
                                <div className="flex flex-col sm:flex-row gap-2 mt-5">
                                    <button
                                        className="btn btn-primary btn-lg flex-1"
                                        onClick={onStartGame}
                                        disabled={!canStartGame}
                                    >
                                        Rozpocznij grę
                                    </button>
                                    <button
                                        className="btn btn-secondary btn-lg flex items-center justify-center gap-2"
                                        onClick={handleShuffle}
                                        disabled={users.length < 2}
                                        title={isStandardMode ? "Przetasuj kolejność graczy" : "Przetasuj drużyny"}
                                    >
                                        <FaRandom className="shrink-0" /> Przetasuj
                                    </button>
                                    <button
                                        className="btn btn-secondary btn-lg"
                                        onClick={() => {
                                            GameService.connection?.invoke("AddBots", gameCode);
                                            MusicService.playClick();
                                        }}
                                        disabled={!canAddBots}
                                    >
                                        Dodaj boty
                                    </button>
                                </div>
                            )}
                            {!IsHost() && (
                                <p className="mt-5 text-sm text-ink-muted italic text-center">Czekamy, aż gospodarz rozpocznie grę…</p>
                            )}
                        </section>
                    </div>

                    <aside className="flex flex-col gap-4 min-w-0">
                        <GameSettingsBox
                            isHost={IsHost()}
                            isPublic={lobbyContext?.isPublic ?? true}
                            hasPassword={lobbyContext?.hasPassword ?? false}
                            onChange={handleSettingsChange}
                            onPublicChange={handlePublicChange}
                            onPasswordChange={handlePasswordChange}
                            onFetchPassword={handleFetchPassword}
                            settings={gameSettings}
                        />

                        {!isCompact && (
                            <section className="panel p-4">
                                <h2 className="title text-lg text-ink">Podgląd kart</h2>
                                <p className="text-xs text-ink-muted mb-3">Talię i rozmiar kart zmienisz w ustawieniach.</p>
                                <div className="felt-bg rounded p-4 grid grid-cols-2 gap-3 justify-items-center">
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
            <Options isOpen={showOptions} onClose={() => setShowOptions(false)} />
        </>
    );
};

export default Lobby;
