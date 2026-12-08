const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const libSrc = path.resolve(projectRoot, '../src');
const appModules = path.join(projectRoot, 'node_modules');

const config = getDefaultConfig(projectRoot);

// The library is consumed from source: nothing is built or installed for it.
config.watchFolders = [libSrc];

// Only resolve packages from this app's node_modules. The repo root node_modules
// is never searched, so there is exactly one copy of react, react-native and expo-router.
config.resolver.nodeModulesPaths = [appModules];
config.resolver.disableHierarchicalLookup = true;

// Files outside the app (../src) must still get their packages from the app.
config.resolver.extraNodeModules = new Proxy(
  {},
  { get: (_target, name) => path.join(appModules, String(name)) }
);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'expo-router-guards') {
    return { type: 'sourceFile', filePath: path.join(libSrc, 'index.ts') };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
