const endpoint = "wss://cluenique.tehes.workers.dev";
const sessionKey = "multiplayer.seat";
const lastKey = "just-one.multiplayer.last";
const outcomes = { hit: "Richtig", miss: "Falsch", pass: "Gepasst", empty: "Alle gestrichen" };
const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map((el) => [el.id, el]));
const clueInputs = ui.write.querySelectorAll("input");
const answer = ui.guess.querySelector("input");
const dots = document.querySelector(".dots");
const claim = document.querySelector('[data-action="claim"]');

let state;
let socket;
let session;
let reconnect;
let heartbeat;
let deadline;
let notification;
let tries = 0;

function showMessage(text, sticky = false) {
    clearTimeout(notification);
    ui.message.textContent = text;
    ui.message.hidden = !text;
    if (!sticky) {
        notification = setTimeout(() => {
            ui.message.hidden = true;
        }, 4000);
    }
}

function setMode(join) {
    ui.codeField.hidden = !join;
    ui.code.required = join;
    ui.code.disabled = !join;
    ui.submitRoom.textContent = join ? "Beitreten" : "Spiel erstellen";
    ui.mode.textContent = join ? "Zurück" : "Spiel beitreten";
}

function readSeat(key) {
    try {
        const storage = key === lastKey ? localStorage : sessionStorage;
        const seat = JSON.parse(storage.getItem(key));
        if (seat?.expires > Date.now() && /^\d{6}$/.test(seat.code) && seat.token) {
            return seat;
        }
    } catch (error) {
        console.warn("Could not read seat", error);
    }
}

function saveSeat(seat) {
    session = seat;
    try {
        const data = JSON.stringify({ ...seat, expires: Date.now() + 21600000 });
        sessionStorage.setItem(sessionKey, data);
        localStorage.setItem(lastKey, data);
    } catch (error) {
        console.warn("Could not save seat", error);
        showMessage("Nach dem Neuladen ist dein Platz eventuell nicht mehr verfügbar.");
    }
    history.replaceState(null, "", `?code=${seat.code}`);
}

function disconnect() {
    clearTimeout(reconnect);
    clearTimeout(deadline);
    clearInterval(heartbeat);
    if (socket) {
        socket.onclose = socket.onmessage = socket.onopen = null;
        socket.close();
        socket = null;
    }
}

function home(reason, replaced = false) {
    disconnect();
    if (session) {
        try {
            sessionStorage.removeItem(sessionKey);
            if (!replaced && readSeat(lastKey)?.token === session.token) {
                localStorage.removeItem(lastKey);
            }
        } catch (error) {
            console.warn("Could not forget seat", error);
        }
        history.replaceState(null, "", location.pathname);
        setMode(false);
        ui.code.value = "";
    }
    session = null;
    state = null;
    ui.teamDialog.close();
    ui.home.hidden = ui.credit.hidden = false;
    ui.team.hidden = ui.game.hidden = true;
    ui.submitRoom.disabled = ui.mode.disabled = ui.resume.disabled = false;
    const last = readSeat(lastKey);
    ui.resume.hidden = !last || replaced;
    if (last) {
        ui.resume.textContent = `Zurück ins Spiel · ${last.code}`;
    }
    showMessage(reason);
}

function retry() {
    disconnect();
    if (!session) {
        home("Verbindung fehlgeschlagen. Bitte versuche es erneut.");
        return;
    }
    if (tries >= 5) {
        session = null;
        home("Verbindung unterbrochen. Dein Platz bleibt gespeichert.");
        return;
    }
    showMessage("Verbindung unterbrochen. Verbinde erneut …", true);
    reconnect = setTimeout(() => connect(session.code), Math.min(1000 * 2 ** tries++, 10000));
}

function ping() {
    if (socket?.readyState === WebSocket.OPEN) {
        socket.send("ping");
        clearTimeout(deadline);
        deadline = setTimeout(retry, 9000);
    }
}

