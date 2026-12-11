/**
 * Play one full VEILED hand on Sepolia with the two project test wallets
 * and print every tx hash as proof. Run after deployment:
 *
 *   CONTRACT=0x... npx ts-node scripts/play-round.ts
 *
 * Keys are read from .secrets/wallets.json (0600, testnet only) and are
 * never printed.
 */
import { Contract, JsonRpcProvider, Wallet, formatEther, parseEther } from "ethers";
import * as fs from "fs";
import * as path from "path";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const abi = require("../frontend/src/abi.json");

const RPC = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const CONTRACT = process.env.CONTRACT || "";

async function main() {
  if (!CONTRACT) throw new Error("Set CONTRACT=0x... (deployed Veiled address)");
  const secrets = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", ".secrets", "wallets.json"), "utf8"),
  );
  const provider = new JsonRpcProvider(RPC);
  const alice = new Wallet(secrets.deployer.privateKey, provider);
  const bob = new Wallet(secrets.player2.privateKey, provider);
  console.log("alice", alice.address, formatEther(await provider.getBalance(alice.address)), "ETH");
  console.log("bob  ", bob.address, formatEther(await provider.getBalance(bob.address)), "ETH");

  // Fund bob from alice if needed (testnet gas only).
  if ((await provider.getBalance(bob.address)) < parseEther("0.005")) {
    const tx = await alice.sendTransaction({ to: bob.address, value: parseEther("0.01") });
    console.log("fund bob tx", tx.hash);
    await tx.wait();
  }

  const veiledA = new Contract(CONTRACT, abi, alice);
  const veiledB = new Contract(CONTRACT, abi, bob);

  const { createInstance, SepoliaConfig } = await import("@zama-fhe/relayer-sdk/node");
  const fhevm = await createInstance({ ...SepoliaConfig, network: RPC });

  async function peek(wallet: Wallet, handle: string): Promise<bigint> {
    const keypair = fhevm.generateKeypair();
    const startTimestamp = Math.floor(Date.now() / 1000);
    const durationDays = 1;
    const eip712 = fhevm.createEIP712(keypair.publicKey, [CONTRACT], startTimestamp, durationDays);
    const signature = await wallet.signTypedData(
      eip712.domain as any,
      { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification as any },
      eip712.message as any,
    );
    const result = await fhevm.userDecrypt(
      [{ handle, contractAddress: CONTRACT }],
      keypair.privateKey,
      keypair.publicKey,
      signature.replace("0x", ""),
      [CONTRACT],
      wallet.address,
      startTimestamp,
      durationDays,
    );
    return result[handle as `0x${string}`] as bigint;
  }

  let tx = await veiledA.createMatch();
  console.log("createMatch tx", tx.hash);
  await tx.wait();
  const matchId = (await veiledA.matchCount()) - 1n;
  console.log("matchId", matchId.toString());

  tx = await veiledB.joinMatch(matchId, { gasLimit: 1500000 });
  console.log("joinMatch tx", tx.hash);
  await tx.wait();

  const m = await veiledA.getMatch(matchId);
  console.log("card handles", m.cardA, m.cardB);
  console.log("alice peeks her card:", (await peek(alice, m.cardA)).toString());
  console.log("bob peeks his card:  ", (await peek(bob, m.cardB)).toString());

  tx = await veiledA.bet(matchId);
  console.log("alice bet tx", tx.hash);
  await tx.wait();

  tx = await veiledB.checkOrCall(matchId, { gasLimit: 1500000 });
  console.log("bob call tx", tx.hash);
  await tx.wait();

  const res = await fhevm.publicDecrypt([m.cardA, m.cardB]);
  console.log("publicDecrypt clearValues", res.clearValues);

  tx = await veiledA.settle(matchId, res.abiEncodedClearValues, res.decryptionProof, { gasLimit: 1500000 });
  console.log("settle tx", tx.hash);
  await tx.wait();

  const settled = await veiledA.getMatch(matchId);
  console.log(
    "settled: winner", settled.winner,
    "revealed", settled.revealedA.toString(), "vs", settled.revealedB.toString(),
  );
  console.log("chips alice", (await veiledA.chips(alice.address)).toString());
  console.log("chips bob  ", (await veiledA.chips(bob.address)).toString());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
