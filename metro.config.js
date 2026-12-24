// The repo also holds the backend (supabase/) and the Telegram Mini App
// (telegram/miniapp/, with its own node_modules). Metro must not crawl them.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const ignored = [/\/telegram\/miniapp\/(node_modules|dist)\/.*/, /\/supabase\/.*/];
const existing = config.resolver.blockList;
config.resolver.blockList = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), ...ignored];

module.exports = config;