function connect(code) {
    disconnect();
    if (!session) {
        tries = 0;
    }
    ui.submitRoom.disabled = ui.mode.disabled = ui.resume.disabled = true;
    showMessage("Verbinde …", true);
    socket = new WebSocket(`${endpoint}/${code}`);
    deadline = setTimeout(retry, 12000);
    socket.onopen = () => {
        socket.send(JSON.stringify({ type: "join", name: ui.name.value.trim(), token: session?.token }));
    };
    socket.onmessage = (event) => {
        clearTimeout(deadline);
        if (event.data === "pong") {
            return;
        }
        const data = JSON.parse(event.data);
        if (data.token) {
            tries = 0;
            showMessage("");
            saveSeat(data);
            heartbeat = setInterval(ping, 25000);
        } else if (data.state) {
            render(data.state);
            if (data.error) {
                showMessage(data.error);
            }
        }
    };
    socket.onclose = (event) => {
        if (event.code === 4000 || event.code === 4001) {
            home(event.reason, event.code === 4001);
        } else {
            retry();
        }
    };
}

function send(type, fields = {}) {
    if (socket?.readyState !== WebSocket.OPEN) {
        retry();
        return;
    }
    socket.send(JSON.stringify({ type, ...fields, phase: state.phase, round: state.round }));
}

function invitation() {
    return new URL(`./?code=${state.code}`, location.href).href;
}

// A failed QR download must not block joining or starting a room.
async function showInvitation() {
    const url = invitation();
    ui.qr.hidden = true;
    try {
        const { drawCode } = await import("./qr.js");
        if (state?.phase === "lobby" && invitation() === url) {
            drawCode(ui.qr, url);
            ui.qr.hidden = false;
        }
    } catch (error) {
        console.warn("Could not display invitation QR code", error);
    }
}

async function share() {
    const url = invitation();
    try {
        if (navigator.share) {
            await navigator.share({ title: document.title, url });
        } else {
            await navigator.clipboard.writeText(url);
            showMessage("Einladungslink kopiert");
        }
    } catch (error) {
        if (error.name !== "AbortError") {
            console.warn("Could not share link", error);
            prompt("Kopiere den Einladungslink", url);
        }
    }
}

function renderTeam(list) {
    list.replaceChildren();
    for (const player of state.players) {
        const item = ui.player.content.cloneNode(true);
        const me = player.id === state.me;
        item.querySelector(".avatar").textContent = [...player.name][0];
        item.querySelector("b").textContent = player.name + (me ? " (du)" : "");
        item.querySelector("small").textContent = [
            player.id === state.host ? "Host" : "",
            !player.online ? "Offline" : "",
        ].filter(Boolean).join(" · ");
        if (list === ui.members && state.host === state.me && !me) {
            const remove = item.querySelector("button");
            remove.hidden = false;
            remove.dataset.remove = player.id;
        }
        list.append(item);
    }
}

function render(next) {
    const changed = next.round !== state?.round || next.phase !== state?.phase;
    state = next;
    // Older invitations may still load the cached page without the preview.
    if (changed && ui.choices) {
        ui.choices.replaceChildren();
        ui.choices.hidden = !state.choices;
        state.choices?.forEach((word, index) => {
            const item = ui.choice.content.cloneNode(true);
            item.querySelector(".avatar").textContent = index + 1;
            item.querySelector("b").textContent = word;
            ui.choices.append(item);
        });
    }
    ui.home.hidden = ui.credit.hidden = true;
    ui.game.hidden = ui.team.hidden = false;
    const lobby = state.phase === "lobby";
    ui.lobby.hidden = !lobby;
    ui.turn.hidden = ui.score.hidden = lobby;
    const offline = state.players.filter((p) => !p.online);
    ui.team.textContent = `Team (${state.players.length}) · ${offline.length ? offline.length + " offline" : state.code}  ›`;
    renderTeam(ui.members);
    claim.hidden = !offline.some((p) => p.id === state.host);
    if (lobby) {
        if (changed) {
            ui.digits.textContent = state.code.slice(0, 3) + " " + state.code.slice(3);
            showInvitation();
        }
        renderTeam(ui.seats);
        ui.start.hidden = state.host !== state.me;
        ui.start.disabled = state.players.length < 3 || offline.length > 0;
        ui.waiting.textContent = ui.start.hidden ? "Warte, bis der Host startet …" :
            offline.length ? "Noch nicht alle verbunden" :
            state.players.length < 3 ? "Ihr braucht mindestens drei Personen." : "";
    } else {
        renderTurn(changed);
    }
    if (changed) {
        window.scrollTo(0, 0);
    }
}

