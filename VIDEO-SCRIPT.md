# Video pitch script — VEILED (3 minutes, record yourself)

Rules from the program: real-person pitch only, AI-generated video or voice
will not be considered. Record your face for the intro/outro if you can, and
screen-record the demo in the middle. Total target: 2:45–3:00. Speak
naturally — the script below is a guide, not a teleprompter you must read
word for word. Practice once, then record.

## Before recording — set up the demo

1. Two browser profiles (or two browsers), each with a different wallet on
   Ethereum Sepolia, both with a little Sepolia ETH and chips claimed.
2. Frontend running (`cd frontend && npm run dev`, http://localhost:5173),
   or the hosted demo link if deployed.
3. Wallet A creates a match **before** you start recording, so the match is
   sitting in the list ready to join. Or create it live — it is one click.
4. Zoom the browser to ~125% so cards and buttons are readable.
5. Have the contract Etherscan page open in a third tab.

## Script + shot list

**[0:00–0:25] Face camera — the hook**
> "On a transparent blockchain, poker is impossible. Everyone can see your
> hole cards, so nobody can bluff, and the game collapses into arithmetic.
> I built VEILED to fix that: a heads-up bluffing duel where your card is
> encrypted with Zama FHE, the rules are enforced in public, and there is
> no dealer and no server that ever sees a hand."

**[0:25–0:45] Screen — the table, match list**
Show the VEILED page. Point at the two face-down locked cards.
> "Two players ante ten chips. The moment the second player joins, the
> contract deals both cards using encrypted on-chain randomness. On-chain,
> a card is just a ciphertext handle. An explorer sees nothing."

**[0:45–1:20] Screen — join + peek (the money shot)**
Wallet B joins the match. Then click "Peek at my card", sign in the wallet,
card flips face-up for you only.
> "This is the part I love. I click peek, sign one request, and only my
> browser learns my card — user decryption, gated by the contract's access
> list. My opponent is not on that list. If they tried to decrypt my card,
> the protocol rejects it. We have a test that proves exactly that."

**[1:20–1:55] Screen — the bluff**
Bet 20 from the weaker-looking position if the cards cooperate; otherwise
narrate the decision. Switch to the other profile, hover over Call/Fold.
> "Now the actual game: check, bet twenty, call, or fold. If I fold, my
> card is mucked forever — it is never decrypted, not during the hand, not
> after. Win by making them fold and nobody ever learns what you held.
> That secrecy is enforced by cryptography, not by a dealer's honesty."

**[1:55–2:30] Screen — showdown + settle**
Call, then click "Reveal & settle showdown". Show both cards revealed and
the winner banner. Briefly flip to Etherscan for the settle transaction.
> "At showdown both cards become publicly decryptable. Anyone can fetch
> the decryption from the Zama relayer, but the contract only pays out
> after verifying the KMS threshold signatures against both card handles.
> A forged reveal simply reverts. Dealing is fair, peeking is private, and
> the reveal cannot be faked or withheld."

**[2:30–3:00] Face camera — close**
> "VEILED is live on Sepolia, the contract and frontend are open source,
> and the test suite covers dealing, private peeking, bluffing, mucking,
> and forged-reveal rejection. Chips are play money today; the natural
> next step is confidential ERC-7984 balances and multi-card hands. This
> is a game that could not exist before encrypted state — and it is fun
> precisely because of what stays hidden. Thanks for watching."

## If the demo misbehaves while recording

- Relayer decryption can take a few seconds — keep talking, do not cut.
- If a wallet prompt does not appear, click the wallet extension icon.
- Record the demo segment separately from the face segments and stitch;
  nobody expects a single take.
- Keep the final file under the form's size limit; 1080p is plenty.
