/* --------------------------------------------------------------------------------------------------
Variables
---------------------------------------------------------------------------------------------------*/
const ENDPOINT = "wss://cluenique.tehes.workers.dev";
const SESSION_KEY = "multiplayer.seat";
const LAST_SEAT_KEY = "cluenique.multiplayer.last";
const SEAT_LIFETIME = 6 * 60 * 60 * 1000;
const OUTCOMES = { hit: "Richtig", miss: "Falsch", pass: "Gepasst", empty: "Alle gestrichen" };

let state;
let socket;
let session;
let reconnect;
let heartbeat;
let deadline;
let notification;
let tries = 0;

/* --------------------------------------------------------------------------------------------------
DOM references
---------------------------------------------------------------------------------------------------*/
const homeSection = document.querySelector("#home");
const enterForm = document.querySelector("#enter");
const nameInput = document.querySelector("#name");
const codeField = document.querySelector("#codeField");
const codeInput = document.querySelector("#code");
const submitRoomButton = document.querySelector("#submitRoom");
const modeButton = document.querySelector("#mode");
const resumeButton = document.querySelector("#resume");
const cardMode = document.querySelector("#cardMode");

const gameContainer = document.querySelector("#game");
const scoreDisplay = document.querySelector("#score");
const lobbySection = document.querySelector("#lobby");
const roomCode = document.querySelector("#digits");
const qrCanvas = document.querySelector("#qr");
const shareButton = document.querySelector("#share");
const seatList = document.querySelector("#seats");
const waitingMessage = document.querySelector("#waiting");
const startButton = document.querySelector("#start");

const turnSection = document.querySelector("#turn");
const turnLabel = document.querySelector("#label");
const turnTitle = document.querySelector("#title");
const turnInfo = document.querySelector("#info");
const numberButtons = document.querySelector("#numbers");
const choiceList = document.querySelector("#choices");
const hintList = document.querySelector("#hints");
const writeForm = document.querySelector("#write");
const clueInputs = writeForm.querySelectorAll("input");
const guessForm = document.querySelector("#guess");
const answerInput = guessForm.querySelector("input");
const releaseButton = document.querySelector("#release");
const judgeButtons = document.querySelector("#judge");
const nextButton = document.querySelector("#next");
const leaderInfo = document.querySelector("#leaderInfo");
const roundList = document.querySelector("#rounds");
const restartButton = document.querySelector("#restart");
const dots = document.querySelector(".dots");

const teamButton = document.querySelector("#team");
const credit = document.querySelector("#credit");
const teamDialog = document.querySelector("#teamDialog");
const memberList = document.querySelector("#members");
const claimButton = teamDialog.querySelector("[data-action=claim]");

const playerTemplate = document.querySelector("#player");
const choiceTemplate = document.querySelector("#choice");
const roundTemplate = document.querySelector("#round");
const message = document.querySelector("#message");

const turnControls = [
	numberButtons,
	hintList,
	releaseButton,
	judgeButtons,
	nextButton,
	leaderInfo,
	restartButton,
	roundList,
	dots,
];

/* --------------------------------------------------------------------------------------------------
Seat storage
---------------------------------------------------------------------------------------------------*/
function readSeat(key) {
	try {
		const storage = key === LAST_SEAT_KEY ? localStorage : sessionStorage;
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
		const data = JSON.stringify({ ...seat, expires: Date.now() + SEAT_LIFETIME });
		sessionStorage.setItem(SESSION_KEY, data);
		localStorage.setItem(LAST_SEAT_KEY, data);
	} catch (error) {
		console.warn("Could not save seat", error);
		showMessage("Nach dem Neuladen ist dein Platz eventuell nicht mehr verfügbar.");
	}
	history.replaceState(null, "", `?code=${seat.code}`);
}

/* --------------------------------------------------------------------------------------------------
WebSocket connection
---------------------------------------------------------------------------------------------------*/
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

