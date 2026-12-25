# Cluenique

| Home              | Clue review               | Cards only             |
| :---------------: | :-----------------------: | :--------------------: |
| ![Create or join] | ![Duplicates crossed out] | ![Five numbered words] |

[Create or join]: img/home.png
[Duplicates crossed out]: img/review.png
[Five numbered words]: img/cards.png

In [Cluenique](https://tehes.github.io/cluenique/), your team tries to guess as many secret
words as possible. Take turns guessing while everyone else writes clues. If a clue
appears more than once, the team loses every copy.

The interface and word list are in German.

## How to play

Gather at least three players. Each round works the same way in both modes.

1. The guesser picks a number from 1 to 5. Only the other players see the corresponding word.
2. Everyone else writes clues in secret, without consulting the others. Each clue is one word.
3. Keep the clues hidden from the guesser while you compare them. Cross out every copy
   of a repeated clue, along with any clues that are too similar or invalid.
4. Show the guesser the remaining clues. They get one guess. If no clues remain, skip the word.
5. If the answer differs from the secret word, decide together whether it counts.
   The next player guesses in the next round.

### Example

In the screenshot above, the secret word is **Feuer** (fire). Two players wrote
~~Flamme~~ (flame), so both clues are crossed out. The guesser sees only **Rauch** (smoke),
**Hitze** (heat) and **Funken** (sparks).

### What counts as a clue?

Each clue must be a single word. Names, numbers, abbreviations and symbols such as
007, SMS or € also count. Cross out any clue that contains the secret word, shares its
root, changes its spelling or form, translates it or sounds too similar. Made-up words
are also out.

## Game modes

### Multiplayer

Each of the 3 to 12 players uses their own device. Enter your name and create a room.
The others join using a link, QR code or six-digit code. The host starts the game.
The app picks the first guesser at random, then follows the lobby order.
If a seat is free, you can join mid-game. You start playing on the next card
and go to the back of the guessing order.

Each clue giver writes one clue, or two if there are only three players in the game.
Tap “Abgeben” to submit. Once everyone has submitted, the game crosses out all
copies of identical words, ignoring capitalization. Tap any clue to cross it out
or restore it. Once the team agrees, the host taps “Freigeben” to reveal
the remaining clues. Exact guesses score automatically, regardless of capitalization.
For other guesses, the host records the team's decision with “Richtig” or “Falsch”.
The host starts the next round. When the host guesses, the next connected clue giver
in turn order handles these actions for that round.

#### Scoring and shields

You start with 13 cards. The app tracks the score and remaining cards.

- A correct guess earns one point.
- Passing or crossing out all clues costs only the current card.
- A wrong guess also costs the next card. On the last card, you lose one point instead
  if you have any.
- Three correct guesses in a row earn a shield. It prevents the extra penalty on the
  next wrong guess. You can hold one shield at a time.

See [the backend guide](api/README.md) for deployment and testing.

### Cards only

Choose “Nur Spielkarten anzeigen” or open [the cards](https://tehes.github.io/cluenique/?mode=cards)
on one shared device. No name or room is required. Each clue giver writes one clue on
paper, a small whiteboard or a phone. If you want to keep score, track it yourselves.

Choose who guesses first. The guesser taps “Neue Karte” and **immediately turns the screen
toward the other players** before the animation ends, then calls out a number from 1 to 5.
Pass the device to the next guesser after each round. Tap the Cluenique logo to return home.

## License and usage

Cluenique is distributed under the [Project Source-Available License v1.0](LICENSE.txt).
This license does not qualify as open source. You may view, download and modify the code
for personal, educational and non-commercial purposes.

If you publicly redistribute Cluenique or a modified version, you must

- prominently credit Cluenique and link to the [original repository](https://github.com/Tehes/cluenique)
- visibly credit Cluenique and its author, Tino Sabetta, wherever technically and contextually appropriate
- clearly mark any modified version as modified and unofficial

Commercial use, paid hosting and resale require prior written permission from the copyright holder.
You may not present your version as the original project or imply official endorsement.

Third-party assets retain their own licenses. The bundled Permanent Marker font
(copyright © 2010 Font Diner, Inc.) is licensed under the [Apache License 2.0](fonts/Apache-2.0.txt).
