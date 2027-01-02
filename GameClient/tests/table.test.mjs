import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

let browser, server, origin;
before(async () => {
    server = await createServer({
        define: { "import.meta.env.VITE_BACKEND_URL": JSON.stringify("/api") },
        server: { host: "127.0.0.1", port: 0, hmr: false },
    });
    await server.listen();
    origin = server.resolvedUrls.local[0];
    browser = await chromium.launch();
});
after(async () => {
    await browser?.close();
    await server?.close();
});

const players = ["Ala", "Ola", "Jan", "Ewa"].map((nickname, i) => ({ nickname, id: String(i), connectionId: "c" + i }));
const cards = ["AH", "KH", "QH", "JH"].map((shortName, i) => ({ shortName, suit: 3, rank: i + 1, points: 11 - i }));
const gameCtx = {
    gamePhase: 2, currentPlayer: players[0], cardsOnTable: [], gameMode: 0, currentBet: 120,
    disconnectedPlayers: [], passedPlayers: [], trumpSuit: 0, takeWinner: null,
};

async function open(t, path, handle, init) {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    if (init) await page.addInitScript(init);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });
    await page.context().addCookies([{ name: "tysiac_admin_token", value: "test", url: origin }]);
    let socket, connections = 0;
    const calls = [];
    const emit = (e, ...a) => socket.send(JSON.stringify({ e, a }));
    await page.routeWebSocket("**/gameHub*", ws => {
        socket = ws;
        ws.onMessage(raw => {
            const { i, m, a } = JSON.parse(raw);
            calls.push([m, ...a]);
            const r = handle(m, emit) ?? [];
            ws.send(JSON.stringify(r instanceof Error ? { i, x: r.message } : { i, r }));
        });
        ws.send(JSON.stringify({ c: "c" + connections++ }));
    });
    await page.goto(origin + path);
    await page.waitForLoadState("networkidle");
    assert(socket, "expected game connection");
    return { page, emit, calls, disconnect: () => socket.close() };
}

for (const admin of [true, false]) {
    test(`${admin ? "Admin" : "Public"} spectator keeps perspective and subscribes again`, async t => {
        const method = admin ? "AdminSpectateGame" : "WatchGame";
        const { page, disconnect, calls, emit } = await open(t, admin ? "sys/panel/spectate/ABC" : "watch/ABC", (m, send) => {
            if (m !== method) return;
            send(admin ? "AdminSpectatorUpdate" : "PublicSpectatorUpdate", {
                gameCtx, players: players.map((player, i) => ({ player, team: i % 2, hand: [cards[i]], handCount: 1 })),
            });
            if (admin) send("AdminHistory", "ABC", [{
                round: 0, seat: 1, action: "bid:120", bot: true, options: [["pass", -1], ["bid:120", 2.5]],
            }]);
        });
        await page.locator('[data-position="left"]').click();
        await page.waitForSelector('[data-position="bottom"][data-seat="c1"]');
        await page.getByRole("combobox", { name: "Perspektywa" }).selectOption("2");
        await disconnect();
        await page.waitForSelector('[data-position="bottom"][data-seat="c2"]');
        if (admin) {
            await page.getByText("Historia i AI (1)").click();
            await page.getByText("Oceny modelu", { exact: false }).click();
            await page.getByText("2.500").waitFor();
        }
        await t.test("one subscription for each connection", async () => {
            const deadline = Date.now() + 4000;
            while (calls.filter(([m]) => m === method).length < 2 && Date.now() < deadline) await page.waitForTimeout(30);
            assert.equal(calls.filter(([m]) => m === method).length, 2);
        });
        assert.equal(await page.locator('[data-position="bottom"]').getAttribute("data-seat"), "c2");
        assert.equal(await page.locator(".spectator-hand img").count(), admin ? 4 : 0);
        if (!admin) {
            emit("RoomClosed", "ABC", "expired");
            await page.waitForURL(origin);
            await page.getByText(/Gra wygasła/).waitFor();
        }
    });
}

test("Distribution sends selected cards to distinct recipients, then returns to menu on closure", async t => {
    const { page, calls, emit } = await open(t, "", (m, send) => {
        if (m === "GetGameContext") send("UpdateContext", {
            gameCtx, userCtx: {
                me: players[0], otherPlayers: players.slice(1), otherPlayersCards: [5, 5, 5], hand: cards,
                myTeam: 0, myTeamScore: [0], opponentScore: [0], otherPlayersScores: [[0], [0], [0]],
                myTeamRoundScore: 0, opponentRoundScore: 0,
            },
        });
    });
    emit("ReconnectState", "ABC");
    await page.locator("[data-hand-card]").first().waitFor();
    for (const key of ["ArrowRight", "1", "ArrowRight", "1"]) await page.keyboard.press(key);
    const moves = calls.filter(([m]) => m === "GiveCard");
    assert.deepEqual(moves.map(move => move[3]), ["c1", "c2"]);
    assert.notEqual(moves[0][2], moves[1][2]);
    emit("RoomClosed", "ABC", "admin");
    await page.waitForURL(origin);
    await page.getByText(/Administrator zakończył/).waitFor();
});