function retry() {
	disconnect();
	if (!session) {
		showHome("Verbindung fehlgeschlagen. Bitte versuche es erneut.");
		return;
	}
	if (tries >= 5) {
		session = null;
		showHome("Verbindung unterbrochen. Dein Platz bleibt gespeichert.");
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
	submitRoomButton.disabled = modeButton.disabled = resumeButton.disabled = true;
	showMessage("Verbinde …", true);
	socket = new WebSocket(`${ENDPOINT}/${code}`);
	deadline = setTimeout(retry, 12000);
	socket.onopen = () => {
		socket.send(JSON.stringify({
			type: "join",
			name: nameInput.value.trim(),
			token: session?.token,
		}));
	};
	socket.onmessage = handleMessage;
	socket.onclose = (event) => {
		if (event.code === 4000 || event.code === 4001) {
			showHome(event.reason, event.code === 4001);
		} else {
			retry();
		}
	};
}

function handleMessage(event) {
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
		if (data.state.trackResult) {
			trackResult(data.state);
		}
		if (data.error) {
			showMessage(data.error);
		}
	}
}

function trackResult({ startingPlayers, score, history }) {
	globalThis.umami?.track("Cluenique", {
		players: startingPlayers,
		score,
		rounds: history.length,
		hits: history.filter((entry) => entry.outcome === "hit").length,
		misses: history.filter((entry) => entry.outcome === "miss").length,
		passes: history.filter((entry) => entry.outcome === "pass").length,
		empty: history.filter((entry) => entry.outcome === "empty").length,
		shieldsEarned: history.filter((entry) => entry.earned).length,
		shieldsUsed: history.filter((entry) => entry.saved).length,
	});
}

function send(type, fields = {}) {
	if (socket?.readyState !== WebSocket.OPEN) {
		retry();
		return;
	}
	socket.send(JSON.stringify({ type, ...fields, phase: state.phase, round: state.round }));
}

/* --------------------------------------------------------------------------------------------------
Invitations
---------------------------------------------------------------------------------------------------*/
function invitation() {
	return new URL(`./?code=${state.code}`, location.href).href;
}

