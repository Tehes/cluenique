/* --------------------------------------------------------------------------------------------------
Imports
---------------------------------------------------------------------------------------------------*/

import { justOneWords } from "../../js/words.js";
import { initServiceWorker } from "../../js/service-worker-manager.js";

/* --------------------------------------------------------------------------------------------------
Variables
---------------------------------------------------------------------------------------------------*/
const USE_SERVICE_WORKER = false;
const AUTO_RELOAD_ON_SW_UPDATE = true;

const newCardButton = document.querySelector("#newCard");
const helpButton = document.querySelector("#help");
const helpDialog = document.querySelector("#helpDialog");
const helpContent = helpDialog.querySelector(".help-content");
const rollSteps = 12;
let fillerPool = [];

/* --------------------------------------------------------------------------------------------------
functions
---------------------------------------------------------------------------------------------------*/
function shuffleArray(items) {
	let i = items.length;
	while (i) {
		const j = Math.floor(Math.random() * i);
		const t = items[--i];
		items[i] = items[j];
		items[j] = t;
	}
	return items;
}

function loadWords() {
	const listElements = document.querySelectorAll("div span:nth-of-type(2)");
	const finalWords = justOneWords.slice(0, listElements.length);
	fillerPool = justOneWords.slice(listElements.length);

	shuffleArray(fillerPool);

	for (let i = 0; i < listElements.length; i += 1) {
		startRoll(listElements[i], finalWords[i] || "");
	}

	justOneWords.push(...justOneWords.splice(0, listElements.length));
}

function startRoll(target, finalWord) {
	target.dataset.rollsLeft = String(rollSteps);
	target.dataset.finalWord = finalWord;
	target.removeEventListener("animationend", slideUp, false);
	setNextWord(target);
	target.addEventListener("animationend", slideUp, false);
	restartAnimation(target);
}

function slideUp(ev) {
	const target = ev.target;
	const previous = target.previousElementSibling;

	previous.textContent = target.textContent;

	let rollsLeft = Number(target.dataset.rollsLeft);
	rollsLeft -= 1;

	if (rollsLeft > 0) {
		target.dataset.rollsLeft = String(rollsLeft);
		setNextWord(target);
		restartAnimation(target);
		return;
	}

	target.dataset.rollsLeft = "0";
	target.classList.remove("animate");
	previous.classList.remove("animate");
	target.removeEventListener("animationend", slideUp, false);
}

function setNextWord(target) {
	const rollsLeft = Number(target.dataset.rollsLeft);
	const finalWord = target.dataset.finalWord || "";

	if (rollsLeft > 1) {
		target.textContent = fillerPool.shift() || "";
		return;
	}

	target.textContent = finalWord;
}

function restartAnimation(target) {
	const previous = target.previousElementSibling;

	target.classList.remove("animate");
	previous.classList.remove("animate");
	// Force reflow so the animation restarts.
	void target.offsetHeight;
	target.classList.add("animate");
	previous.classList.add("animate");
}

function init() {
	document.addEventListener("touchstart", function () {}, false);
	shuffleArray(justOneWords);
	loadWords();
	newCardButton.addEventListener("click", loadWords, false);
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

	initServiceWorker({
		useServiceWorker: USE_SERVICE_WORKER,
		autoReloadOnSwUpdate: AUTO_RELOAD_ON_SW_UPDATE,
	});
}

/* --------------------------------------------------------------------------------------------------
public members, exposed with return statement
---------------------------------------------------------------------------------------------------*/
globalThis.app = {
	init,
};

app.init();