test("Admin filters combine and closure requires confirmation for a specific game", async t => {
    const { page, calls } = await open(t, "sys/panel", m => {
        if (m === "AdminValidateToken") return true;
        if (m === "AdminGetAllGames") return ["ABC", "DEF"].map((code, index) => ({
            code, gameId: code + "-id", gameMode: index, gamePhase: 1, durationSeconds: 700,
            idleSeconds: index * 400, spectators: 2, players: [{ nickname: "Ala", isBot: !!index }],
            humanCount: 1, disconnectedCount: 0,
        }));
        if (m === "AdminListGameLogs") return { games: [] };
    });
    await page.getByLabel("Aktywność").selectOption("idle");
    await page.getByLabel("Tryb", { exact: true }).selectOption("1");
    await page.getByLabel("Boty", { exact: true }).selectOption("no");
    await page.getByText("Brak stołów", { exact: false }).waitFor();
    await page.getByLabel("Boty", { exact: true }).selectOption("yes");
    const button = page.getByRole("button", { name: "Zamknij", exact: true });
    page.once("dialog", dialog => dialog.dismiss());
    await button.click();
    assert(!calls.some(([method]) => method === "AdminCloseGame"));
    page.once("dialog", dialog => dialog.accept());
    await button.click();
    await page.getByText("Zamknięto stół DEF.").waitFor();
    assert.deepEqual(calls.find(([method]) => method === "AdminCloseGame"), ["AdminCloseGame", "test", "DEF", "DEF-id"]);
});

test("Player returns to the menu if the table disappeared during a disconnect", async t => {
    let requests = 0;
    const { page, emit, disconnect } = await open(t, "", m => {
        if (m === "GetGameContext" && ++requests === 2) return new Error("Game not found");
    });
    emit("ReconnectState", "ABC");
    await page.waitForURL(origin + "game/ABC");
    await page.waitForLoadState("networkidle");
    assert.equal(requests, 1);
    await disconnect();
    await page.getByText("Stół jest już zamknięty.").waitFor();
    await page.waitForURL(origin);
    assert.equal(requests, 2);
});

test("Idle lobby shows a specific expiry message", async t => {
    const { page, emit } = await open(t, "", () => {});
    emit("RoomCreated", "ABC");
    await page.waitForURL(origin + "lobby/ABC");
    await page.waitForLoadState("networkidle");
    emit("RoomClosed", "ABC", "lobby");
    await page.waitForURL(origin);
    await page.getByText(/Pokój wygasł/).waitFor();
});

function recordEffects() {
    window.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
        window.played.push(this.buffer.duration);
        return start.apply(this, args);
    };
}

test("Auction clicks follow actual bid changes with mouse and keyboard", async t => {
    const { page, emit } = await open(t, "", () => {}, recordEffects);
    emit("ReconnectState", "ABC");
    await page.waitForURL(origin + "game/ABC");
    await page.waitForLoadState("networkidle");
    const update = gamePhase => emit("UpdateContext", {
        gameCtx: { ...gameCtx, gamePhase },
        userCtx: {
            me: players[0], otherPlayers: players.slice(1), otherPlayersCards: [5, 5, 5], hand: cards,
            myTeam: 0, myTeamScore: [0], opponentScore: [0], otherPlayersScores: [[0], [0], [0]],
            myTeamRoundScore: 0, opponentRoundScore: 0,
        },
    });
    update(1);
    await page.getByTitle("Podbij o 10").click();
    await page.getByTitle("Obniż o 10").click();
    await page.keyboard.press("ArrowLeft"); // Already at the minimum.
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => window.played.length >= 3);
    update(6);
    await page.getByText("Wygrałeś licytację").waitFor();
    await page.getByTitle("Podbij o 10").click();
    await page.waitForFunction(() => window.played.length >= 4);
    const played = await page.evaluate(() => window.played);
    assert.equal(played.length, 4);
    assert(played.every(duration => duration > 0.4 && duration < 0.5));
});

test("Live viewers hear the same slide for transfers and plays, then shuffle, respecting mute", async t => {
    const { page, emit } = await open(t, "watch/ABC", () => {}, recordEffects);
    const update = (gamePhase, counts, cardsOnTable = []) => emit("PublicSpectatorUpdate", {
        gameCtx: { ...gameCtx, gamePhase, cardsOnTable },
        players: players.map((player, i) => ({ player, team: i % 2, hand: [], handCount: counts[i] })),
    });
    update(2, [9, 5, 5, 5]);
    await page.locator('[data-position="left"]').click();
    update(2, [8, 6, 5, 5]);
    update(2, [8, 6, 5, 5]);
    update(2, [7, 6, 6, 5]);
    update(3, [6, 6, 6, 6]);
    await page.waitForFunction(() => window.played.length >= 3);
    update(3, [5, 6, 6, 6], cards.slice(0, 1));
    update(3, [5, 6, 6, 6], cards.slice(0, 1));
    update(3, [5, 5, 6, 6], cards.slice(0, 2));
    update(3, [5, 5, 5, 6], cards.slice(0, 3));
    update(5, [5, 5, 5, 5], cards);
    await page.waitForFunction(() => window.played.length >= 7);
    update(1, [5, 5, 5, 5]);
    await page.waitForFunction(() => window.played.length >= 8);
    await page.evaluate(() => { document.cookie = "soundMuted=true; path=/"; });
    update(2, [9, 5, 5, 5]);
    update(2, [8, 6, 5, 5]);
    await page.waitForFunction(() => document.querySelectorAll(".card-back").length === 24);
    const played = await page.evaluate(() => window.played);
    assert.equal(played.length, 8);
    assert(played.slice(0, 7).every(duration => duration === played[0] && duration < 0.35));
    assert(played[7] > 0.6);
});