function renderHints(items, editable = false) {
    ui.hints.hidden = false;
    ui.hints.replaceChildren();
    for (const item of items) {
        const el = document.createElement(editable ? "button" : "span");
        if (editable) {
            el.dataset.clue = item.id;
        }
        el.classList.toggle("crossed", item.crossed === true);
        el.textContent = item.word ?? item;
        ui.hints.append(el);
    }
}

function renderTurn(changed) {
    const guessing = state.me === state.guesser;
    const name = state.players.find((p) => p.id === state.guesser)?.name;
    const heading = (label, title, info = "") => {
        ui.label.textContent = label;
        ui.title.textContent = title;
        ui.info.textContent = info;
    };
    const waiting = (label, title, info = "") => {
        heading(label, title, info);
        dots.hidden = false;
    };
    const bonus = state.shield ? " · Schutz aktiv" : "";
    ui.score.textContent = `${state.left} ${state.left === 1 ? "Karte" : "Karten"} · ${state.score} ${state.score === 1 ? "Punkt" : "Punkte"}${bonus}`;
    for (const el of [ui.numbers, ui.hints, ui.release, ui.judge, ui.next, ui.restart, ui.rounds, dots]) {
        el.hidden = true;
    }
    ui.write.hidden = state.phase !== "write" || guessing || state.sent.length > 0;
    ui.guess.hidden = state.phase !== "guess" || !guessing;
    if (changed) {
        ui.write.reset();
        ui.guess.reset();
    }
    switch (state.phase) {
        case "pick":
            if (guessing) {
                heading(`Runde ${state.number} · Du rätst`, "Wähle eine Zahl", "Damit bestimmst du euer geheimes Wort.");
                ui.numbers.hidden = false;
            } else {
                heading(`Runde ${state.number}`, `${name} wählt eine Zahl`);
            }
            break;
        case "write": {
            const total = (state.players.length - 1) * state.count;
            const progress = `${state.written} von ${total} Hinweisen abgegeben`;
            if (guessing) {
                waiting("Du rätst", "Dein Team schreibt", progress);
            } else if (state.sent.length) {
                waiting("Deine Hinweise für " + name, state.word, progress);
                renderHints(state.sent);
            } else {
                heading(`${name} rät`, state.word, state.count === 2 ? "Schreibe zwei einzelne Wörter." : "Schreibe einen Hinweis aus einem Wort.");
                clueInputs[1].parentElement.hidden = state.count !== 2;
                clueInputs[1].required = state.count === 2;
            }
            break;
        }
        case "review":
            if (guessing) {
                waiting("Du rätst", "Dein Team vergleicht", "Gleich siehst du die Hinweise.");
            } else {
                heading("Hinweise prüfen", state.word, "Streicht doppelte und ungültige Hinweise durch Antippen. Einigt euch vor der Freigabe.");
                renderHints(state.clues, true);
                ui.release.hidden = false;
                ui.release.textContent = state.clues.every((c) => c.crossed) ? "Ohne Hinweise weiter" : "Freigeben";
            }
            break;
        case "guess":
            if (guessing) {
                heading("Du rätst", "Welcher Begriff ist gesucht?");
            } else {
                waiting("Gesuchtes Wort", state.word, `${name} überlegt …`);
            }
            renderHints(state.hints);
            break;
        case "judge":
            if (guessing) {
                waiting("Deine Lösung", state.guess, "Dein Team entscheidet …");
            } else {
                heading(`${name} tippt auf`, state.guess, `Gesucht war „${state.word}“. Zählt das für euch?`);
                ui.judge.hidden = false;
            }
            break;
        case "result": {
            const result = state.result;
            const note = result.earned ? "Schutz erspielt!" : result.saved ? "Schutz eingesetzt!" :
                result.lostCard ? "Eine weitere Karte geht verloren." : result.lostPoint ? "Ein Punkt geht verloren." :
                result.outcome === "hit" ? "+1 Punkt" : "Kein Punkt";
            heading(outcomes[result.outcome], result.word, (result.guess ? `Tipp: ${result.guess} · ` : "") + note);
            renderHints(state.clues);
            ui.next.hidden = false;
            ui.next.textContent = state.left ? "Nächste Runde" : "Zum Ergebnis";
            break;
        }
        case "end":
            heading("Euer Ergebnis", `${state.score} von 13 Punkten`, state.me === state.host ? "Lust auf eine weitere Partie?" : "Der Host kann eine neue Partie starten.");
            ui.rounds.hidden = false;
            ui.rounds.replaceChildren();
            for (const entry of state.history) {
                const li = document.createElement("li");
                const word = document.createElement("b");
                word.textContent = entry.word;
                li.classList.toggle("good", entry.outcome === "hit");
                li.append(word, outcomes[entry.outcome]);
                ui.rounds.append(li);
            }
            ui.restart.hidden = state.host !== state.me;
            break;
    }
}

