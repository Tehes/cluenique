/* --------------------------------------------------------------------------------------------------
Imports
---------------------------------------------------------------------------------------------------*/
import { DurableObject } from "cloudflare:workers";
import wordsJson from "../data/words.json";

/* --------------------------------------------------------------------------------------------------
Variables
---------------------------------------------------------------------------------------------------*/
const origins = new Set(["https://tehes.github.io", "http://127.0.0.1:5500", "http://localhost:5500"]);
const lifetime = 6 * 60 * 60 * 1000;
const maxCodeAttempts = 5;
const maxPlayers = 12;
const deckSize = 13;
// The prebuilt Worker imports the JSON file as a text module.
const wordList = JSON.parse(wordsJson);

/* --------------------------------------------------------------------------------------------------
Request routing
---------------------------------------------------------------------------------------------------*/
export default {
    async fetch(request, env) {
        const path = new URL(request.url).pathname;
        if (!origins.has(request.headers.get("Origin"))) {
            return new Response(null, { status: 403 });
        }
        if (request.headers.get("Upgrade") !== "websocket" || !/^\/(new|\d{6})$/.test(path)) {
            return new Response(null, { status: 400 });
        }
        const create = path === "/new";
        const headers = new Headers(request.headers);
        for (let attempt = 0; attempt < maxCodeAttempts; attempt++) {
            const code = create
                ? String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000)
                : path.slice(1);
            headers.set("X-Game-Code", code);
            const response = await env.ROOMS.getByName(code).fetch(new Request(request, { headers }));
            if (!create || response.status !== 409) {
                return response;
            }
        }
        return new Response(null, { status: 503 });
    },
};

/* --------------------------------------------------------------------------------------------------
Input validation
---------------------------------------------------------------------------------------------------*/
function cleanText(value, limit) {
    if (typeof value !== "string" || value.length > limit || /[\u0000-\u001f\u202a-\u202e]/u.test(value)) {
        return "";
    }
    return value.trim().normalize("NFC");
}

/* --------------------------------------------------------------------------------------------------
Game and rounds
---------------------------------------------------------------------------------------------------*/
function startGame(room) {
    const words = [...new Set(wordList)];
    for (let i = words.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [words[i], words[j]] = [words[j], words[i]];
    }
    room.game = {
        deck: words,
        startingPlayers: room.players.length,
        resultAssigned: false,
        left: deckSize,
        score: 0,
        streak: 0,
        shield: false,
        history: [],
    };
    beginRound(room, room.players[Math.floor(Math.random() * room.players.length)]);
}

function currentCard(game) {
    return game.deck.slice((game.left - 1) * 5, game.left * 5);
}

function beginRound(room, player) {
    room.phase = "pick";
    room.game.round = {
        id: crypto.randomUUID(),
        guesser: player.id,
        count: room.players.length === 3 ? 2 : 1,
        clues: [],
        revision: 0,
    };
}

function activeCount(room) {
    return room.players.length - (room.game.round.waiting?.length ?? 0);
}

function roundLeader(room, online) {
    const round = room.game.round;
    if (room.host !== round.guesser) {
        return room.host;
    }
    // Keep the host role intact while the next connected clue giver runs this round.
    const players = room.players.filter((p) => !round.waiting?.includes(p.id));
    const index = players.findIndex((p) => p.id === room.host);
    for (let offset = 1; offset < players.length; offset++) {
        const player = players[(index + offset) % players.length];
        if (online.has(player.id)) {
            return player.id;
        }
    }
    // With no connected helpers, keep the first one assigned until someone returns.
    return players[(index + 1) % players.length].id;
}

function checkClues(room) {
    const round = room.game.round;
    if (round.clues.length !== (activeCount(room) - 1) * round.count) {
        return;
    }
    // If a helper leaves during review, only reconsider automatic marks.
    for (const clue of round.clues) {
        if (room.phase === "write" || clue.autoCrossed) {
            const word = clue.word.toLowerCase();
            clue.crossed = round.clues.some((other) =>
                other !== clue && other.word.toLowerCase() === word
            );
            clue.autoCrossed = clue.crossed;
        }
    }
    room.phase = "review";
}

function finishRound(room, outcome) {
    const game = room.game;
    const round = game.round;
    const entry = { word: round.word, guess: round.guess, outcome };
    game.left--;
    if (outcome === "hit") {
        game.score++;
        game.streak++;
        if (game.streak === 3 && !game.shield) {
            game.shield = true;
            entry.earned = true;
        }
    } else {
        game.streak = 0;
        if (outcome === "miss") {
            if (game.shield) {
                game.shield = false;
                entry.saved = true;
            } else if (game.left > 0) {
                game.left--;
                entry.lostCard = true;
            } else if (game.score > 0) {
                game.score--;
                entry.lostPoint = true;
            }
        }
    }
    game.history.push(entry);
    if (!game.left) {
        delete round.waiting;
    }
    room.phase = "result";
}

