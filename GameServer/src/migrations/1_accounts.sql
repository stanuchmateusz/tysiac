CREATE TABLE "Users" (
    "Id" uuid NOT NULL,
    "DisplayName" character varying(25) NOT NULL,
    "Avatar" character varying(256),
    "DiscordUserId" character varying(32),
    "CreatedAt" timestamp with time zone NOT NULL,
    CONSTRAINT "PK_Users" PRIMARY KEY ("Id")
);
CREATE UNIQUE INDEX "IX_Users_DiscordUserId" ON "Users" ("DiscordUserId") WHERE "DiscordUserId" IS NOT NULL;

CREATE TABLE "FinishedGames" (
    "Id" uuid NOT NULL,
    "GameId" character varying(64) NOT NULL,
    "RoomCode" character varying(16) NOT NULL,
    "GameMode" character varying(32) NOT NULL,
    "EndedAt" timestamp with time zone NOT NULL,
    CONSTRAINT "PK_FinishedGames" PRIMARY KEY ("Id")
);
CREATE UNIQUE INDEX "IX_FinishedGames_GameId" ON "FinishedGames" ("GameId");

CREATE TABLE "PasskeyCredentials" (
    "Id" uuid NOT NULL,
    "UserId" uuid NOT NULL,
    "CredentialId" bytea NOT NULL,
    "PublicKey" bytea NOT NULL,
    "SignCount" bigint NOT NULL,
    "AaGuid" uuid,
    "Transports" text,
    "CreatedAt" timestamp with time zone NOT NULL,
    CONSTRAINT "PK_PasskeyCredentials" PRIMARY KEY ("Id"),
    CONSTRAINT "FK_PasskeyCredentials_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "IX_PasskeyCredentials_CredentialId" ON "PasskeyCredentials" ("CredentialId");
CREATE INDEX "IX_PasskeyCredentials_UserId" ON "PasskeyCredentials" ("UserId");

CREATE TABLE "FinishedGameSeats" (
    "Id" uuid NOT NULL,
    "FinishedGameId" uuid NOT NULL,
    "UserId" uuid,
    "PlayerId" character varying(64) NOT NULL,
    "Nickname" character varying(25) NOT NULL,
    "Team" character varying(16) NOT NULL,
    "FinalScore" integer NOT NULL,
    "IsWinner" boolean NOT NULL,
    "IsBot" boolean NOT NULL,
    "Seat" integer NOT NULL,
    CONSTRAINT "PK_FinishedGameSeats" PRIMARY KEY ("Id"),
    CONSTRAINT "FK_FinishedGameSeats_FinishedGames_FinishedGameId" FOREIGN KEY ("FinishedGameId") REFERENCES "FinishedGames" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_FinishedGameSeats_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE SET NULL
);
CREATE INDEX "IX_FinishedGameSeats_FinishedGameId" ON "FinishedGameSeats" ("FinishedGameId");
CREATE INDEX "IX_FinishedGameSeats_UserId" ON "FinishedGameSeats" ("UserId");
