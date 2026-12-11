# VEILED — a confidential bluffing duel

Two players. One encrypted card each. Bluff, or be read.

VEILED is a heads-up bluffing game that cannot exist on a transparent
blockchain. Each player is dealt a single card (rank 1–13) that exists
on-chain only as an FHE ciphertext handle. You can peek at your own card.
Your opponent cannot. A block explorer cannot. There is no dealer and no
game server that ever sees a hand.

Built for the Zama Developer Program Mainnet Season 5: Confidential Gaming
track, on the Zama Protocol (FHEVM), deployed to Ethereum Sepolia.

- **Contract (Sepolia):** `0xA8d58C9729767695B6A1C9E51b734EDFB5A453e8` — see [Etherscan](https://sepolia.etherscan.io/address/0xA8d58C9729767695B6A1C9E51b734EDFB5A453e8)
- **Frontend:** `frontend/` (Vite + ethers + `@zama-fhe/relayer-sdk`)

**Proof of a full hand on Sepolia** (match #0, played 12 Dec 2026 —
create, join/deal, both players peeked only their own card, bet, call,
public-decrypt showdown 8 vs 10, KMS-proof-verified settle, pot paid):

- Deploy: `0xa5647d4c4626efc8e35eca28bb58f745c2186a4706a46d9774d8c489bae6bca8`
- createMatch: `0xe3cde82f48a145b7e4ce30118334da6224d07671b063861a37b34199e8191601`
- joinMatch (cards dealt encrypted): `0x6a5238a9c58658d5f692e48862f7ecebed3491c2d686268fda9a6dbf2c8c79a5`
- bet: `0x638a723fd8721b4cfd056f7326ed90ada94dbd3450f802cc4b21a00e0fc38af4`
- call (showdown starts): `0xeb5ef9800d180b96a73cbe61fe5cb219a9077194a050bbae1e36ddb4cdd0a6cc`
- settle (proof-verified): `0xac4958d04e28be5ee4ffc602b0594d69d187f9776d57bd59484e096500b0a0a3`

## How a hand plays

1. **Create or join a match.** Both players ante 10 chips (free play money;
   claim a 1,000-chip stack once, or it is granted automatically on your
   first match).
2. **Cards are dealt encrypted.** The moment the second player joins, the
   contract generates both cards with FHE encrypted randomness
   (`FHE.randEuint8() % 13 + 1`). Each card handle is ACL-granted to its
   owner only.
3. **Peek.** Clicking "Peek at my card" runs Zama user decryption: you sign
   an EIP-712 request and the relayer returns your rank to your browser
   only. Your opponent's card is not decryptable by you — the ACL simply
   does not include you, and the test suite proves the attempt is rejected.
4. **Bluff.** Check, bet 20, call, or fold. One bet per hand keeps the
   decision sharp: is your hidden card worth 20 more chips, and is theirs?
5. **Fold and your card is mucked forever.** It is never made publicly
   decryptable, not during the hand and not after it. Win by making them
   fold and nobody ever learns what you held — exactly like real poker,
   except here it is enforced by cryptography instead of a dealer's honesty.
6. **Showdown is verifiable.** If betting ends in a call or two checks, both
   cards become publicly decryptable. Anyone can fetch the decryption from
   the Zama relayer and call `settle()`, but the contract only pays out
   after `FHE.checkSignatures` verifies the KMS threshold signatures
   against both card handles. A forged reveal reverts (also covered by a
   test). Equal ranks split the pot. Stalling past the one-hour turn
   deadline forfeits the pot.

## Why confidentiality is the game, not a feature

Strip the encryption away and VEILED collapses instantly: with public hole
cards, the higher card always bets, the lower card always folds, and there
is no decision left to make. The entire game — bluffing, calling light,
mucking a winner — exists only because the state is encrypted while the
rules are enforced in public. Commit–reveal schemes can approximate this
for two players but leak timing, break when a player refuses to reveal,
and cannot keep a folded hand secret from a determined opponent who
recorded the commitment. FHE removes the trusted dealer and the reveal
problem at the same time.

## Fairness

- **Dealing:** encrypted randomness generated inside the contract. Neither
  player, nor the deployer, nor any server chooses or sees the cards.
- **Peeking:** ACL-gated user decryption. Only the card's owner address is
  granted; the opponent's decryption attempt is rejected by the protocol.
- **Showdown:** public decryption with KMS threshold-signature
  verification on-chain before any chips move. The reveal cannot be faked,
  front-run into a different result, or withheld — settlement is
  permissionless.
- **Mucking:** folded cards are never marked publicly decryptable. There is
  no admin key, no pause, and no function that can decrypt a mucked hand.
- **Stalling:** one-hour turn deadline; the waiting player claims the pot.

## Run it locally

Prerequisites: Node.js ≥ 20.

```bash
npm install
npx hardhat test          # mock FHEVM test suite (8 tests)
```

Frontend:

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173
```

Connect a browser wallet on Ethereum Sepolia, create a match, then open the
page in a second browser profile with a second wallet to join it and play a
full hand against yourself.

Deploy your own copy to Sepolia:

```bash
PRIVATE_KEYS=0x<your-testnet-key> npx hardhat deploy --network sepolia
# then set the address in frontend/src/config.ts
```

Play a scripted full hand against a deployment (two test wallets, prints
every tx hash):

```bash
CONTRACT=0x<deployed-address> npx ts-node scripts/play-round.ts
```

## Project layout

```
contracts/Veiled.sol     game contract (FHEVM, ZamaEthereumConfig)
test/Veiled.ts           mock-FHEVM tests: dealing, ACL peek, bluff/fold,
                         showdown settlement, forged-reveal rejection,
                         turn enforcement, cancel, timeout
deploy/deploy.ts         hardhat-deploy script
scripts/play-round.ts    scripted full hand on Sepolia with tx proof
frontend/                Vite + TypeScript UI, relayer-sdk user/public decrypt
```

## Design notes and honest limits

- Chips are an internal play-money ledger, not a token. The game is about
  the hidden-information mechanic; wiring real stakes would mean an
  ERC-7984 confidential balance, which is a natural next step.
- One bet size (20) and one card per player keep a hand to a handful of
  transactions and one clear bluffing decision. A raising war and
  multi-card hands are straightforward extensions of the same state
  machine.
- Rank generation is `randEuint8() % 13 + 1`; the modulo bias over a
  256-value range is negligible for a testnet game and noted here rather
  than hidden.
- The one-hour turn timeout is generous for a demo; a production version
  would tune it down and add a reveal-phase bond.

## License

MIT. Built on the official `zama-ai/fhevm-hardhat-template`.
