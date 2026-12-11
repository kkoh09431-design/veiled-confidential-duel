// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title VEILED — a confidential bluffing duel
/// @notice Two players are each dealt one encrypted card (rank 1-13). Only the
///         owner of a card can peek at it (ACL user decryption). Players then
///         check, bet, call or fold with public chips. A folded hand is mucked
///         forever — it is never decrypted. At showdown both cards are made
///         publicly decryptable and the pot is settled only against a
///         KMS-signed decryption proof, so nobody can fake a reveal.
/// @dev    Cards are generated with FHE encrypted randomness on-chain: no
///         dealer, no commit-reveal, no trusted server ever sees a card.
contract Veiled is ZamaEthereumConfig {
    uint256 public constant ANTE = 10;
    uint256 public constant BET = 20;
    uint256 public constant STARTING_CHIPS = 1000;
    uint256 public constant TURN_TIMEOUT = 1 hours;

    enum Phase {
        Open, // waiting for a second player
        Betting, // cards dealt, betting in progress
        Reveal, // showdown: cards publicly decryptable, awaiting proof
        Settled, // pot paid out
        Cancelled // creator cancelled before anyone joined
    }

    struct Match {
        address playerA;
        address playerB;
        euint8 cardA;
        euint8 cardB;
        uint256 pot;
        uint256 currentBet; // 0, or BET once someone bets
        address bettor;
        address turn;
        uint8 checks; // consecutive checks while currentBet == 0
        Phase phase;
        uint256 deadline;
        address winner; // address(0) while undecided, or on a tie
        uint8 revealedA;
        uint8 revealedB;
    }

    mapping(address => uint256) public chips;
    mapping(address => bool) public claimed;
    Match[] private _matches;

    event ChipsClaimed(address indexed player, uint256 amount);
    event MatchCreated(uint256 indexed matchId, address indexed playerA);
    event MatchJoined(uint256 indexed matchId, address indexed playerB);
    event PlayerChecked(uint256 indexed matchId, address indexed player);
    event PlayerBet(uint256 indexed matchId, address indexed player, uint256 amount);
    event PlayerCalled(uint256 indexed matchId, address indexed player, uint256 amount);
    event PlayerFolded(uint256 indexed matchId, address indexed player);
    event ShowdownStarted(uint256 indexed matchId);
    event MatchSettled(uint256 indexed matchId, address winner, uint8 cardA, uint8 cardB, uint256 pot);
    event MatchCancelled(uint256 indexed matchId);
    event TimeoutClaimed(uint256 indexed matchId, address indexed claimer);

    error AlreadyClaimed();
    error NotEnoughChips();
    error MatchNotOpen();
    error MatchNotBetting();
    error MatchNotInReveal();
    error CannotPlayYourself();
    error NotYourTurn();
    error BetAlreadyPlaced();
    error NotAPlayer();
    error DeadlineNotReached();
    error InvalidReveal();

    // ---------------------------------------------------------------- chips

    /// @notice Claim the one-time free starting stack. Also granted
    ///         automatically on first create/join so the game just works.
    function claimChips() external {
        if (claimed[msg.sender]) revert AlreadyClaimed();
        claimed[msg.sender] = true;
        chips[msg.sender] += STARTING_CHIPS;
        emit ChipsClaimed(msg.sender, STARTING_CHIPS);
    }

    function _ensureChips(address player) internal {
        if (!claimed[player]) {
            claimed[player] = true;
            chips[player] += STARTING_CHIPS;
            emit ChipsClaimed(player, STARTING_CHIPS);
        }
    }

    function _takeChips(address player, uint256 amount) internal {
        if (chips[player] < amount) revert NotEnoughChips();
        chips[player] -= amount;
    }

    // ---------------------------------------------------------------- match

    function matchCount() external view returns (uint256) {
        return _matches.length;
    }

    /// @notice Full public state of a match. Card fields are encrypted
    ///         handles (bytes32), never plaintext ranks.
    function getMatch(
        uint256 matchId
    )
        external
        view
        returns (
            address playerA,
            address playerB,
            euint8 cardA,
            euint8 cardB,
            uint256 pot,
            uint256 currentBet,
            address bettor,
            address turn,
            Phase phase,
            uint256 deadline,
            address winner,
            uint8 revealedA,
            uint8 revealedB
        )
    {
        Match storage m = _matches[matchId];
        return (
            m.playerA,
            m.playerB,
            m.cardA,
            m.cardB,
            m.pot,
            m.currentBet,
            m.bettor,
            m.turn,
            m.phase,
            m.deadline,
            m.winner,
            m.revealedA,
            m.revealedB
        );
    }

    /// @notice Create a match and post the ante. Anyone can join it.
    function createMatch() external returns (uint256 matchId) {
        _ensureChips(msg.sender);
        _takeChips(msg.sender, ANTE);

        matchId = _matches.length;
        Match storage m = _matches.push();
        m.playerA = msg.sender;
        m.pot = ANTE;
        m.phase = Phase.Open;
        m.deadline = block.timestamp + TURN_TIMEOUT;

        emit MatchCreated(matchId, msg.sender);
    }

    /// @notice Join an open match. Both cards are dealt here, encrypted,
    ///         from on-chain FHE randomness. Each card is ACL-granted to
    ///         its owner only, so only they can peek at it.
    function joinMatch(uint256 matchId) external {
        Match storage m = _matches[matchId];
        if (m.phase != Phase.Open) revert MatchNotOpen();
        if (msg.sender == m.playerA) revert CannotPlayYourself();

        _ensureChips(msg.sender);
        _takeChips(msg.sender, ANTE);

        m.playerB = msg.sender;
        m.pot += ANTE;
        m.cardA = _deal(m.playerA);
        m.cardB = _deal(m.playerB);
        m.phase = Phase.Betting;
        m.turn = m.playerA;
        m.deadline = block.timestamp + TURN_TIMEOUT;

        emit MatchJoined(matchId, msg.sender);
    }

    function _deal(address owner) internal returns (euint8 card) {
        // Uniform-ish rank in [1, 13]: full-range encrypted randomness mod 13.
        card = FHE.add(FHE.rem(FHE.randEuint8(), 13), 1);
        FHE.allowThis(card);
        FHE.allow(card, owner);
    }

    /// @notice Creator can cancel while nobody has joined; ante is refunded.
    function cancelMatch(uint256 matchId) external {
        Match storage m = _matches[matchId];
        if (m.phase != Phase.Open) revert MatchNotOpen();
        if (msg.sender != m.playerA) revert NotAPlayer();
        m.phase = Phase.Cancelled;
        chips[m.playerA] += m.pot;
        m.pot = 0;
        emit MatchCancelled(matchId);
    }

    // -------------------------------------------------------------- betting

    function _bettingTurn(uint256 matchId) internal view returns (Match storage m) {
        m = _matches[matchId];
        if (m.phase != Phase.Betting) revert MatchNotBetting();
        if (msg.sender != m.turn) revert NotYourTurn();
    }

    function _other(Match storage m, address player) internal view returns (address) {
        return player == m.playerA ? m.playerB : m.playerA;
    }

    /// @notice Check when no bet is open, or call the open bet.
    ///         Two checks in a row, or a call, goes to showdown.
    function checkOrCall(uint256 matchId) external {
        Match storage m = _bettingTurn(matchId);

        if (m.currentBet == 0) {
            m.checks += 1;
            emit PlayerChecked(matchId, msg.sender);
            if (m.checks >= 2) {
                _startShowdown(matchId, m);
            } else {
                m.turn = _other(m, msg.sender);
                m.deadline = block.timestamp + TURN_TIMEOUT;
            }
        } else {
            _takeChips(msg.sender, m.currentBet);
            m.pot += m.currentBet;
            emit PlayerCalled(matchId, msg.sender, m.currentBet);
            _startShowdown(matchId, m);
        }
    }

    /// @notice Bet BET chips. Only one bet per hand — this is a bluffing
    ///         duel, not a raising war.
    function bet(uint256 matchId) external {
        Match storage m = _bettingTurn(matchId);
        if (m.currentBet != 0) revert BetAlreadyPlaced();

        _takeChips(msg.sender, BET);
        m.pot += BET;
        m.currentBet = BET;
        m.bettor = msg.sender;
        m.turn = _other(m, msg.sender);
        m.deadline = block.timestamp + TURN_TIMEOUT;

        emit PlayerBet(matchId, msg.sender, BET);
    }

    /// @notice Fold. Your card is mucked: it stays encrypted forever and
    ///         is never revealed to anyone, including after the match.
    function fold(uint256 matchId) external {
        Match storage m = _bettingTurn(matchId);
        address winner = _other(m, msg.sender);
        emit PlayerFolded(matchId, msg.sender);
        _payOut(matchId, m, winner);
    }

    // ------------------------------------------------------------- showdown

    function _startShowdown(uint256 matchId, Match storage m) internal {
        m.phase = Phase.Reveal;
        m.deadline = block.timestamp + TURN_TIMEOUT;
        FHE.makePubliclyDecryptable(m.cardA);
        FHE.makePubliclyDecryptable(m.cardB);
        emit ShowdownStarted(matchId);
    }

    /// @notice Settle a showdown. Anyone may call this with the public
    ///         decryption result; the contract only accepts it if the KMS
    ///         signatures verify against both card handles.
    /// @param abiEncodedCleartexts ABI-encoded (uint8 cardA, uint8 cardB)
    ///        exactly as returned by the relayer publicDecrypt call.
    /// @param decryptionProof KMS decryption proof from the relayer.
    function settle(uint256 matchId, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        Match storage m = _matches[matchId];
        if (m.phase != Phase.Reveal) revert MatchNotInReveal();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(m.cardA);
        handles[1] = euint8.unwrap(m.cardB);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        (uint8 rankA, uint8 rankB) = abi.decode(abiEncodedCleartexts, (uint8, uint8));
        if (rankA < 1 || rankA > 13 || rankB < 1 || rankB > 13) revert InvalidReveal();

        m.revealedA = rankA;
        m.revealedB = rankB;

        if (rankA > rankB) {
            _payOut(matchId, m, m.playerA);
        } else if (rankB > rankA) {
            _payOut(matchId, m, m.playerB);
        } else {
            uint256 half = m.pot / 2;
            chips[m.playerA] += half;
            chips[m.playerB] += m.pot - half;
            uint256 pot = m.pot;
            m.pot = 0;
            m.phase = Phase.Settled;
            emit MatchSettled(matchId, address(0), rankA, rankB, pot);
        }
    }

    function _payOut(uint256 matchId, Match storage m, address winner) internal {
        uint256 pot = m.pot;
        m.pot = 0;
        m.winner = winner;
        m.phase = Phase.Settled;
        chips[winner] += pot;
        emit MatchSettled(matchId, winner, m.revealedA, m.revealedB, pot);
    }

    // -------------------------------------------------------------- timeout

    /// @notice If the player to act stalls past the deadline, the other
    ///         player takes the pot. In Reveal, either player may split
    ///         the pot after the deadline as a last-resort unlock (anyone
    ///         can settle normally long before that).
    function claimTimeout(uint256 matchId) external {
        Match storage m = _matches[matchId];
        if (msg.sender != m.playerA && msg.sender != m.playerB) revert NotAPlayer();
        if (block.timestamp <= m.deadline) revert DeadlineNotReached();

        if (m.phase == Phase.Betting) {
            if (msg.sender == m.turn) revert NotYourTurn();
            emit TimeoutClaimed(matchId, msg.sender);
            _payOut(matchId, m, msg.sender);
        } else if (m.phase == Phase.Reveal) {
            uint256 half = m.pot / 2;
            chips[m.playerA] += half;
            chips[m.playerB] += m.pot - half;
            uint256 pot = m.pot;
            m.pot = 0;
            m.phase = Phase.Settled;
            emit TimeoutClaimed(matchId, msg.sender);
            emit MatchSettled(matchId, address(0), 0, 0, pot);
        } else {
            revert MatchNotBetting();
        }
    }
}