function removePlayer(room, target) {
    const index = room.players.findIndex((player) => player.id === target);
    if (index < 0) {
        return;
    }
    room.players.splice(index, 1);
    if (room.host === target) {
        const active = room.players.find((p) => !room.game?.round.waiting?.includes(p.id));
        room.host = (active ?? room.players[0])?.id;
    }
    if (room.phase === "lobby" || room.phase === "end") {
        return;
    }
    const game = room.game;
    const round = game.round;
    if (room.players.length < 3 && !(room.phase === "result" && !game.left)) {
        room.phase = "lobby";
        delete room.game;
    } else if (round.waiting?.includes(target)) {
        round.waiting = round.waiting.filter((id) => id !== target);
    } else if (room.phase === "result") {
        if (round.guesser === target) {
            // Keep the next guesser first and leave the tail open for more arrivals.
            room.players = [...room.players.slice(index), ...room.players.slice(0, index)];
            delete round.guesser;
        }
        if (!activeCount(room)) {
            delete round.waiting;
        }
    } else if (round.guesser === target || activeCount(room) < 3) {
        // Start a fresh card if a replacement is needed. Helpers already saw this card.
        const guesser = room.players.find((p) => p.id === round.guesser);
        game.deck.splice((game.left - 1) * 5, 5);
        beginRound(room, guesser ?? room.players[index % room.players.length]);
    } else if (room.phase === "write" || room.phase === "review") {
        round.clues = round.clues.filter((clue) => clue.author !== target);
        round.revision++;
        checkClues(room);
    }
}

/* --------------------------------------------------------------------------------------------------
Player actions
---------------------------------------------------------------------------------------------------*/
function play(room, id, action, online) {
    const game = room.game;
    const round = game?.round;
    const guessing = round?.guesser === id;
    const invalid = "Die Ansicht hat sich geändert. Bitte versuche es erneut.";
    if (action.phase !== room.phase || action.round !== round?.id) {
        return invalid;
    }
    const restricted = ["release", "hit", "miss", "next"].includes(action.type);
    if (restricted && round && id !== roundLeader(room, online)) {
        return "Nur die Spielleitung kann diese Aktion ausführen.";
    }
    switch (room.phase) {
        case "lobby":
            if (action.type === "start" && id === room.host && room.players.length >= 3) {
                startGame(room);
                return;
            }
            break;
        case "pick":
            if (action.type === "pick" && guessing && [1, 2, 3, 4, 5].includes(action.number)) {
                round.word = currentCard(game)[action.number - 1];
                room.phase = "write";
                return;
            }
            break;
        case "write": {
            if (action.type !== "write" || guessing || round.clues.some((c) => c.author === id)) {
                break;
            }
            if (!Array.isArray(action.words) || action.words.length !== round.count) {
                return invalid;
            }
            const words = action.words.map((value) => cleanText(value, 32));
            if (words.some((word) => !word || /\s/u.test(word))) {
                return "Bitte gib pro Feld ein einzelnes Wort ein.";
            }
            for (const word of words) {
                round.clues.push({ id: crypto.randomUUID(), word, author: id, crossed: false });
            }
            checkClues(room);
            return;
        }
        case "review": {
            if (guessing) {
                break;
            }
            if (action.type === "mark") {
                const clue = round.clues.find((item) => item.id === action.clue);
                if (!clue || typeof action.crossed !== "boolean") {
                    return invalid;
                }
                clue.crossed = action.crossed;
                clue.autoCrossed = false;
                round.revision++;
                return;
            }
            if (action.type === "release" && action.revision === round.revision) {
                if (round.clues.every((item) => item.crossed)) {
                    finishRound(room, "empty");
                } else {
                    room.phase = "guess";
                }
                return;
            }
            break;
        }
        case "guess":
            if (guessing && action.type === "pass") {
                finishRound(room, "pass");
                return;
            }
            if (guessing && action.type === "guess") {
                const guess = cleanText(action.guess, 64);
                if (!guess) {
                    return "Gib deine Lösung ein oder passe.";
                }
                round.guess = guess;
                if (guess.toLowerCase() === round.word.toLowerCase()) {
                    finishRound(room, "hit");
                } else {
                    room.phase = "judge";
                }
                return;
            }
            break;
        case "judge":
            if (!guessing && ["hit", "miss"].includes(action.type)) {
                finishRound(room, action.type);
                return;
            }
            break;
        case "result":
            if (action.type === "next") {
                if (game.left === 0) {
                    room.phase = "end";
                } else {
                    const index = room.players.findIndex((p) => p.id === round.guesser);
                    beginRound(room, room.players[(index + 1) % room.players.length]);
                }
                return;
            }
            break;
        case "end":
            if (action.type === "restart" && room.host === id) {
                delete room.game;
                room.phase = "lobby";
                return;
            }
    }
    return invalid;
}