function handleAction(event) {
    const button = event.target.closest("button");
    if (!button || !state) {
        return;
    }
    const { action, remove, clue } = button.dataset;
    if (remove || action === "leave") {
        const name = state.players.find((p) => p.id === remove)?.name;
        const warning = state.players.length <= 3 && !["lobby", "end"].includes(state.phase)
            ? " Mit weniger als drei Personen endet die Partie." : "";
        if (confirm((remove ? `${name} entfernen?` : "Spiel verlassen?") + warning)) {
            send(remove ? "remove" : "leave", { target: remove });
            ui.teamDialog.close();
        }
    } else if (action) {
        send(action, { revision: state.revision });
    } else if (clue) {
        send("mark", { clue, crossed: !button.classList.contains("crossed") });
    } else if (button.parentElement === ui.numbers) {
        send("pick", { number: Number(button.textContent) });
    }
}

function init() {
    ui.help.onclick = () => ui.helpDialog.showModal();
    ui.team.onclick = () => ui.teamDialog.showModal();
    ui.mode.onclick = () => {
        setMode(ui.codeField.hidden);
        if (ui.codeField.hidden) {
            history.replaceState(null, "", location.pathname);
        } else {
            ui.code.focus();
        }
    };
    ui.code.oninput = () => {
        ui.code.value = ui.code.value.replace(/\s/g, "");
    };
    ui.share.onclick = share;
    ui.resume.onclick = () => {
        session = readSeat(lastKey);
        if (session) {
            tries = 0;
            connect(session.code);
        } else {
            home("Das Spiel ist abgelaufen.");
        }
    };
    ui.enter.onsubmit = (event) => {
        event.preventDefault();
        if (!ui.name.value.trim()) {
            ui.name.focus();
            return;
        }
        connect(ui.codeField.hidden ? "new" : ui.code.value);
    };
    ui.write.onsubmit = (event) => {
        event.preventDefault();
        send("write", { words: [...clueInputs].slice(0, state.count).map((el) => el.value.trim()) });
    };
    ui.guess.onsubmit = (event) => {
        event.preventDefault();
        send("guess", { guess: answer.value.trim() });
    };
    document.addEventListener("click", handleAction);
    window.addEventListener("pagehide", disconnect);
    window.addEventListener("pageshow", (event) => {
        if (event.persisted && session) {
            connect(session.code);
        }
    });
    window.addEventListener("online", () => {
        if (session) {
            connect(session.code);
        }
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden && session) {
            if (socket?.readyState === WebSocket.OPEN) {
                ping();
            } else {
                connect(session.code);
            }
        }
    });

    const code = new URL(location.href).searchParams.get("code");
    const saved = readSeat(sessionKey);
    ui.loading?.remove();
    ui.help.hidden = false;
    home("");
    if (/^\d{6}$/.test(code)) {
        ui.code.value = code;
        setMode(true);
        if (saved?.code === code) {
            session = saved;
            connect(code);
        }
    }
}

init();
