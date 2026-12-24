import assert from "node:assert/strict";
import test from "node:test";
import { tablebaseMetadata, tablebaseSupportsFen, type TablebaseProbe } from "./tablebase.ts";

test("Syzygy support is limited to seven pieces", () => {
  assert.equal(tablebaseSupportsFen("8/8/8/8/8/8/2k5/3K4 w - - 0 1"), true);
  assert.equal(tablebaseSupportsFen("8/8/8/8/8/8/2k5/3KQ2R w - - 0 1"), true);
  assert.equal(tablebaseSupportsFen("8/8/8/8/8/8/2k5/BNKQRR1R w - - 0 1"), false);
});

test("tablebase metadata maps WDL categories and prefers precise DTZ", () => {
  const probe = {
    category: "cursed-win",
    precise_dtz: 17,
    dtz: 19,
    fen: "8/8/8/8/8/8/2k5/3KQ3 w - - 0 1",
    url: "https://tablebase.lichess.ovh/standard",
  } as TablebaseProbe;
  const metadata = tablebaseMetadata(probe);
  assert.deepEqual(metadata, {
    supported: true,
    wdl: 2,
    dtz: 17,
    precise: true,
    queriedFen: probe.fen,
    url: probe.url,
  });
});