/* --------------------------------------------------------------------------------------------------
Player view
---------------------------------------------------------------------------------------------------*/
// Build a fresh view for each seat. Never serialize the room or deck to a client.
function view(room, id, online) {
    const { code, phase, host, game } = room;
    const players = room.players.map((p) => ({
        id: p.id, name: p.name, online: online.has(p.id), waiting: game?.round.waiting?.includes(p.id),
    }));
    const state = { code, phase, host, players, me: id };
    if (!game) {
        return state;
    }
    const { left, score, shield, history, round } = game;
    if (round.waiting?.includes(id)) {
        const lastCard = left === 1 && phase !== "result";
        return { ...state, phase: "waiting", left, score, shield, lastCard };
    }
    const guessing = id === round.guesser;
    Object.assign(state, {
        left, score, shield, round: round.id, guesser: round.guesser,
        count: round.count, number: history.length + (phase === "result" || phase === "end" ? 0 : 1),
    });
    if (["review", "judge", "result"].includes(phase)) {
        state.leader = roundLeader(room, online);
    }
    if (phase === "pick" && !guessing) {
        state.choices = currentCard(game);
    } else if (!guessing || phase === "result" || phase === "end") {
        state.word = round.word;
    }
    if (phase === "write") {
        state.written = round.clues.length;
        state.sent = round.clues.filter((c) => c.author === id).map((c) => c.word);
    }
    if (phase === "review" && !guessing) {
        state.revision = round.revision;
        state.clues = round.clues.map(({ id, word, crossed }) => ({ id, word, crossed }));
    }
    if (["guess", "judge"].includes(phase)) {
        state.hints = round.clues.filter((c) => !c.crossed).map((c) => c.word);
        state.guess = round.guess;
    }
    if (phase === "result") {
        state.result = history.at(-1);
        state.clues = round.clues.map(({ word, crossed }) => ({ word, crossed }));
    }
    if (phase === "end") {
        state.history = history;
    }
    return state;
}

