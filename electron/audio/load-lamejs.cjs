const fs = require("node:fs");

let cached = null;

function getLamejs() {
  if (cached) return cached;

  const code = fs.readFileSync(require.resolve("lamejs/lame.all.js"), "utf8");
  // lame.all.js defines function lamejs(){...}; lamejs(); and attaches Mp3Encoder.
  // eslint-disable-next-line no-eval
  eval(code);

  if (typeof lamejs?.Mp3Encoder !== "function") {
    throw new Error("Failed to initialize MP3 encoder");
  }

  cached = lamejs;
  return cached;
}

module.exports = { getLamejs };
