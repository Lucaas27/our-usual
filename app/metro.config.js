const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The postcodes, packed by `place-data/src/areas.ts`.
config.resolver.assetExts.push("bin");

module.exports = config;
