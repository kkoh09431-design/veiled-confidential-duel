import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { Veiled } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

const ANTE = 10n;
const BET = 20n;
const START = 1000n;

describe("Veiled", function () {
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let veiled: Veiled;
  let veiledAddress: string;

  before(async function () {
    if (!fhevm.isMock) {
      console.warn("This test suite runs on the mock FHEVM network only");
      this.skip();
    }
    [alice, bob] = await ethers.getSigners();
  });

  beforeEach(async function () {
    const factory = await ethers.getContractFactory("Veiled");
    veiled = (await factory.deploy()) as unknown as Veiled;
    veiledAddress = await veiled.getAddress();
  });

  async function createAndJoin(): Promise<bigint> {
    await (await veiled.connect(alice).createMatch()).wait();
    const id = (await veiled.matchCount()) - 1n;
    await (await veiled.connect(bob).joinMatch(id)).wait();
    return id;
  }

  async function peek(matchId: bigint, who: HardhatEthersSigner): Promise<bigint> {
    const m = await veiled.getMatch(matchId);
    const handle = who.address === m.playerA ? m.cardA : m.cardB;
    return fhevm.userDecryptEuint(FhevmType.euint8, handle, veiledAddress, who);
  }

  it("deals encrypted cards each owner can peek, opponent cannot", async function () {
    const id = await createAndJoin();
    const m = await veiled.getMatch(id);
    expect(m.phase).to.equal(1n); // Betting
    expect(m.pot).to.equal(ANTE * 2n);
    expect(await veiled.chips(alice.address)).to.equal(START - ANTE);
    expect(await veiled.chips(bob.address)).to.equal(START - ANTE);

    const rankA = await peek(id, alice);
    const rankB = await peek(id, bob);
    expect(rankA).to.be.gte(1n).and.lte(13n);
    expect(rankB).to.be.gte(1n).and.lte(13n);

    // Bob must not be able to decrypt Alice's card.
    await expect(
      fhevm.userDecryptEuint(FhevmType.euint8, m.cardA, veiledAddress, bob),
    ).to.be.rejected;
  });

  it("check-check goes to showdown and settles against the KMS proof", async function () {
    const id = await createAndJoin();
    const rankA = await peek(id, alice);
    const rankB = await peek(id, bob);

    await (await veiled.connect(alice).checkOrCall(id)).wait();
    await (await veiled.connect(bob).checkOrCall(id)).wait();
    let m = await veiled.getMatch(id);
    expect(m.phase).to.equal(2n); // Reveal

    const res = await fhevm.publicDecrypt([m.cardA, m.cardB]);
    await (await veiled.connect(alice).settle(id, res.abiEncodedClearValues, res.decryptionProof)).wait();

    m = await veiled.getMatch(id);
    expect(m.phase).to.equal(3n); // Settled
    expect(m.revealedA).to.equal(rankA);
    expect(m.revealedB).to.equal(rankB);

    const pot = ANTE * 2n;
    if (rankA > rankB) {
      expect(m.winner).to.equal(alice.address);
      expect(await veiled.chips(alice.address)).to.equal(START - ANTE + pot);
      expect(await veiled.chips(bob.address)).to.equal(START - ANTE);
    } else if (rankB > rankA) {
      expect(m.winner).to.equal(bob.address);
      expect(await veiled.chips(bob.address)).to.equal(START - ANTE + pot);
      expect(await veiled.chips(alice.address)).to.equal(START - ANTE);
    } else {
      expect(m.winner).to.equal(ethers.ZeroAddress);
      expect(await veiled.chips(alice.address)).to.equal(START);
      expect(await veiled.chips(bob.address)).to.equal(START);
    }
  });

  it("bet then fold pays the bettor and mucks both cards forever", async function () {
    const id = await createAndJoin();
    await (await veiled.connect(alice).bet(id)).wait();
    await (await veiled.connect(bob).fold(id)).wait();

    const m = await veiled.getMatch(id);
    expect(m.phase).to.equal(3n);
    expect(m.winner).to.equal(alice.address);
    expect(m.revealedA).to.equal(0n);
    expect(m.revealedB).to.equal(0n);
    expect(await veiled.chips(alice.address)).to.equal(START - ANTE - BET + (ANTE * 2n + BET));
    expect(await veiled.chips(bob.address)).to.equal(START - ANTE);

    // Folded cards were never made publicly decryptable.
    await expect(fhevm.publicDecrypt([m.cardA, m.cardB])).to.be.rejected;
  });

  it("bet then call goes to showdown with the bigger pot", async function () {
    const id = await createAndJoin();
    await (await veiled.connect(alice).checkOrCall(id)).wait(); // alice checks
    await (await veiled.connect(bob).bet(id)).wait(); // bob bets
    await (await veiled.connect(alice).checkOrCall(id)).wait(); // alice calls

    const m = await veiled.getMatch(id);
    expect(m.phase).to.equal(2n);
    expect(m.pot).to.equal(ANTE * 2n + BET * 2n);

    const res = await fhevm.publicDecrypt([m.cardA, m.cardB]);
    await (await veiled.connect(bob).settle(id, res.abiEncodedClearValues, res.decryptionProof)).wait();
    const settled = await veiled.getMatch(id);
    expect(settled.phase).to.equal(3n);
    const total = (await veiled.chips(alice.address)) + (await veiled.chips(bob.address));
    expect(total).to.equal(START * 2n);
  });

  it("rejects a forged reveal", async function () {
    const id = await createAndJoin();
    await (await veiled.connect(alice).checkOrCall(id)).wait();
    await (await veiled.connect(bob).checkOrCall(id)).wait();
    const forged = ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "uint8"], [13, 1]);
    await expect(veiled.connect(alice).settle(id, forged, "0x1234")).to.be.reverted;
  });

  it("enforces turns and prevents playing yourself", async function () {
    await (await veiled.connect(alice).createMatch()).wait();
    const id = (await veiled.matchCount()) - 1n;
    await expect(veiled.connect(alice).joinMatch(id)).to.be.revertedWithCustomError(veiled, "CannotPlayYourself");
    await (await veiled.connect(bob).joinMatch(id)).wait();
    // Alice acts first.
    await expect(veiled.connect(bob).bet(id)).to.be.revertedWithCustomError(veiled, "NotYourTurn");
  });

  it("creator can cancel an open match and get the ante back", async function () {
    await (await veiled.connect(alice).createMatch()).wait();
    const id = (await veiled.matchCount()) - 1n;
    await (await veiled.connect(alice).cancelMatch(id)).wait();
    expect(await veiled.chips(alice.address)).to.equal(START);
    await expect(veiled.connect(bob).joinMatch(id)).to.be.revertedWithCustomError(veiled, "MatchNotOpen");
  });

  it("stalling past the deadline loses the pot", async function () {
    const id = await createAndJoin();
    await expect(veiled.connect(bob).claimTimeout(id)).to.be.revertedWithCustomError(veiled, "DeadlineNotReached");
    await ethers.provider.send("evm_increaseTime", [3601]);
    await ethers.provider.send("evm_mine", []);
    // Alice never acted; bob claims.
    await (await veiled.connect(bob).claimTimeout(id)).wait();
    const m = await veiled.getMatch(id);
    expect(m.winner).to.equal(bob.address);
    expect(await veiled.chips(bob.address)).to.equal(START - ANTE + ANTE * 2n);
  });
});
