export interface Player {
    id: string;
    connectionId: string;
    nickname: string;
}
export interface ChatMessage {
    nickname: string;
    message: string;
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
}

export interface GameSettings {
    unlimitedWin: boolean;
    allowRaise: boolean;
    gameMode: number;
}
export interface ChatMessage {
    nickname: string;
    message: string;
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
}
