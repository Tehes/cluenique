/* --------------------------------------------------------------------------------------------------
Imports
---------------------------------------------------------------------------------------------------*/
import { initServiceWorker } from "./service-worker-manager.js";

/* --------------------------------------------------------------------------------------------------
Variables
---------------------------------------------------------------------------------------------------*/
const USE_SERVICE_WORKER = false;
const AUTO_RELOAD_ON_SW_UPDATE = true;

const modes = {};
let navigation = 0;

/* --------------------------------------------------------------------------------------------------
DOM references
---------------------------------------------------------------------------------------------------*/
const viewport = document.querySelector("meta[name=viewport]");
const defaultViewport = viewport.content;
const logo = document.querySelector("#logo");
const helpButton = document.querySelector("#help");
const helpDialog = document.querySelector("#helpDialog");
const helpTitle = helpDialog.querySelector("h2");
const helpContent = helpDialog.querySelector(".help-content");
const multiplayerHelp = document.querySelector("#multiplayerHelp");
const cardsHelp = document.querySelector("#cardsHelp");
const loadingMessage = document.querySelector("#loading");
const article = document.querySelector("article");
const cardLink = document.querySelector("#cardMode a");
const cardList = document.querySelector("#cards");
const newCardButton = document.querySelector("#newCard");

/* --------------------------------------------------------------------------------------------------
Navigation
---------------------------------------------------------------------------------------------------*/
async function showMode() {
	const request = ++navigation;
	const cardMode = new URL(location.href).searchParams.get("mode") === "cards";
	const name = cardMode ? "cards" : "multiplayer";
	helpDialog.close();
	if (!article.hidden) {
		modes.multiplayer?.suspend();
	}

	if (!modes[name]) {
		document.body.classList.remove("cards");
		loadingMessage.hidden = article.hidden = false;
		cardList.hidden = newCardButton.hidden = helpButton.hidden = true;
		let mode;
		try {
			mode = cardMode ? await import("./cards.js") : await import("./multiplayer.js");
		} catch (error) {
			console.error("Could not load game mode", error);
			return;
		}
		// Back or forward may have selected another view while the module loaded.
		if (request !== navigation) {
			return;
		}
		mode.init();
		modes[name] = mode;
	}

	document.body.classList.toggle("cards", cardMode);
	document.title = cardMode ? "Cluenique – Kartenmodus" : "Cluenique";
	viewport.content = cardMode
		? "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"
		: defaultViewport;
	if (cardMode) {
		logo.href = "./";
		logo.title = "Zurück zur Startseite";
	} else {
		logo.removeAttribute("href");
		logo.removeAttribute("title");
	}
	helpTitle.textContent = cardMode ? "Spielen mit Karten" : "So spielt ihr";
	multiplayerHelp.hidden = article.hidden = cardMode;
	cardsHelp.hidden = cardList.hidden = newCardButton.hidden = !cardMode;
	helpButton.hidden = false;
	loadingMessage.hidden = true;
	modes[name].show();
}

function navigate(event) {
	if (!event.currentTarget.href || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return;
	}
	event.preventDefault();
	history.pushState(null, "", event.currentTarget.href);
	globalThis.scrollTo(0, 0);
	showMode();
}

/* --------------------------------------------------------------------------------------------------
Initialization
---------------------------------------------------------------------------------------------------*/
function init() {
	initServiceWorker({
		useServiceWorker: USE_SERVICE_WORKER,
		autoReloadOnSwUpdate: AUTO_RELOAD_ON_SW_UPDATE,
	});

	cardLink.addEventListener("click", navigate);
	logo.addEventListener("click", navigate);
	globalThis.addEventListener("popstate", showMode);
	helpButton.addEventListener("click", () => {
		helpDialog.showModal();
		helpContent.scrollTop = 0;
	});
	helpDialog.addEventListener("click", (event) => {
		if (event.target !== helpDialog) {
			return;
		}
		const { left, right, top, bottom } = helpDialog.getBoundingClientRect();
		const { clientX, clientY } = event;
		if (clientX < left || clientX > right || clientY < top || clientY > bottom) {
			helpDialog.close();
		}
	});
	showMode();
}

/* --------------------------------------------------------------------------------------------------
Start
---------------------------------------------------------------------------------------------------*/
init();
