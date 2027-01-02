export interface Player {
    id: string;
    connectionId: string;
    nickname: string;
    avatar?: string | null;
}

export interface UpdateContext {
    gameCtx: GameContext;
    userCtx: GameUserContext;
}

export interface LobbyContext {
    players: Player[];
    host: Player;
    team1: Player[];
    team2: Player[];
    code: string;
    gameSettings: GameSettings;
    isPublic?: boolean;
    hasPassword?: boolean;
}

export interface PublicLobbySummary {
    code: string;
    hostNickname: string;
    playerCount: number;
    maxPlayers: number;
    gameMode: number;
    allowRaise: boolean;
    unlimitedWin: boolean;
    team1Count: number;
    team2Count: number;
    hasPassword: boolean;
}

export interface AdminLobbyPlayerSummary {
    nickname: string;
    isBot: boolean;
}

export interface AdminLobbySummary {
    code: string;
    hostNickname: string;
    playerCount: number;
    maxPlayers: number;
    gameMode: number;
    allowRaise: boolean;
    unlimitedWin: boolean;
    isPublic: boolean;
    hasPassword?: boolean;
    team1Count: number;
    team2Count: number;
    players: AdminLobbyPlayerSummary[];
}

export interface AdminGamePlayerSummary {
    nickname: string;
    isBot: boolean;
    team: number | null;
}

export interface AdminMove {
    round: number;
    seat: number;
    bot: boolean;
    action: string;
    options: [string, number | null][];
}

export interface AdminGameSummary {
    gameId: string;
    durationSeconds: number | null;
    idleSeconds: number;
    spectators: number;
    code: string;
    gameMode: number;
    gamePhase: number;
    playerCount: number;
    humanCount: number;
    disconnectedCount: number;
    players: AdminGamePlayerSummary[];
}

export interface AdminSpectatorPlayerView {
    player: Player;
    hand: Card[];
    handCount?: number;
    team: number | null;
    score: number[];
}

export interface AdminSpectatorContext {
    gameCtx: GameContext;
    players: AdminSpectatorPlayerView[];
    remainingDeck: Card[] | null;
    teamRoundScores: Record<number, number>;
}

export interface AdminGameLogSummary {
    gameId: string;
    roomCode: string;
    startedAt: string;
    lastEventAt: string;
    gameMode: number;
    players: AdminGamePlayerSummary[];
    finished: boolean;
    finalScores: Record<string, number> | null;
    winningTeams: string[] | null;
}

export interface AdminGameLogList {
    loggingEnabled: boolean;
    games: AdminGameLogSummary[];
}

export interface AdminReplayFrame {
    ts: string;
    eventType: string;
    roundIdx: number;
    stepIdx: number;
    caption: string;
    leaderConnectionId: string | null;
    spectator: AdminSpectatorContext;
    scoreHistory?: Record<string, number[]>;
}

export interface AdminGameReplay {
    gameId: string;
    roomCode: string;
    gameMode: number;
    frames: AdminReplayFrame[];
}

export interface GameSettings {
    unlimitedWin: boolean;
    allowRaise: boolean;
    gameMode: number;
}
export interface Card {
    rank: number;
    suit: number;
    points: number;
    shortName: string;
}

export interface GameContext {
    currentPlayer: Player;
    gamePhase: number;
    cardsOnTable: Card[];
    trumpSuit: number;
    currentBet: number;
    gameMode: number;
    disconnectedPlayers: Player[];
    passedPlayers: Player[];
    takeWinner: Player | null; //Not null only when gamePhase is 5 (ShowTable)
    gameId?: string;
    isPublic?: boolean;
}

export interface GameUserContext {
    me: Player;
    otherPlayers: Player[];
    otherPlayersCards: number[];
    hand: Card[];
    myTeam: number;
    myTeamScore: number[]; //my
    opponentScore: number[]; //wy (aggregated for backward compatibility)
    otherPlayersScores: number[][]; // Individual scores for each other player
    myTeamRoundScore: number;
    opponentRoundScore: number;
}

export interface RoundSummary {
    roundBet: number,
    didWeWonBet: boolean,
    myTeamScoreFromCards: number,
    opponentScoreFromCards: number,
    myTeamMeldSuits: number[],
    opponentMeldSuits: number[],
    myTeamFinalScore: number,
    opponentFinalScore: number,
    otherPlayersScoreFromCards?: number[],
    otherPlayersMeldSuits?: number[][],
    otherPlayersFinalScores?: number[],
}

export interface RematchVoteState {
    votesNeeded: number;
    votesCount: number;
    votedPlayerIds: string[];
    declinedPlayerIds: string[];
    votedPlayerNicknames: string[];
    declinedPlayerNicknames: string[];
}