// A failed QR download must not block joining or starting a room.
async function showInvitation() {
	const url = invitation();
	qrCanvas.hidden = true;
	try {
		const { drawCode } = await import("./qr.js");
		if (state?.phase === "lobby" && invitation() === url) {
			drawCode(qrCanvas, url);
			qrCanvas.hidden = false;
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

/* --------------------------------------------------------------------------------------------------
Home and messages
---------------------------------------------------------------------------------------------------*/
function showMessage(text, sticky = false) {
	clearTimeout(notification);
	message.textContent = text;
	message.hidden = !text;
	if (!sticky) {
		notification = setTimeout(() => {
			message.hidden = true;
		}, 4000);
	}
}

function setMode(join) {
	cardMode.hidden = join;
	codeField.hidden = !join;
	codeInput.required = join;
	codeInput.disabled = !join;
	submitRoomButton.textContent = join ? "Beitreten" : "Spiel erstellen";
	modeButton.textContent = join ? "Zurück" : "Spiel beitreten";
}

function showHome(reason, replaced = false) {
	disconnect();
	if (session) {
		try {
			sessionStorage.removeItem(SESSION_KEY);
			if (!replaced && readSeat(LAST_SEAT_KEY)?.token === session.token) {
				localStorage.removeItem(LAST_SEAT_KEY);
			}
		} catch (error) {
			console.warn("Could not forget seat", error);
		}
		history.replaceState(null, "", location.pathname);
		setMode(false);
		codeInput.value = "";
	}
	session = null;
	state = null;
	teamDialog.close();
	homeSection.hidden = credit.hidden = false;
	teamButton.hidden = gameContainer.hidden = true;
	submitRoomButton.disabled = modeButton.disabled = resumeButton.disabled = false;
	const last = readSeat(LAST_SEAT_KEY);
	resumeButton.hidden = !last || replaced;
	if (last) {
		resumeButton.textContent = `Zurück ins Spiel · ${last.code}`;
	}
	showMessage(reason);
}

/* --------------------------------------------------------------------------------------------------
Game view
---------------------------------------------------------------------------------------------------*/
function render(next) {
	const changed = next.round !== state?.round || next.phase !== state?.phase;
	state = next;
	if (changed) {
		renderChoices();
	}

	homeSection.hidden = credit.hidden = true;
	gameContainer.hidden = teamButton.hidden = false;

	const lobby = state.phase === "lobby";
	lobbySection.hidden = !lobby;
	turnSection.hidden = scoreDisplay.hidden = lobby;

	const offline = state.players.filter((p) => !p.online);
	const status = offline.length ? ` · ${offline.length} offline` : "";
	teamButton.textContent = `Team (${state.players.length}) · ${state.code}${status}  ›`;
	renderTeam(memberList);
	claimButton.hidden = state.phase === "waiting" || !offline.some((p) => p.id === state.host);

	if (lobby) {
		renderLobby(changed, offline.length);
	} else {
		renderTurn(changed);
	}
	if (changed) {
		globalThis.scrollTo(0, 0);
	}
}

function renderTeam(list) {
	list.replaceChildren();
	for (const player of state.players) {
		const item = playerTemplate.content.cloneNode(true);
		const me = player.id === state.me;
		item.querySelector(".avatar").textContent = [...player.name][0];
		item.querySelector("b").textContent = player.name + (me ? " (du)" : "");
		item.querySelector("small").textContent = [
			player.id === state.host ? "Host" : "",
			player.waiting ? "Wartet" : "",
			!player.online ? "Offline" : "",
		].filter(Boolean).join(" · ");
		if (list === memberList && state.host === state.me && !me) {
			const remove = item.querySelector("button");
			remove.hidden = false;
			remove.dataset.remove = player.id;
		}
		list.append(item);
	}
}

function renderLobby(changed, offlineCount) {
	if (changed) {
		roomCode.textContent = `${state.code.slice(0, 3)} ${state.code.slice(3)}`;
		showInvitation();
	}
	renderTeam(seatList);
	startButton.hidden = state.host !== state.me;
	startButton.disabled = state.players.length < 3 || offlineCount > 0;
	if (startButton.hidden) {
		waitingMessage.textContent = "Warte, bis der Host startet …";
	} else if (offlineCount) {
		waitingMessage.textContent = "Noch nicht alle verbunden";
	} else {
		waitingMessage.textContent = state.players.length < 3
			? "Ihr braucht mindestens drei Personen."
			: "";
	}
}

function renderChoices() {
	choiceList.replaceChildren();
	choiceList.hidden = !state.choices;
	state.choices?.forEach((word, index) => {
		const item = choiceTemplate.content.cloneNode(true);
		item.querySelector(".avatar").textContent = index + 1;
		item.querySelector("b").textContent = word;
		choiceList.append(item);
	});
}

/* --------------------------------------------------------------------------------------------------
Rounds and results
---------------------------------------------------------------------------------------------------*/
function setHeading(label, title, info = "") {
	turnLabel.textContent = label;
	turnTitle.textContent = title;
	turnInfo.textContent = info;
}

function showWaiting(label, title, info = "") {
	setHeading(label, title, info);
	dots.hidden = false;
}

function renderHints(items, editable = false) {
	hintList.hidden = false;
	hintList.replaceChildren();
	for (const item of items) {
		const el = document.createElement(editable ? "button" : "span");
		if (editable) {
			el.dataset.clue = item.id;
		}
		el.classList.toggle("crossed", item.crossed === true);
		el.textContent = item.word ?? item;
		hintList.append(el);
	}
}

function renderTurn(changed) {
	const guessing = state.me === state.guesser;
	const leading = state.me === state.leader;
	const name = state.players.find((p) => p.id === state.guesser)?.name;
	const cards = `${state.left} ${state.left === 1 ? "Karte" : "Karten"}`;
	const points = `${state.score} ${state.score === 1 ? "Punkt" : "Punkte"}`;
	const bonus = state.shield ? " · Schutz aktiv" : "";
	scoreDisplay.textContent = `${cards} · ${points}${bonus}`;

	for (const el of turnControls) {
		el.hidden = true;
	}
	writeForm.hidden = state.phase !== "write" || guessing || state.sent.length > 0;
	guessForm.hidden = state.phase !== "guess" || !guessing;
	if (changed) {
		writeForm.reset();
		guessForm.reset();
	}

	switch (state.phase) {
		case "waiting":
			if (state.lastCard) {
				showWaiting("Letzte Karte", "Du bist bei der nächsten Partie dabei.");
			} else {
				showWaiting("Du bist im Team", "Du spielst ab der nächsten Karte mit.");
			}
			break;
		case "pick":
			if (guessing) {
				setHeading(
					`Runde ${state.number} · Du rätst`,
					"Wähle eine Zahl",
					"Damit bestimmst du euer geheimes Wort.",
				);
				numberButtons.hidden = false;
			} else {
				setHeading(`Runde ${state.number}`, `${name} wählt eine Zahl`);
			}
			break;
		case "write": {
			const total = (state.players.filter((p) => !p.waiting).length - 1) * state.count;
			const progress = `${state.written} von ${total} Hinweisen abgegeben`;
			if (guessing) {
				showWaiting("Du rätst", "Dein Team schreibt", progress);
			} else if (state.sent.length) {
				showWaiting(`Deine Hinweise für ${name}`, state.word, progress);
				renderHints(state.sent);
			} else {
				const instructions = state.count === 2
					? "Schreibe zwei einzelne Wörter."
					: "Schreibe einen Hinweis aus einem Wort.";
				setHeading(`${name} rät`, state.word, instructions);
				clueInputs[1].parentElement.hidden = state.count !== 2;
				clueInputs[1].required = state.count === 2;
			}
			break;
		}
		case "review":
			if (guessing) {
				showWaiting("Du rätst", "Dein Team vergleicht", "Gleich siehst du die Hinweise.");
			} else {
				setHeading(
					"Hinweise prüfen",
					state.word,
					"Gleiche Wörter streicht Cluenique automatisch. " +
						"Tippt zum Streichen oder Zurückholen auf einen Hinweis. " +
						"Einigt euch vor der Freigabe.",
				);
				renderHints(state.clues, true);
				releaseButton.hidden = !leading;
				releaseButton.textContent = state.clues.every((clue) => clue.crossed)
					? "Ohne Hinweise weiter"
					: "Freigeben";
			}
			break;
		case "guess":
			if (guessing) {
				setHeading("Du rätst", "Welcher Begriff ist gesucht?");
			} else {
				showWaiting("Gesuchtes Wort", state.word, `${name} überlegt …`);
			}
			renderHints(state.hints);
			break;
		case "judge":
			if (guessing) {
				showWaiting("Deine Lösung", state.guess);
			} else {
				setHeading(
					`${name} tippt auf`,
					state.guess,
					`Gesucht war „${state.word}“. Zählt das für euch?`,
				);
				judgeButtons.hidden = !leading;
			}
			break;
		case "result":
			renderResult();
			break;
		case "end":
			renderSummary();
			break;
	}

	if (state.leader && !leading) {
		const leader = state.players.find((p) => p.id === state.leader);
		leaderInfo.hidden = false;
		if (!leader.online) {
			leaderInfo.textContent = leader.id === state.host
				? `${leader.name} ist offline. Unter „Team“ könnt ihr die Hostrolle übernehmen.`
				: "Warte, bis wieder jemand aus deinem Team online ist.";
		} else if (state.phase === "review") {
			leaderInfo.textContent = `${leader.name} gibt die Hinweise frei.`;
		} else if (state.phase === "judge") {
			leaderInfo.textContent = `${leader.name} bestätigt, ob die Lösung zählt.`;
		} else {
			leaderInfo.textContent = state.left
				? `${leader.name} startet die nächste Runde.`
				: `${leader.name} zeigt das Ergebnis.`;
		}
	}
}

function renderResult() {
	const result = state.result;
	let note = result.outcome === "hit" ? "+1 Punkt" : "Kein Punkt";
	if (result.earned) {
		note = "Schutz erspielt!";
	} else if (result.saved) {
		note = "Schutz eingesetzt!";
	} else if (result.lostCard) {
		note = "Eine weitere Karte geht verloren.";
	} else if (result.lostPoint) {
		note = "Ein Punkt geht verloren.";
	}

	const tip = result.guess ? `Tipp: ${result.guess} · ` : "";
	setHeading(OUTCOMES[result.outcome], result.word, tip + note);
	renderHints(state.clues);
	nextButton.hidden = state.me !== state.leader;
	nextButton.textContent = state.left ? "Nächste Runde" : "Zum Ergebnis";
}

function renderSummary() {
	const host = state.me === state.host;
	setHeading(
		"Euer Ergebnis",
		`${state.score} von 13 Punkten`,
		host ? "Lust auf eine weitere Partie?" : "Der Host kann eine neue Partie starten.",
	);
	roundList.hidden = false;
	roundList.replaceChildren();
	for (const entry of state.history) {
		const item = roundTemplate.content.cloneNode(true);
		item.querySelector("li").classList.toggle("good", entry.outcome === "hit");
		item.querySelector("b").textContent = entry.word;
		item.querySelector("span").textContent = OUTCOMES[entry.outcome];
		roundList.append(item);
	}
	restartButton.hidden = !host;
}

/* --------------------------------------------------------------------------------------------------
Event handling
---------------------------------------------------------------------------------------------------*/
function handleAction(event) {
	const button = event.target.closest("button");
	if (!button || !state) {
		return;
	}
	const { action, remove, clue } = button.dataset;
	if (remove || action === "leave") {
		const name = state.players.find((p) => p.id === remove)?.name;
		const warning = state.players.length <= 3 && !["lobby", "end"].includes(state.phase)
			? " Mit weniger als drei Personen endet die Partie."
			: "";
		if (confirm((remove ? `${name} entfernen?` : "Spiel verlassen?") + warning)) {
			send(remove ? "remove" : "leave", { target: remove });
			teamDialog.close();
		}
	} else if (action) {
		send(action, { revision: state.revision });
	} else if (clue) {
		send("mark", { clue, crossed: !button.classList.contains("crossed") });
	} else if (button.parentElement === numberButtons) {
		send("pick", { number: Number(button.textContent) });
	}
}

/* --------------------------------------------------------------------------------------------------
Initialization
---------------------------------------------------------------------------------------------------*/
export function init() {
	teamButton.addEventListener("click", () => teamDialog.showModal());
	modeButton.addEventListener("click", () => {
		setMode(codeField.hidden);
		if (codeField.hidden) {
			history.replaceState(null, "", location.pathname);
		} else {
			codeInput.focus();
		}
	});
	codeInput.addEventListener("input", () => {
		codeInput.value = codeInput.value.replace(/\s/g, "");
	});
	shareButton.addEventListener("click", share);
	resumeButton.addEventListener("click", () => {
		session = readSeat(LAST_SEAT_KEY);
		if (session) {
			tries = 0;
			connect(session.code);
		} else {
			showHome("Das Spiel ist abgelaufen.");
		}
	});

	enterForm.addEventListener("submit", (event) => {
		event.preventDefault();
		if (!nameInput.value.trim()) {
			nameInput.focus();
			return;
		}
		connect(codeField.hidden ? "new" : codeInput.value);
	});
	writeForm.addEventListener("submit", (event) => {
		event.preventDefault();
		const words = [...clueInputs].slice(0, state.count).map((input) => input.value.trim());
		send("write", { words });
	});
	guessForm.addEventListener("submit", (event) => {
		event.preventDefault();
		send("guess", { guess: answerInput.value.trim() });
	});

	document.addEventListener("click", handleAction);
	globalThis.addEventListener("pagehide", disconnect);
	globalThis.addEventListener("pageshow", (event) => {
		if (event.persisted && session) {
			connect(session.code);
		}
	});
	globalThis.addEventListener("online", () => {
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
}

export function suspend() {
	// Browser navigation must preserve the seat for a return to the room.
	session = null;
	showHome("");
	homeSection.hidden = true;
}

export function show() {
	const code = new URL(location.href).searchParams.get("code");
	const saved = readSeat(SESSION_KEY);
	codeInput.value = "";
	setMode(false);
	showHome("");
	if (/^\d{6}$/.test(code)) {
		codeInput.value = code;
		setMode(true);
		if (saved?.code === code) {
			session = saved;
			connect(code);
		}
	}
}