/* --------------------------------------------------------------------------------------------------
Room and WebSocket lifecycle
---------------------------------------------------------------------------------------------------*/
export class Room extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    }

    fetch(request) {
        const create = new URL(request.url).pathname === "/new";
        // A pending host already holds the code before the first join saves the room.
        if (create && (this.ctx.storage.kv.get("room") || this.ctx.getWebSockets().length > 0)) {
            return new Response(null, { status: 409 });
        }
        const [client, socket] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(socket);
        socket.serializeAttachment({
            code: request.headers.get("X-Game-Code"),
            create,
            opened: Date.now(),
        });
        return new Response(null, { status: 101, webSocket: client });
    }

    connections() {
        const online = new Map();
        for (const socket of this.ctx.getWebSockets()) {
            const { id } = socket.deserializeAttachment();
            if (id && socket.readyState === WebSocket.OPEN) {
                online.set(id, socket);
            }
        }
        return online;
    }

    broadcast(room, resultHost) {
        const online = this.connections();
        for (const player of room.players) {
            const socket = online.get(player.id);
            if (socket) {
                const state = view(room, player.id, online);
                if (player.id === resultHost) {
                    state.trackResult = true;
                    state.startingPlayers = room.game.startingPlayers;
                }
                socket.send(JSON.stringify({ state }));
            }
        }
    }

    join(socket, pending, action, room) {
        if (Date.now() - pending.opened > 60000) {
            socket.close(4000, "Verbindungsaufbau abgelaufen.");
            return;
        }
        if (pending.create) {
            if (room) {
                socket.close(4000, "Code schon vergeben. Bitte erstelle das Spiel erneut.");
                return;
            }
            room = { code: pending.code, players: [], phase: "lobby" };
        }
        if (!room || room.expires <= Date.now()) {
            socket.close(4000, "Spiel nicht gefunden oder abgelaufen.");
            return;
        }
        let player;
        if (action.token) {
            player = room.players.find((p) => p.token === action.token);
            if (!player) {
                socket.close(4000, "Dein Platz ist nicht mehr verfügbar.");
                return;
            }
            const previous = this.connections().get(player.id);
            if (previous) {
                previous.serializeAttachment({});
                previous.close(4001, "Du spielst jetzt in einem anderen Tab.");
            }
        } else {
            const name = cleanText(action.name, 18);
            if (room.players.length >= maxPlayers) {
                socket.close(4000, "Das Spiel ist voll.");
                return;
            }
            if (!name || room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
                socket.close(4000, "Bitte wähle einen anderen Namen.");
                return;
            }
            player = { id: crypto.randomUUID(), name, token: crypto.randomUUID() };
            if (room.game?.left) {
                const round = room.game.round;
                round.waiting ??= [];
                round.waiting.push(player.id);
                // Insert just before the current guesser so everyone else gets a turn first.
                const index = room.players.findIndex((p) => p.id === round.guesser);
                room.players.splice(index < 0 ? room.players.length : index, 0, player);
            } else {
                room.players.push(player);
            }
            room.host ??= player.id;
        }
        socket.serializeAttachment({ id: player.id });
        socket.send(JSON.stringify({ token: player.token, code: room.code, name: player.name }));
        return room;
    }

    async webSocketMessage(socket, message) {
        if (typeof message !== "string" || message.length > 1024) {
            socket.close(4000, "Ungültige Eingabe.");
            return;
        }
        let action;
        try {
            action = JSON.parse(message);
        } catch (error) {
            console.warn("Invalid room message", error.message);
        }
        if (typeof action?.type !== "string") {
            socket.close(4000, "Ungültige Nachricht.");
            return;
        }
        const seat = socket.deserializeAttachment();
        const { id } = seat;
        const storage = this.ctx.storage;
        let room = storage.kv.get("room");
        let error;
        if (!id && seat.opened && action.type === "join") {
            room = this.join(socket, seat, action, room);
            if (!room) {
                return;
            }
        } else if (!room || !room.players.some((p) => p.id === id) || Date.now() >= room.expires) {
            socket.close(4000, "Dein Spiel ist abgelaufen.");
            return;
        } else if (action.type === "leave" || (action.type === "remove" && id === room.host)) {
            const target = action.type === "leave" ? id : action.target;
            const removed = this.connections().get(target);
            removePlayer(room, target);
            if (removed) {
                removed.serializeAttachment({});
                removed.close(4000, id === target ? "" : "Der Host hat dich aus dem Spiel entfernt.");
            }
            if (!room.players.length) {
                await storage.deleteAll();
                return;
            }
        } else if (room.game?.round.waiting?.includes(id)) {
            error = "Du spielst ab der nächsten Karte mit.";
        } else if (action.type === "claim" && !this.connections().has(room.host)) {
            room.host = id;
        } else if (action.type === "start" && this.connections().size !== room.players.length) {
            error = "Es sind noch nicht alle verbunden.";
        } else {
            error = play(room, id, action, this.connections());
        }
        if (error) {
            socket.send(JSON.stringify({ error, state: view(room, id, this.connections()) }));
            return;
        }
        // Assign the result once, even if the host reconnects or changes on the results screen.
        let resultHost;
        if (room.phase === "end" && room.game.resultAssigned === false && this.connections().has(room.host)) {
            resultHost = room.host;
            room.game.resultAssigned = true;
        }
        const isNew = !room.expires;
        room.expires = Date.now() + lifetime;
        storage.kv.put("room", room);
        this.broadcast(room, resultHost);
        if (isNew) {
            await storage.setAlarm(room.expires);
        }
    }

    webSocketClose(socket) {
        if (socket.readyState === WebSocket.CLOSING) {
            socket.close(1000);
        }
        const room = this.ctx.storage.kv.get("room");
        if (room && socket.deserializeAttachment().id) {
            this.broadcast(room);
        }
    }

    webSocketError(socket) {
        socket.close(1011, "Verbindung unterbrochen");
        const room = this.ctx.storage.kv.get("room");
        if (room) {
            this.broadcast(room);
        }
    }

    async alarm() {
        const room = this.ctx.storage.kv.get("room");
        if (room && room.expires > Date.now()) {
            await this.ctx.storage.setAlarm(room.expires);
            return;
        }
        for (const socket of this.ctx.getWebSockets()) {
            socket.close(4000, "Das Spiel ist abgelaufen.");
        }
        await this.ctx.storage.deleteAll();
    }
}
