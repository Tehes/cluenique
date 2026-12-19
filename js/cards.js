/* --------------------------------------------------------------------------------------------------
Imports
---------------------------------------------------------------------------------------------------*/
import words from "../data/words.json" with { type: "json" };

/* --------------------------------------------------------------------------------------------------
Variables
---------------------------------------------------------------------------------------------------*/
const rollSteps = 12;
const deck = [...words];
let fillerPool = [];

/* --------------------------------------------------------------------------------------------------
DOM references
---------------------------------------------------------------------------------------------------*/
const newCardButton = document.querySelector("#newCard");
const listElements = document.querySelectorAll("#cards li span:nth-of-type(2)");

/* --------------------------------------------------------------------------------------------------
Card selection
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
	const finalWords = deck.slice(0, listElements.length);
	fillerPool = deck.slice(listElements.length);

	shuffleArray(fillerPool);

	for (let i = 0; i < listElements.length; i += 1) {
		startRoll(listElements[i], finalWords[i] || "");
	}

	deck.push(...deck.splice(0, listElements.length));
}

/* --------------------------------------------------------------------------------------------------
Word animation
---------------------------------------------------------------------------------------------------*/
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

/* --------------------------------------------------------------------------------------------------
Initialization
---------------------------------------------------------------------------------------------------*/
export function init() {
	document.addEventListener("touchstart", () => {}, false);
	newCardButton.addEventListener("click", loadWords);
}

export function show() {
	shuffleArray(deck);
	loadWords();
}
