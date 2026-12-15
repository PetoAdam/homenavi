const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedFrontendRoot = path.resolve(projectRoot, '../frontend/src');

const config = getDefaultConfig(projectRoot);

// The mobile app imports platform-neutral HomeNavi logic directly from the web frontend.
config.watchFolders = [...(config.watchFolders || []), sharedFrontendRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

module.exports = config;
