# X post draft — VEILED (Zama Season 5)

Paste-ready. Replace the two bracketed links before posting. Keep the video
or a screenshot of the table attached if possible — a face-down card with a
lock on it reads instantly.

---

🃏 VEILED — a bluffing duel that only works because the cards are encrypted.

Two players ante up. The contract deals each of us one card with FHE randomness on @zama_fhe. I can peek at mine. You can't. An explorer can't. There's no dealer and no server that ever sees a hand.

Bet 20 on a 3 and make them fold? Your card is mucked forever — never decrypted, not even after the match. Call, and showdown settles only against a KMS-signed decryption proof verified on-chain.

On a transparent chain this game collapses: public hole cards, no bluffing, no decision. With FHE, the rules are public and the hands are not.

Live on Sepolia: https://kkoh09431-design.github.io/veiled-confidential-duel/
Contract: https://sepolia.etherscan.io/address/0xA8d58C9729767695B6A1C9E51b734EDFB5A453e8

Built for Zama Developer Program Season 5: Confidential Gaming. 🔐

---

Shorter variant (if the long one feels like too much):

---

I built VEILED for @zama_fhe Season 5: a heads-up bluffing duel where your hole card is an FHE ciphertext.

Only you can peek. Fold and it's mucked forever. Showdown settles against a KMS-signed proof, verified on-chain.

Poker without a dealer, on Sepolia: https://kkoh09431-design.github.io/veiled-confidential-duel/ 🃏🔐
