// Extends app.json with the parts that depend on local files.
const fs = require('fs');

const GOOGLE_SERVICES = './google-services.json';

module.exports = ({ config }) => {
  // Firebase settings for push delivery. The file is not in the repository;
  // without it the app builds and works, the widget just is not updated
  // while the app is closed (see docs/push-setup.md).
  if (fs.existsSync(GOOGLE_SERVICES)) {
    config.android = { ...config.android, googleServicesFile: GOOGLE_SERVICES };
  }
  return config;
};
